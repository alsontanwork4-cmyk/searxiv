import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { test } from "node:test";
import { baseUrl, expect, expectBrowserState, useLocalApp, withBrowserPage } from "./local-app.js";

useLocalApp({ seed: seedExplore });

/** @param {string} directory */
function seedExplore(directory) {
  const fixtures = `WITH RECURSIVE serial(n) AS (
    VALUES (3) UNION ALL SELECT n + 1 FROM serial WHERE n < 27
  ), fixtures AS (
    SELECT n, printf('2612.%05d', n) AS id,
      CASE WHEN n = 27 THEN ' ' || replace(printf('%30000s', ''), ' ', '&') ELSE '' END AS extra_text
    FROM serial
  )`;
  // Set up publication states that are normally reached through reviewer actions.
  execFileSync(process.execPath, [
    "node_modules/wrangler/bin/wrangler.js", "d1", "execute", "DB", "--config", "web/wrangler.jsonc",
    "--local", "--persist-to", directory, "--command", `
      INSERT INTO papers (arxiv_id, title) VALUES ('2612.00002', 'Checking an answer twice');

      INSERT INTO decks (arxiv_id, paper_version, content, state, evidence, cost_usd_micros)
      SELECT '2612.00002', 1, json_set(
        content, '$.arxivId', '2612.00002', '$.paperVersion', 1,
        '$.slides[0].headline', 'Check the answer again', '$.slides[0].originalTitle', 'Checking an answer twice'
      ), 'published', '[]', 0
      FROM decks WHERE arxiv_id = '2612.00001' AND paper_version = 2;

      INSERT INTO paper_metadata (arxiv_id, paper_version, primary_topic, abstract)
      VALUES ('2612.00002', 1, 'Reasoning & planning', 'A paper about checking answers.');

      INSERT INTO decks (arxiv_id, paper_version, content, state, evidence, cost_usd_micros)
      SELECT arxiv_id, 2, json_set(content, '$.paperVersion', 2,
        '$.slides[0].headline', 'Private revision'), 'in_review', '[]', 0
      FROM decks WHERE arxiv_id = '2612.00002' AND paper_version = 1;

      INSERT INTO paper_metadata (arxiv_id, paper_version, primary_topic, abstract)
      VALUES ('2612.00002', 2, 'Private topic', 'Still in review.');

      ${fixtures}
      INSERT INTO papers (arxiv_id, title) SELECT id, 'Paper ' || id FROM fixtures;

      ${fixtures}
      INSERT INTO decks (arxiv_id, paper_version, content, state, evidence, cost_usd_micros)
      SELECT id, 1, json_set(seed.content, '$.arxivId', id, '$.paperVersion', 1,
        '$.slides[0].kicker', 'Efficient inference' || extra_text,
        '$.slides[0].headline', 'Cover ' || id || extra_text,
        '$.slides[0].heroStat.value', '25%' || extra_text,
        '$.slides[0].heroStat.label', 'lower median latency' || extra_text,
        '$.slides[0].originalTitle', 'Paper ' || id || extra_text,
        '$.slides[0].date', '2026-11-30'
      ), 'published', '[]', 0
      FROM fixtures CROSS JOIN decks AS seed
      WHERE seed.arxiv_id = '2612.00001' AND seed.paper_version = 2;

      ${fixtures}
      INSERT INTO paper_metadata (arxiv_id, paper_version, primary_topic, abstract)
      SELECT id, 1, 'Reasoning & planning', 'A paper about checking answers.' FROM fixtures WHERE n > 3;
    `,
  ], {
    env: { ...process.env, WRANGLER_LOG_PATH: join(directory, "fixtures.log"), WRANGLER_SEND_METRICS: "false" },
  });
}

test("Explore lays out deck covers side by side on a phone", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/explore`);
    await page.getByRole("heading", { name: "Explore", exact: true }).waitFor();
    const covers = page.getByRole("list", { name: "Deck covers" });
    await covers.waitFor();
    await expectBrowserState(async () => {
      const first = await covers.getByRole("heading", { name: "Check the answer again" }).boundingBox();
      const second = await covers.getByRole("heading", { name: "Cache less and still reuse work" }).boundingBox();
      assert.ok(first && second);
      assert.equal(first.y, second.y);
      assert.ok(first.x + first.width < second.x);
    });
    await expect(covers.getByText("25%").first()).toBeVisible();
    await expect(covers.getByRole("heading", { name: "What gets kept?" })).toHaveCount(0);
  }, { viewport: { width: 320, height: 640 }, javaScriptEnabled: false });
});

test("a topic filters Explore and persists in the address across reloads", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/explore`);
    const topics = page.getByRole("navigation", { name: "Explore topics" });
    const topic = topics.getByRole("link", { name: "Reasoning & planning" });
    await topic.click();
    await expect(page).toHaveURL((url) => url.searchParams.get("topic") === "Reasoning & planning");

    await page.reload();
    await expect(topic).toHaveAttribute("aria-current", "page");
    const covers = page.getByRole("list", { name: "Deck covers" });
    await expect(covers.getByRole("heading", { name: "Check the answer again" })).toBeVisible();
    await expect(covers.getByRole("heading", { name: "Cache less and still reuse work" })).toHaveCount(0);

    await topics.getByRole("link", { name: "All topics" }).click();
    await expect(page).toHaveURL((url) => url.search === "");
    await expect(covers.getByRole("heading", { name: "Cache less and still reuse work" })).toBeVisible();

    await page.goto(`${baseUrl}/explore?topic=Unknown`);
    await expect(page.getByText("No published papers in this topic.")).toBeVisible();
  }, { javaScriptEnabled: false });
});

