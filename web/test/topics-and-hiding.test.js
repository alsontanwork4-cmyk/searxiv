import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { test } from "node:test";
import { URLSearchParams } from "node:url";
import { baseUrl, expect, useLocalApp, visitorUserAgent, visitorWriteHeaders, withBrowserPage } from "./local-app.js";

useLocalApp({ seed: seedPapers });

/** @param {string} directory */
function seedPapers(directory) {
  // Set up published decks while the reviewer interface is under development.
  const fixtures = `WITH fixtures(id, day, topic, seconds) AS (VALUES
    ('2612.00002', '2026-12-05', 'Systems', 45),
    ('2612.00003', '2026-12-04', 'Systems', 90),
    ('2612.00004', '2026-12-03', 'Learning', 180),
    ('2612.00005', '2026-12-02', 'Learning', 75),
    ('2612.00006', '2026-12-01', 'Learning', 55),
    ('2612.00007', '2026-11-30', 'Learning', 200),
    ('2612.00008', '2026-11-29', 'Learning', 120),
    ('2612.00009', '2026-11-28', 'Learning', 100),
    ('2612.00010', '2026-11-27', 'Learning', 110)
  )`;
  execFileSync(process.execPath, [
    "node_modules/wrangler/bin/wrangler.js", "d1", "execute", "DB", "--config", "web/wrangler.jsonc",
    "--local", "--persist-to", directory, "--command", `
      ${fixtures}
      INSERT INTO papers (arxiv_id, title) SELECT id, 'Paper ' || id FROM fixtures;

      ${fixtures}
      INSERT INTO decks (arxiv_id, paper_version, content, state, evidence, cost_usd_micros)
      SELECT id, 1, json_set(
        sample.content, '$.arxivId', id, '$.paperVersion', 1, '$.readTimeSeconds', seconds,
        '$.slides[0].date', day, '$.slides[0].originalTitle', 'Paper ' || id
      ), 'published', '[]', 0
      FROM fixtures CROSS JOIN decks AS sample WHERE sample.arxiv_id = '2612.00001';

      ${fixtures}
      INSERT INTO paper_metadata (arxiv_id, paper_version, primary_topic, abstract)
      SELECT id, 1, topic, 'Paper about ' || topic FROM fixtures;
    `,
  ], { env: { ...process.env, WRANGLER_SEND_METRICS: "false", WRANGLER_LOG_PATH: join(directory, "fixtures.log") } });
}

/** @param {import("playwright").Page} page */
function visiblePapers(page) {
  return page.getByRole("article").evaluateAll((cards) => cards.map((card) => card.getAttribute("aria-label")));
}

