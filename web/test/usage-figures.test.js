import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { describe, test } from "node:test";
import { baseUrl, expect, useLocalApp, visitorUserAgent, visitorWriteHeaders, withBrowserPage } from "./local-app.js";

const ownerSecret = randomBytes(32).toString("hex");
const usagePath = "/owner/usage";
const samplePaper = "2612.00001";
const secondPaper = "2612.00002";

describe("with owner access configured", () => {
  useLocalApp({ vars: { OWNER_ACCESS_SECRET: ownerSecret }, seed: seedSecondPaper });

  /** @param {string} directory */
  function seedSecondPaper(directory) {
    execFileSync(process.execPath, [
      "node_modules/wrangler/bin/wrangler.js", "d1", "execute", "DB", "--config", "web/wrangler.jsonc",
      "--local", "--persist-to", directory, "--command", `
        INSERT INTO papers (arxiv_id, title) VALUES ('${secondPaper}', 'A second paper');
        INSERT INTO decks (arxiv_id, paper_version, content, state, evidence, cost_usd_micros)
        SELECT '${secondPaper}', paper_version,
          json_set(content, '$.arxivId', '${secondPaper}', '$.slides[0].originalTitle', 'A second paper'),
          state, evidence, cost_usd_micros FROM decks WHERE arxiv_id = '${samplePaper}';
      `,
    ], { env: { ...process.env, WRANGLER_LOG_PATH: join(directory, "fixtures.log"), WRANGLER_SEND_METRICS: "false" } });
  }

  test("the owner unlocks the usage figures with a form and returns with a secure session", async () => {
    await withBrowserPage(async (page) => {
      const url = `${baseUrl}${usagePath}`;
      const crossSite = await fetch(url, {
        method: "POST", headers: { origin: "https://example.test", "sec-fetch-site": "cross-site" },
        body: new globalThis.URLSearchParams({ secret: ownerSecret }), redirect: "manual",
      });
      assert.equal(crossSite.status, 403);
      assert.deepEqual(crossSite.headers.getSetCookie(), []);

      assert.equal((await page.goto(`${url}?secret=${ownerSecret}`))?.status(), 401);
      const secret = page.getByLabel("Owner access secret");
      const unlock = page.getByRole("button", { name: "Unlock" });
      await expect(secret).toBeVisible();
      await expect(page.getByRole("heading", { name: "Usage figures" })).toHaveCount(0);

      await secret.fill("incorrect");
      await unlock.click();
      await expect(page.getByRole("alert")).toHaveText("Invalid owner access secret.");
      await secret.fill(ownerSecret);
      await unlock.click();
      await expect(page).toHaveURL(url);
      await expect(page.getByRole("heading", { name: "Usage figures" })).toBeVisible();

      const response = await page.reload();
      assert.equal(response?.headers()["cache-control"], "private, no-store");
      await expect(page.getByRole("heading", { name: "Usage figures" })).toBeVisible();
      const [session] = await page.context().cookies(url);
      assert.ok(session?.secure && session.httpOnly);
      assert.equal(session.sameSite, "Strict");
      assert.ok(!session.value.includes(ownerSecret));
      const forged = `${session.name}=${session.value.replace(/^\d/, (digit) => digit === "9" ? "8" : "9")}`;
      assert.equal((await fetch(url, { headers: { cookie: forged } })).status, 401);
    }, { viewport: { width: 375, height: 667 } });
  });

  /** @param {import("playwright").Page} page */
  async function openUsage(page) {
    const url = `${baseUrl}${usagePath}`;
    const session = await page.request.post(url, {
      headers: { origin: baseUrl }, form: { secret: ownerSecret }, maxRedirects: 0,
    });
    assert.equal(session.status(), 303);
    await page.goto(url);
    await expect(page.getByRole("heading", { name: "Usage figures" })).toBeVisible();
  }

  /** @param {import("playwright").Page} page */
  function todayUsage(page) {
    const today = new Date().toISOString().slice(0, 10);
    return page.getByRole("row").filter({ has: page.getByRole("rowheader", { name: today }) });
  }

  async function readerCookie() {
    const response = await fetch(`${baseUrl}/api/me`);
    const [cookie] = response.headers.getSetCookie();
    assert.ok(cookie);
    return cookie.split(";")[0];
  }

  /** @param {string} cookie @param {string} arxivId @param {number} slide */
  function readSlide(cookie, arxivId, slide) {
    return fetch(`${baseUrl}/api/telemetry/reading/${arxivId}`, {
      method: "POST", headers: { ...visitorWriteHeaders(cookie), "content-type": "application/json" },
      body: JSON.stringify({ paperVersion: 2, slide }),
    });
  }

  test("the daily visitor count deduplicates repeat visits and excludes automated clients", async () => {
    assert.equal((await fetch(baseUrl)).status, 200);
    await withBrowserPage(async (page) => {
      assert.equal((await page.goto(baseUrl))?.status(), 200);
    });

    await withBrowserPage(async (page) => {
      assert.equal((await page.goto(baseUrl))?.status(), 200);
      assert.equal((await page.goto(`${baseUrl}/explore`))?.status(), 200);
    }, { userAgent: visitorUserAgent });
    await withBrowserPage(async (page) => {
      assert.equal((await page.goto(`${baseUrl}/explore`))?.status(), 200);

      await openUsage(page);
      await expect(todayUsage(page).getByRole("cell").first()).toHaveText("2");
    }, { userAgent: visitorUserAgent });
  });

  test("the owner sees daily likes and comments from accepted reader actions", async () => {
    const headers = visitorWriteHeaders(await readerCookie());
    const likes = `${baseUrl}/api/reactions/likes/${samplePaper}`;
    const like = () => fetch(likes, { method: "PUT", headers });
    for (const response of await Promise.all([like(), like()])) assert.equal(response.status, 200);
    assert.equal((await fetch(likes, { method: "DELETE", headers })).status, 200);

    const comments = `${baseUrl}/api/papers/${samplePaper}/comments`;
    const post = (/** @type {string} */ body, userAgent = visitorUserAgent) => fetch(comments, {
      method: "POST", headers: { ...headers, "content-type": "application/json", "user-agent": userAgent },
      body: JSON.stringify({ body }),
    });
    assert.equal((await post("Automated comment", "ExampleBot/1.0")).status, 403);
    assert.equal((await post("   ")).status, 400);
    const posted = await post("A reader comment");
    assert.equal(posted.status, 201);
    const { id } = await posted.json();
    assert.equal((await fetch(`${baseUrl}/api/comments/${id}`, { method: "DELETE", headers })).status, 200);

    await withBrowserPage(async (page) => {
      await openUsage(page);
      const daily = page.getByRole("table", { name: /Daily usage/ });
      await expect(daily.getByRole("columnheader", { name: "Likes added" })).toBeVisible();
      await expect(daily.getByRole("columnheader", { name: "Comments posted" })).toBeVisible();
      await expect(todayUsage(page).getByRole("cell").nth(1)).toHaveText("1");
      await expect(todayUsage(page).getByRole("cell").nth(2)).toHaveText("1");
    });
  });

  test("the most-opened decks combine paper, Flow and in-feed reading without counting repeat opens", async () => {
    await withBrowserPage(async (page) => {
      assert.equal((await page.goto(`${baseUrl}/p/${samplePaper}`))?.status(), 200);
      assert.equal((await page.goto(`${baseUrl}/p/${samplePaper}/2`))?.status(), 200);
      assert.equal((await page.goto(`${baseUrl}/flow?id=${samplePaper}`))?.status(), 200);
      assert.equal((await page.goto(`${baseUrl}/p/${samplePaper}/99`))?.status(), 404);

      const [guest] = await page.context().cookies();
      assert.ok(guest);
      const reading = await readSlide(`${guest.name}=${guest.value}`, secondPaper, 1);
      assert.equal(reading.status, 204);
    }, { userAgent: visitorUserAgent });

    await withBrowserPage(async (page) => {
      assert.equal((await page.goto(`${baseUrl}/flow?id=${samplePaper}`))?.status(), 200);
      await openUsage(page);
      const ranking = page.getByRole("table", { name: /Most-opened decks/ });
      await expect(ranking.getByRole("rowheader")).toHaveText(["Selective Caching for Repeated Requests", "A second paper"]);
      await expect(ranking.getByRole("cell")).toHaveText(["2", "1"]);
    }, { userAgent: visitorUserAgent });
  });

  test("daily decks finished counts the first recorded completion for each reader and deck", async () => {
    const reader = await readerCookie();
    assert.equal((await readSlide(reader, samplePaper, 7)).status, 204);
    const finish = () => readSlide(reader, samplePaper, 8);
    for (const response of await Promise.all([finish(), finish()])) assert.equal(response.status, 204);
    assert.equal((await readSlide(await readerCookie(), samplePaper, 8)).status, 204);
    const unfinished = await readerCookie();
    assert.equal((await readSlide(unfinished, samplePaper, 9)).status, 404);
    assert.equal((await readSlide(unfinished, samplePaper, 4)).status, 204);

    await withBrowserPage(async (page) => {
      await openUsage(page);
      await expect(page.getByRole("columnheader", { name: "Decks finished" })).toBeVisible();
      await expect(todayUsage(page).getByRole("cell").nth(3)).toHaveText("2");
    });
  });

  test("Privacy explains the usage figures and how browsers are counted", async () => {
    const privacy = await fetch(`${baseUrl}/privacy`);
    assert.equal(privacy.status, 200);
    assert.match(await privacy.text(), /<h2>Usage figures<\/h2>/);

    await withBrowserPage(async (page) => {
      await page.goto(`${baseUrl}/settings`);
      await page.getByRole("link", { name: "Privacy" }).click();
      await expect(page).toHaveURL(`${baseUrl}/privacy`);
      await expect(page.getByRole("heading", { name: "Usage figures", level: 2 })).toBeVisible();
      const metrics = page.getByText(/daily visitors/);
      await expect(metrics).toContainText("deck opens, likes added, comments posted and first recorded deck completions");
      await expect(page.getByText(/temporary, day-specific fingerprints/)).toBeVisible();
    });
  });
});

describe("with owner access unset", () => {
  useLocalApp({ vars: { OWNER_ACCESS_SECRET: "" } });

  test("the usage figures stay closed to visitors", async () => {
    const url = `${baseUrl}${usagePath}`;
    const locked = await fetch(url);
    assert.equal(locked.status, 404);
    assert.equal(locked.headers.get("cache-control"), "private, no-store");

    const attempted = await fetch(url, {
      method: "POST", headers: { origin: baseUrl },
      body: new globalThis.URLSearchParams({ secret: ownerSecret }), redirect: "manual",
    });
    assert.equal(attempted.status, 404);
    assert.deepEqual(attempted.headers.getSetCookie(), []);
  });
});