test("opening a cover with the keyboard takes the guest to its paper", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/explore`);
    const cover = page.getByRole("link", { name: "Cache less and still reuse work", exact: true });
    await cover.press("Enter");
    await expect(page).toHaveURL((url) => url.pathname === "/p/2612.00001");
    await expect(page.getByRole("heading", { name: "Selective Caching for Repeated Requests", level: 2 })).toBeVisible();
    await page.getByRole("button", { name: "Next slide" }).click();
    await expect(page.getByRole("heading", { name: "What gets kept?" })).toBeVisible();
  });
});

test("the Explore API pages through approved covers with a small response body", async () => {
  const url = `${baseUrl}/api/explore`;
  const response = await fetch(url);
  assert.equal(response.status, 200);
  const body = await response.text();
  const bytes = Buffer.byteLength(body);
  assert.ok(bytes < 24 * 1024, `Expected a compact cover page, received ${bytes} bytes.`);
  assert.doesNotMatch(body, /Private revision|Private topic|What gets kept\?|A selective cache reduces repeated work/);

  /** @type {{ items: { arxivId: string, html: string }[], nextCursor: string | null }} */
  const first = JSON.parse(body);
  assert.equal(first.items.length, 24);
  assert.deepEqual(first.items.slice(0, 3).map(({ arxivId }) => arxivId), ["2612.00002", "2612.00001", "2612.00027"]);
  assert.match(first.items[0].html, /Check the answer again/);
  assert.match(first.items[2].html, /Paper 2612\.00027/);
  assert.equal(first.items.at(-1)?.arxivId, "2612.00006");
  assert.ok(first.nextCursor);

  const next = await fetch(`${url}?cursor=${encodeURIComponent(first.nextCursor)}`);
  assert.equal(next.status, 200);
  /** @type {typeof first} */
  const last = await next.json();
  assert.deepEqual(last.items.map(({ arxivId }) => arxivId), ["2612.00005", "2612.00004", "2612.00003"]);
  assert.equal(last.nextCursor, null);
  assert.equal(new Set([...first.items, ...last.items].map(({ arxivId }) => arxivId)).size, 27);

  const invalid = await fetch(`${url}?cursor=invalid`);
  assert.equal(invalid.status, 400);
  assert.match((await invalid.json()).error, /cursor/i);
});

test("Explore's next page can be opened with JavaScript disabled", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/explore?topic=Reasoning%20%26%20planning`);
    await page.getByRole("link", { name: "Load more covers" }).click();
    await expect(page).toHaveURL((url) => url.searchParams.get("topic") === "Reasoning & planning");
    const covers = page.getByRole("list", { name: "Deck covers" });
    await expect(covers.getByRole("link", { name: "Cover 2612.00004" })).toBeVisible();
    await expect(covers.getByRole("link")).toHaveCount(1);
    await expect(page.getByRole("status").getByText("No more covers.")).toBeVisible();
  }, { javaScriptEnabled: false });
});

test("scrolling appends covers from the selected topic and announces the end", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/explore?topic=Reasoning%20%26%20planning`);
    const covers = page.getByRole("list", { name: "Deck covers" });
    await expect(covers.getByRole("link")).toHaveCount(24);

    await page.keyboard.press("End");
    await covers.getByRole("link", { name: "Cover 2612.00004" }).waitFor();
    await expect(covers.getByRole("link")).toHaveCount(25);
    await expect(covers.getByRole("link", { name: "Cover 2612.00003" })).toHaveCount(0);
    await expect(page.getByRole("status").getByText("No more covers.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Load more covers" })).toHaveCount(0);
    await expect(page).toHaveURL((url) => url.searchParams.get("topic") === "Reasoning & planning");
  }, { viewport: { width: 375, height: 667 } });
});

test("the guest can retry loading covers without losing the current grid", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/explore`);
    const covers = page.getByRole("list", { name: "Deck covers" });
    await page.context().setOffline(true);
    await page.keyboard.press("End");
    await expect(page.getByRole("status").getByText(
      "Could not load more covers. You're offline. Reconnect to try again.", { exact: true },
    )).toBeVisible();
    await expect(covers.getByRole("link")).toHaveCount(24);

    await page.context().setOffline(false);
    await page.getByRole("link", { name: "Load more covers" }).press("Enter");
    const firstAdded = covers.getByRole("link", { name: "Cover 2612.00005" });
    await firstAdded.and(page.locator(":focus")).waitFor();
    await expect(covers.getByRole("link")).toHaveCount(27);
    await expect(page).toHaveURL(`${baseUrl}/explore`);
  }, { viewport: { width: 375, height: 667 } });
});