test("Topics shows only followed topics and remembers the guest's choices", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/?tab=topics`);
    await expect(page.getByText("Follow topics to see their papers here.", { exact: true })).toBeVisible();
    await expect(page.getByRole("article")).toHaveCount(0);

    await page.getByRole("button", { name: "Follow Systems", exact: true }).press("Enter");
    await expect(page.getByRole("article", { name: "Paper 2612.00002" })).toBeVisible();
    await page.reload();
    await expect.poll(() => visiblePapers(page)).toEqual(["Paper 2612.00002", "Paper 2612.00003"]);

    const own = await page.request.get(`${baseUrl}/api/feed?tab=topics`);
    assert.equal(own.status(), 200);
    assert.equal(own.headers()["cache-control"], "private, no-store");
    assert.deepEqual((await own.json()).items.map((/** @type {{ arxivId: string }} */ item) => item.arxivId),
      ["2612.00002", "2612.00003"]);
    const anotherGuest = await fetch(`${baseUrl}/api/feed?tab=topics`);
    assert.deepEqual((await anotherGuest.json()).items, []);

    await page.getByRole("button", { name: "Unfollow Systems", exact: true }).click();
    await expect(page.getByText("Follow topics to see their papers here.", { exact: true })).toBeVisible();
    await expect(page.getByRole("article")).toHaveCount(0);
  }, { userAgent: visitorUserAgent, viewport: { width: 375, height: 667 } });
});

test("muting a topic keeps its papers out of every page of For you", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/?tab=topics`);
    await page.getByRole("button", { name: "Follow Systems", exact: true }).click();
    await expect(page.getByRole("article", { name: "Paper 2612.00002" })).toBeVisible();
    await page.getByRole("button", { name: "Mute Systems", exact: true }).click();
    await expect(page.getByRole("button", { name: "Unmute Systems", exact: true })).toBeVisible();
    await expect(page.getByRole("article")).toHaveCount(0);

    await page.goto(`${baseUrl}/?tab=for-you&sort=newest`);
    await page.reload();
    await expect.poll(async () => (await visiblePapers(page)).slice(0, 3)).toEqual(["Paper 2612.00004", "Paper 2612.00005", "Paper 2612.00006"]);
    await page.getByText("Scroll for more papers.", { exact: true }).scrollIntoViewIfNeeded();
    await expect(page.getByRole("article", { name: "Paper 2612.00010" })).toBeVisible();
    await expect(page.getByRole("article")).toHaveCount(8);
    await expect(page.getByRole("article", { name: /Paper 2612\.0000[23]/ })).toHaveCount(0);

    const other = await fetch(`${baseUrl}/api/feed?tab=for-you&sort=newest`);
    assert.match(await other.text(), /Paper 2612\.00002/);

    await page.goto(`${baseUrl}/?tab=fresh`);
    const muted = page.getByRole("article", { name: "Paper 2612.00002" });
    await expect(muted).toBeVisible();
    await muted.getByRole("button", { name: "More options" }).click();
    const more = muted.getByRole("dialog");
    await expect(more).toBeVisible();
    await expect(more.getByRole("link", { name: "Open in Flow" })).toHaveCount(0);
    assert.equal((await page.request.get(`${baseUrl}/flow?tab=fresh&id=2612.00002`)).status(), 404);
    await page.keyboard.press("Escape");
    await expect(more).toBeHidden();
    await page.getByRole("link", { name: "Flow", exact: true }).click();
    await expect(page.getByRole("region", { name: "Paper 2612.00004" })).toBeVisible();
    await page.getByRole("link", { name: "Back to the feed" }).click();
    await page.getByRole("tab", { name: "Topics" }).click();
    await page.getByRole("button", { name: "Unmute Systems", exact: true }).click();
    await expect(page.getByRole("button", { name: "Mute Systems", exact: true })).toBeVisible();
    await page.getByRole("tab", { name: "For you" }).click();
    await expect(page.getByRole("article", { name: "Paper 2612.00002" })).toBeVisible();
  }, { userAgent: visitorUserAgent, viewport: { width: 375, height: 667 } });
});

