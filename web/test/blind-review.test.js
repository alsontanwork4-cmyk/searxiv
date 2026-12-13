import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { startGoogleApp } from "./fixtures/google.js";
import { expect, withBrowserPage } from "./local-app.js";

test("private blind votes survive reload, can be undone and only reveal versions at the end", async t => {
  const email = "judge@example.com";
  const app = await startGoogleApp({ REVIEWER_EMAIL_ALLOWLIST: email }, directory => {
    execFileSync(process.execPath, ["node_modules/wrangler/bin/wrangler.js", "d1", "execute", "DB",
      "--config", "web/wrangler.jsonc", "--local", "--persist-to", directory, "--command", `
        INSERT INTO pipeline_charges (id, arxiv_id, paper_version, cost_usd_micros, model, effort)
        SELECT 'run', arxiv_id, paper_version, 0, 'gpt-6.3-astra', 'medium' FROM decks;
        UPDATE decks SET charge_id = 'run';
        INSERT INTO review_actions (arxiv_id, paper_version, reviewer_id, action_type)
        SELECT arxiv_id, paper_version, 'writer', 'edited' FROM decks;
        INSERT INTO deck_attempts (request_id, content, evidence, cost_usd_micros, charge_id, submitted_at)
        SELECT last_insert_rowid(), json_set(content, '$.slides[0].originalTitle', 'Alternate title'),
               '[]', 0, charge_id, submitted_at FROM decks;
        INSERT INTO pipeline_charges (id, arxiv_id, paper_version, cost_usd_micros, model, effort)
        SELECT 'new', arxiv_id, paper_version, 0, 'gpt-6.3-astra', 'medium' FROM decks;
        INSERT INTO deck_redesigns (charge_id, original_id, content, evidence)
        SELECT 'new', charge_id, json_set(content, '$.slides[0].originalTitle', 'Private redesign'), '[]' FROM decks;
      `]);
  });
  t.after(() => app.close());
  const { origin } = app;
  const url = origin + "/review/blind";
  assert.equal((await fetch(url)).status, 404);
  await withBrowserPage(async page => {
    const headers = { origin, "sec-fetch-site": "same-origin" };
    await page.request.get(origin + "/api/me");
    const start = await page.request.post(origin + "/auth/google", { headers, maxRedirects: 0 });
    const callback = app.authorize(start.headers().location, { claims: { email, email_verified: true } });
    await page.request.get(callback.href, { maxRedirects: 0 });
    await page.goto(url + "?results=1");
    await expect(page.getByText("Your results")).toHaveCount(0);
    const decks = page.locator("[data-carousel]");
    await expect(decks).toHaveCount(2);
    const order = await decks.allTextContents();
    const token = await page.locator(".blind-vote input").inputValue();
    const form = { token, choice: "A" };
    assert.equal((await page.request.post(url, { form, headers: { origin: "https://example.org" } })).status(), 403);
    await page.reload();
    assert.deepEqual(await decks.allTextContents(), order);
    await decks.first().getByRole("button", { name: "Next slide" }).click();
    await expect(decks.first().locator("progress")).toHaveAttribute("value", "2");
    await expect(decks.last().locator("progress")).toHaveAttribute("value", "1");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator(".blind-switch label").last().click();
    await expect(decks.last()).toBeVisible();
    await expect(decks.first()).toBeHidden();
    await page.getByRole("button", { name: "Tie" }).click();
    await expect(page.getByText("All votes saved")).toBeVisible();
    assert.equal((await page.request.post(url, { form, headers })).status(), 409);
    await page.getByRole("button", { name: "Undo last vote" }).click();
    await page.getByRole("button", { name: "A wins" }).click();
    await page.reload();
    await page.getByText("Reveal my results").click();
    await expect(page.getByRole("cell").last()).toHaveText("A");
    await expect(page.getByRole("cell").first()).toHaveText(order[0].includes("Alternate title") ? "Earlier" : "Published");
    const preview = origin + "/review/redesigns";
    assert.equal((await fetch(preview)).status, 404);
    await page.goto(preview);
    await expect(decks.first()).toContainText("Private redesign");
    await page.locator(".blind-switch label").last().click();
    await expect(decks.last()).toBeVisible();
    await page.getByRole("button", { name: "Redesign", exact: true }).click();
    await expect(page.getByRole("cell")).toHaveText("Redesign");
    await page.getByRole("rowheader").getByRole("link").click();
    await page.getByRole("button", { name: "Published", exact: true }).click();
    await expect(page.getByRole("cell")).toHaveText("Published");
    await page.goto(url + "?results=1");
    await expect(page.getByRole("cell").last()).toHaveText("A");
    const live = await fetch(origin + "/p/2612.00001");
    assert.equal(live.status, 200);
    assert.doesNotMatch(await live.text(), /Private redesign/);
  });
});
