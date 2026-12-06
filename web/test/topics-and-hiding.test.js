import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { test } from "node:test";
import { URL } from "node:url";
import { baseUrl, useLocalApp, withBrowserPage } from "./local-app.js";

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
    await page.getByText("Follow topics to see their papers here.", { exact: true }).waitFor();
    assert.deepEqual(await visiblePapers(page), []);

    await page.getByRole("button", { name: "Follow Systems", exact: true }).press("Enter");
    await page.getByRole("article", { name: "Paper 2612.00002" }).waitFor();
    await page.reload();
    assert.deepEqual(await visiblePapers(page), ["Paper 2612.00002", "Paper 2612.00003"]);

    const own = await page.request.get(`${baseUrl}/api/feed?tab=topics`);
    assert.equal(own.status(), 200);
    assert.equal(own.headers()["cache-control"], "private, no-store");
    assert.deepEqual((await own.json()).items.map((/** @type {{ arxivId: string }} */ item) => item.arxivId),
      ["2612.00002", "2612.00003"]);
    const anotherGuest = await fetch(`${baseUrl}/api/feed?tab=topics`);
    assert.deepEqual((await anotherGuest.json()).items, []);

    await page.getByRole("button", { name: "Unfollow Systems", exact: true }).click();
    await page.getByText("Follow topics to see their papers here.", { exact: true }).waitFor();
    assert.deepEqual(await visiblePapers(page), []);
  }, { viewport: { width: 375, height: 667 } });
});

test("muting a topic keeps its papers out of every page of For you", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/?tab=topics`);
    await page.getByRole("button", { name: "Follow Systems", exact: true }).click();
    await page.getByRole("article", { name: "Paper 2612.00002" }).waitFor();
    await page.getByRole("button", { name: "Mute Systems", exact: true }).click();
    await page.getByRole("button", { name: "Unmute Systems", exact: true }).waitFor();
    assert.deepEqual(await visiblePapers(page), []);

    await page.goto(`${baseUrl}/?tab=for-you&sort=newest`);
    await page.reload();
    assert.deepEqual((await visiblePapers(page)).slice(0, 3),
      ["Paper 2612.00004", "Paper 2612.00005", "Paper 2612.00006"]);
    await page.keyboard.press("End");
    await page.getByRole("article", { name: "Paper 2612.00010" }).waitFor();
    assert.equal(await page.getByRole("article").count(), 8);
    assert.equal(await page.getByRole("article", { name: /Paper 2612\.0000[23]/ }).count(), 0);

    const other = await fetch(`${baseUrl}/api/feed?tab=for-you&sort=newest`);
    assert.match(await other.text(), /Paper 2612\.00002/);

    await page.getByRole("tab", { name: "Topics" }).click();
    await page.getByRole("button", { name: "Unmute Systems", exact: true }).click();
    await page.getByRole("button", { name: "Mute Systems", exact: true }).waitFor();
    await page.getByRole("tab", { name: "For you" }).click();
    await page.getByRole("article", { name: "Paper 2612.00002" }).waitFor();
  }, { viewport: { width: 375, height: 667 } });
});

test("See fewer like this hides a paper, lowers similar papers in For you, and can be undone after reload", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/?tab=fresh`);
    const paper = page.getByRole("article", { name: "Paper 2612.00002" });
    await paper.getByRole("button", { name: "See fewer like this" }).press("Enter");
    const undo = page.getByRole("button", { name: "Undo" });
    await undo.waitFor();
    assert.equal(new URL(page.url()).searchParams.get("tab"), "fresh");
    await page.reload();
    await undo.waitFor();
    assert.equal(await paper.count(), 0);
    assert.ok(await page.getByRole("article", { name: "Paper 2612.00003" }).isVisible());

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

    await undo.press("Enter");
    await paper.waitFor();
    await page.reload();
    assert.ok(await paper.isVisible());
    const restored = await (await page.request.get(forYou)).json();
    assert.deepEqual(restored.items.slice(0, 2).map((/** @type {{ arxivId: string }} */ item) => item.arxivId),
      ["2612.00002", "2612.00003"]);
  }, { viewport: { width: 375, height: 667 }, javaScriptEnabled: false });
});

test("Settings opens the feed with the guest's default tab and order unless the URL overrides them", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/settings`);
    await page.getByRole("combobox", { name: "Default tab" }).selectOption({ label: "Fresh" });
    await page.getByRole("combobox", { name: "Default order" }).selectOption({ label: "Longest" });
    await page.getByRole("button", { name: "Save settings" }).click();
    await page.getByText("Settings saved.", { exact: true }).waitFor();

    await page.getByRole("link", { name: "Feed" }).click();
    await page.getByRole("tab", { name: "Fresh", selected: true }).waitFor();
    await page.reload();
    assert.equal(await page.getByRole("tab", { selected: true }).textContent(), "Fresh");
    assert.equal(await page.getByRole("combobox", { name: "Sort by" }).inputValue(), "longest");
    assert.deepEqual((await visiblePapers(page)).slice(0, 2), ["Paper 2612.00007", "Paper 2612.00004"]);

    const own = await page.request.get(`${baseUrl}/api/feed`);
    const other = await fetch(`${baseUrl}/api/feed`);
    assert.equal(own.status(), 200);
    assert.equal(other.status, 200);
    assert.equal((await own.json()).items[0].arxivId, "2612.00007");
    assert.equal((await other.json()).items[0].arxivId, "2612.00002");

    await page.goto(`${baseUrl}/?tab=trending&sort=shortest`);
    assert.equal(await page.getByRole("tab", { selected: true }).textContent(), "Trending");
    assert.equal(await page.getByRole("combobox", { name: "Sort by" }).inputValue(), "shortest");
    assert.equal((await visiblePapers(page))[0], "Paper 2612.00002");

    await page.getByRole("combobox", { name: "Sort by" }).selectOption("default");
    await page.getByRole("button", { name: "Apply" }).click();
    assert.equal(await page.getByRole("combobox", { name: "Sort by" }).inputValue(), "default");
    await page.getByRole("tab", { name: "Fresh" }).click();
    assert.equal(await page.getByRole("combobox", { name: "Sort by" }).inputValue(), "default");
    assert.equal((await visiblePapers(page))[0], "Paper 2612.00002");
  });
});

test("the hide API handles retries and keeps the paper hidden only for the guest who requested it", async () => {
  const guest = await fetch(`${baseUrl}/api/me`);
  const [cookie] = guest.headers.getSetCookie();
  assert.ok(cookie);
  const headers = { cookie: cookie.split(";")[0] };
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