test("Not interested hides a paper, lowers similar papers in For you, and can be undone after reload", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/?tab=fresh`);
    const paper = page.getByRole("article", { name: "Paper 2612.00002" });
    await paper.getByLabel("More options", { exact: true }).filter({ visible: true }).press("Enter");
    await paper.getByRole("button", { name: "Not interested" }).press("Enter");
    const undo = page.getByRole("button", { name: "Undo" });
    await expect(undo).toBeVisible();
    await expect(page).toHaveURL((url) => url.searchParams.get("tab") === "fresh");
    await page.reload();
    await expect(undo).toBeVisible();
    await expect(paper).toHaveCount(0);
    await expect(page.getByRole("article", { name: "Paper 2612.00003" })).toBeVisible();

    const forYou = `${baseUrl}/api/feed?tab=for-you&sort=default`;
    const ranked = await (await page.request.get(forYou)).json();
    assert.equal(ranked.items[0].arxivId, "2612.00004");
    assert.doesNotMatch(JSON.stringify(ranked.items), /Paper 2612\.0000[23]/);
    const next = await (await page.request.get(`${forYou}&cursor=${ranked.nextCursor}`)).json();
    assert.match(JSON.stringify(next.items), /Paper 2612\.00003/);
    assert.doesNotMatch(JSON.stringify(next.items), /Paper 2612\.00002/);
    const other = await (await fetch(forYou)).json();
    assert.deepEqual(other.items.slice(0, 2).map((/** @type {{ arxivId: string }} */ item) => item.arxivId),
      ["2612.00002", "2612.00003"]);
    assert.equal((await page.request.get(`${baseUrl}/p/2612.00002`)).status(), 200);

    const [cookie] = await page.context().cookies(baseUrl);
    assert.ok(cookie);
    const headers = visitorWriteHeaders(`${cookie.name}=${cookie.value}`);
    for (const id of ["2612.00002", "2612.00003"]) {
      const reading = await page.request.post(`${baseUrl}/api/telemetry/reading/${id}`, {
        headers, data: { paperVersion: 1, slide: 2 },
      });
      assert.equal(reading.status(), 204);
    }
    const withReading = await (await page.request.get(forYou)).json();
    assert.deepEqual(withReading.items.slice(0, 4).map((/** @type {{ arxivId: string }} */ item) => item.arxivId), [
      "2612.00004", "2612.00005", "2612.00003", "2612.00006",
    ]);

    await undo.press("Enter");
    await expect(paper).toBeVisible();
    await page.reload();
    await expect(paper).toBeVisible();
    const restored = await (await page.request.get(forYou)).json();
    assert.deepEqual(restored.items.slice(0, 2).map((/** @type {{ arxivId: string }} */ item) => item.arxivId),
      ["2612.00002", "2612.00003"]);
  }, { userAgent: visitorUserAgent, viewport: { width: 375, height: 667 }, javaScriptEnabled: false });
});

test("Settings opens the feed with the guest's default tab and order unless the URL overrides them", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/settings`);
    await page.getByRole("radio", { name: "Fresh", exact: true }).click();
    await expect(page).toHaveURL(/#settings-defaultTab-fresh$/);
    await page.getByRole("radio", { name: "Longest", exact: true }).click();
    await expect(page).toHaveURL(/#settings-defaultSort-longest$/);
    await expect(page.getByText("Settings saved.", { exact: true })).toBeVisible();

    await page.getByRole("link", { name: "Feed" }).click();
    await expect(page.getByRole("tab", { name: "Fresh", selected: true })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("tab", { selected: true })).toHaveText("Fresh");
    const open = page.getByRole("button", { name: "Sort and filter" });
    await open.click();
    await expect(page.getByRole("radio", { name: "Longest first" })).toBeChecked();
    await page.keyboard.press("Escape");
    await expect.poll(async () => (await visiblePapers(page)).slice(0, 2)).toEqual(["Paper 2612.00007", "Paper 2612.00004"]);

    const own = await page.request.get(`${baseUrl}/api/feed`);
    const other = await fetch(`${baseUrl}/api/feed`);
    assert.equal(own.status(), 200);
    assert.equal(other.status, 200);
    assert.equal((await own.json()).items[0].arxivId, "2612.00007");
    assert.equal((await other.json()).items[0].arxivId, "2612.00002");

    await page.goto(`${baseUrl}/?tab=trending&sort=shortest`);
    await expect(page.getByRole("tab", { selected: true })).toHaveText("Trending");
    await open.click();
    await expect(page.getByRole("radio", { name: "Shortest first" })).toBeChecked();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("article").first()).toHaveAccessibleName("Paper 2612.00002");

    await open.click();
    await page.getByRole("radio", { name: "Default for this tab" }).check();
    await page.getByRole("button", { name: "Done" }).click();
    await expect(page).toHaveURL((url) => url.searchParams.get("sort") === "default");
    await open.click();
    await expect(page.getByRole("radio", { name: "Default for this tab" })).toBeChecked();
    await page.keyboard.press("Escape");
    await page.getByRole("tab", { name: "Fresh" }).click();
    await expect(page.getByRole("tab", { name: "Fresh", selected: true })).toBeVisible();
    await open.click();
    await expect(page.getByRole("radio", { name: "Default for this tab" })).toBeChecked();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("article").first()).toHaveAccessibleName("Paper 2612.00002");
  });
});

test("hide, follow and mute writes require the shared guest write protection", async () => {
  const guest = await fetch(`${baseUrl}/api/me`);
  const [cookie] = guest.headers.getSetCookie();
  assert.ok(cookie);
  const headers = visitorWriteHeaders(cookie.split(";")[0]);
  const address = `${baseUrl}/api/reactions/hides/2612.00002`;
  const refused = await fetch(address, { method: "PUT", headers: { ...headers, origin: "https://example.org" } });
  assert.equal(refused.status, 403);
  const allowed = await fetch(address, { method: "PUT", headers });
  assert.equal(allowed.status, 200);
  const undo = await fetch(address, { method: "DELETE", headers: { ...headers, cookie: "" } });
  assert.equal(undo.status, 403);

  for (const [route, values] of [
    ["hides", { paper: "2612.00002", action: "undo" }],
    ["topics", { topic: "Systems", state: "followed" }],
    ["topics", { topic: "Systems", state: "muted" }],
  ]) {
    const refusedForm = await fetch(`${baseUrl}/feed/${route}`, {
      method: "POST",
      headers: { ...headers, "user-agent": "crawler" },
      body: new URLSearchParams(/** @type {Record<string, string>} */ (values)),
      redirect: "manual",
    });
    assert.equal(refusedForm.status, 403);
  }
});

test("the hide API handles retries and keeps the paper hidden only for the guest who requested it", async () => {
  const guest = await fetch(`${baseUrl}/api/me`);
  const [cookie] = guest.headers.getSetCookie();
  assert.ok(cookie);
  const headers = visitorWriteHeaders(cookie.split(";")[0]);
  const arxivId = "2612.00002";
  const address = `${baseUrl}/api/reactions/hides/${arxivId}`;
  const feed = `${baseUrl}/api/feed?tab=fresh`;

  for (const response of await Promise.all([
    fetch(address, { method: "PUT", headers }),
    fetch(address, { method: "PUT", headers }),
  ])) {
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.deepEqual(await response.json(), { arxivId, hidden: true });
  }
  assert.doesNotMatch(await (await fetch(feed, { headers })).text(), /Paper 2612\.00002/);
  assert.match(await (await fetch(feed)).text(), /Paper 2612\.00002/);

  const undone = await fetch(address, { method: "DELETE", headers });
  assert.equal(undone.status, 200);
  assert.deepEqual(await undone.json(), { arxivId, hidden: false });
  assert.match(await (await fetch(feed, { headers })).text(), /Paper 2612\.00002/);

  const missing = await fetch(`${baseUrl}/api/reactions/hides/2612.99999`, { method: "PUT", headers });
  assert.equal(missing.status, 404);
  assert.deepEqual(await missing.json(), { error: "Paper not found." });
});

test("Flow skips hidden papers in feed order and respects Undo", async () => {
  const guest = await fetch(`${baseUrl}/api/me`);
  const [cookie] = guest.headers.getSetCookie();
  assert.ok(cookie);
  const headers = visitorWriteHeaders(cookie.split(";")[0]);
  const hideUrl = `${baseUrl}/api/reactions/hides/2612.00003`;
  const flowUrl = `${baseUrl}/flow?tab=fresh&id=2612.00002`;

  assert.equal((await fetch(hideUrl, { method: "PUT", headers })).status, 200);
  assert.equal((await fetch(`${baseUrl}/flow?tab=fresh&id=2612.00003`, { headers })).status, 404);
  const withoutHidden = await fetch(flowUrl, { headers });
  assert.equal(withoutHidden.status, 200);
  assert.match(await withoutHidden.text(), /href="\/flow\?[^"]*id=2612\.00004" data-next-paper/);

  assert.equal((await fetch(hideUrl, { method: "DELETE", headers })).status, 200);
  const restored = await fetch(flowUrl, { headers });
  assert.match(await restored.text(), /href="\/flow\?[^"]*id=2612\.00003" data-next-paper/);
});
