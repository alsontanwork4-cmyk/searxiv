import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { test } from "node:test";
import {
  baseUrl, expect, observeBeforeResponse, useLocalApp, visitorUserAgent, visitorWriteHeaders, withBrowserPage,
} from "./local-app.js";

useLocalApp({ seed: seedPapers });

const arxivId = "2612.00001";
const title = "Selective Caching for Repeated Requests";

/** @param {string} directory */
function seedPapers(directory) {
  const fixtures = `WITH fixtures(id, day, topic, state) AS (VALUES
    ('2612.00002', '2026-12-03', 'Vision', 'published'),
    ('2612.00003', '2026-12-02', 'Efficient inference', 'published'),
    ('2612.00004', '2026-11-30', 'Vision', 'published'),
    ('2612.00005', '2026-11-29', 'Vision', 'published'),
    ('2612.00006', '2026-11-28', 'Vision', 'published'),
    ('2612.00007', '2026-11-27', 'Vision', 'published'),
    ('2612.00008', '2026-11-26', 'Vision', 'published'),
    ('2612.00009', '2026-12-05', 'Vision', 'unpublished')
  )`;
  execFileSync(process.execPath, [
    "node_modules/wrangler/bin/wrangler.js", "d1", "execute", "DB", "--config", "web/wrangler.jsonc",
    "--local", "--persist-to", directory, "--command", `
      ${fixtures}
      INSERT INTO papers (arxiv_id, title) SELECT id, 'Paper ' || id FROM fixtures;

      ${fixtures}
      INSERT INTO decks (arxiv_id, paper_version, content, state, evidence, cost_usd_micros)
      SELECT id, 1, json_set(seed.content, '$.arxivId', id, '$.paperVersion', 1, '$.slides[0].date', day,
        '$.slides[0].originalTitle', 'Paper ' || id), fixtures.state, '[]', 0
      FROM fixtures CROSS JOIN published_decks AS seed WHERE seed.arxiv_id = '2612.00001';

      ${fixtures}
      INSERT INTO paper_metadata (arxiv_id, paper_version, primary_topic, abstract)
      SELECT id, 1, topic, 'Paper about ' || topic FROM fixtures;

      INSERT INTO decks (arxiv_id, paper_version, content, state, evidence, cost_usd_micros)
      SELECT arxiv_id, 2, json_set(json_remove(content, '$.slides[5]'), '$.paperVersion', 2,
        '$.slides[5].number', 6, '$.slides[6].number', 7), state, evidence, cost_usd_micros
      FROM published_decks JOIN decks USING (arxiv_id, paper_version, content) WHERE arxiv_id = '2612.00006';

      INSERT INTO paper_metadata (arxiv_id, paper_version, primary_topic, abstract)
      SELECT arxiv_id, 2, primary_topic, abstract FROM paper_metadata WHERE arxiv_id = '2612.00006';

      INSERT INTO guests (id, cookie_token, display_name) VALUES
        ('old-reader-1', 'old-test-session-1', 'Test reader 1'),
        ('old-reader-2', 'old-test-session-2', 'Test reader 2');

      INSERT INTO likes (guest_id, arxiv_id, liked_at)
      SELECT id, '2612.00008', datetime('now', '-8 days') FROM guests;

      INSERT INTO reading_progress (guest_id, arxiv_id, furthest_slide, finished, last_seen_at, last_read_at)
      SELECT id, '2612.00008', 3, 0, datetime('now', '-8 days'), datetime('now', '-8 days') FROM guests;
    `,
  ], { env: { ...process.env, WRANGLER_LOG_PATH: join(directory, "fixtures.log"), WRANGLER_SEND_METRICS: "false" } });
}

async function guestHeaders() {
  const response = await fetch(`${baseUrl}/api/me`);
  const [cookie] = response.headers.getSetCookie();
  assert.ok(cookie);
  return { cookie: cookie.split(";")[0] };
}

/** @param {{ cookie: string }} guest @param {number} slide @param {string} [paper] @param {number} [paperVersion] */
function recordReading(guest, slide, paper = arxivId, paperVersion = paper === arxivId ? 2 : 1) {
  return fetch(`${baseUrl}/api/telemetry/reading/${paper}`, {
    method: "POST",
    headers: { ...visitorWriteHeaders(guest.cookie), "Content-Type": "application/json" },
    body: JSON.stringify({ slide, paperVersion }),
  });
}

/** @param {HeadersInit} headers */
async function recentlyRead(headers) {
  const response = await fetch(`${baseUrl}/api/library/recently-read`, { headers });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  return (await response.json()).items;
}

test("reading progress belongs to the guest and never moves backwards", async () => {
  const guest = await guestHeaders();
  const otherGuest = await guestHeaders();
  assert.equal((await recordReading(guest, 1)).status, 204);
  assert.deepEqual(await recentlyRead(guest), []);

  for (const response of await Promise.all([recordReading(guest, 4), recordReading(guest, 2)])) {
    assert.equal(response.status, 204);
  }
  assert.deepEqual(await recentlyRead(guest), [{ arxivId, title, furthestSlide: 4, finished: false }]);

  assert.equal((await recordReading(guest, 8)).status, 204);
  assert.equal((await recordReading(guest, 3)).status, 204);
  assert.deepEqual(await recentlyRead(guest), [{ arxivId, title, furthestSlide: 8, finished: true }]);
  assert.deepEqual(await recentlyRead(otherGuest), []);
});

test("completion uses the published deck version that was actually read", async () => {
  const guest = await guestHeaders();
  const paper = "2612.00006";
  assert.equal((await recordReading(guest, 7, paper, 1)).status, 204);
  assert.deepEqual(await recentlyRead(guest), [{ arxivId: paper, title: `Paper ${paper}`, furthestSlide: 7, finished: false }]);
  assert.equal((await recordReading(guest, 8, paper, 1)).status, 204);
  assert.deepEqual(await recentlyRead(guest), [{ arxivId: paper, title: `Paper ${paper}`, furthestSlide: 8, finished: true }]);
});

test("reading writes refuse automated and cross-site requests and require a published slide", async () => {
  const guest = await guestHeaders();
  const visitor = visitorWriteHeaders(guest.cookie);
  const headers = { cookie: guest.cookie, "Content-Type": "application/json" };
  const url = `${baseUrl}/api/telemetry/reading/${arxivId}`;
  for (const signals of /** @type {Record<string, string>[]} */ ([
    {},
    { ...visitor, "user-agent": "Mozilla/5.0 HeadlessChrome/145.0.0.0" },
    { ...visitor, "user-agent": "Playwright" },
    { ...visitor, "sec-fetch-site": "cross-site" },
    { ...visitor, origin: "https://example.test" },
    { ...visitor, cookie: `${guest.cookie.split("=")[0]}=expired` },
  ])) {
    const response = await fetch(url, {
      method: "POST", headers: { ...headers, ...signals }, body: '{"paperVersion":2,"slide":8}',
    });
    assert.equal(response.status, 403);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
  }
  assert.equal((await recordReading(guest, 2.5)).status, 400);
  assert.equal((await recordReading(guest, 9)).status, 404);
  assert.equal((await recordReading(guest, 2, "2612.99999")).status, 404);
  assert.deepEqual(await recentlyRead(guest), []);
});

/** @param {(page: import("playwright").Page) => Promise<void>} read */
function withReaderPage(read) {
  return withBrowserPage(async (page) => {
    // Exercise the reader path with real browser input while leaving the Worker unmodified.
    await page.addInitScript(() => Object.defineProperty(navigator, "webdriver", { value: false }));
    await read(page);
  }, { userAgent: visitorUserAgent });
}

test("a visible deck records seen, progress and finish while slide controls stay responsive", async () => {
  await withReaderPage(async (page) => {
    const readingUrl = `${baseUrl}/api/telemetry/reading/${arxivId}`;
    const readingAt = (/** @type {number} */ slide) => page.waitForResponse((response) =>
      response.url() === readingUrl && response.request().postDataJSON()?.slide === slide);
    /** @type {number[]} */
    const sentSlides = [];
    page.on("request", (request) => {
      if (request.url() === readingUrl) sentSlides.push(request.postDataJSON().slide);
    });
    await page.goto(`${baseUrl}/p/${arxivId}`);
    await page.getByRole("group", { name: "1 of 8" }).scrollIntoViewIfNeeded();
    assert.deepEqual(sentSlides, []);
    const seen = readingAt(1);
    await page.keyboard.press("Shift");
    assert.equal((await seen).status(), 204);

    const next = page.getByRole("button", { name: "Next slide" });
    const advanced = await observeBeforeResponse(page, readingUrl, async () => {
      await next.press("Enter");
      await expect(page.getByText("Slide 2 of 8", { exact: true })).toBeVisible();
    });
    assert.equal(advanced.status(), 204);
    assert.equal(advanced.request().postDataJSON().slide, 2);

    const finished = readingAt(8);
    for (let step = 0; step < 6; step++) await next.press("Enter");
    assert.equal((await finished).status(), 204);
    assert.deepEqual((await (await page.request.get(`${baseUrl}/api/library/recently-read`)).json()).items,
      [{ arxivId, title, furthestSlide: 8, finished: true }]);
  });
});

test("a shared link to the outro records completion when the guest views that slide", async () => {
  await withReaderPage(async (page) => {
    await page.goto(`${baseUrl}/p/${arxivId}/8`);
    await page.getByRole("group", { name: "8 of 8" }).scrollIntoViewIfNeeded();
    const [recorded] = await Promise.all([
      page.waitForResponse(`${baseUrl}/api/telemetry/reading/${arxivId}`),
      page.keyboard.press("Shift"),
    ]);
    assert.equal(recorded.status(), 204);
    const history = await page.request.get(`${baseUrl}/api/library/recently-read`);
    assert.deepEqual((await history.json()).items, [{ arxivId, title, furthestSlide: 8, finished: true }]);
  });
});

test("cached slide links work offline without replaying offline reading progress", async () => {
  await withReaderPage(async (page) => {
    const paper = `${baseUrl}/p/${arxivId}`;
    const readingUrl = `${baseUrl}/api/telemetry/reading/${arxivId}`;
    await page.goto(paper);
    await expect(page.getByRole("status").getByText("Available offline")).toBeVisible();

    /** @type {number[]} */
    const sentSlides = [];
    page.on("request", (request) => {
      if (request.url() === readingUrl) sentSlides.push(request.postDataJSON().slide);
    });
    const context = page.context();
    await context.setOffline(true);
    await page.goto(`${paper}/7`);
    await expect(page.getByText("Slide 7 of 8", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Next slide" }).press("Enter");
    await expect(page.getByText("Slide 8 of 8", { exact: true })).toBeVisible();

    await context.setOffline(false);
    await page.waitForFunction(() => navigator.onLine);
    const recorded = page.waitForResponse((response) => response.url() === readingUrl);
    await page.getByRole("button", { name: "Previous slide" }).press("Enter");
    await expect(page.getByText("Slide 7 of 8", { exact: true })).toBeVisible();
    assert.equal((await recorded).status(), 204);
    assert.deepEqual(sentSlides, [7]);
    const history = await page.request.get(`${baseUrl}/api/library/recently-read`);
    assert.deepEqual((await history.json()).items, [{ arxivId, title, furthestSlide: 7, finished: false }]);
  });
});

test("the Library links to the guest's recently read papers and automated browsing sends no events", async () => {
  await withBrowserPage(async (page) => {
    let sentEvents = 0;
    page.on("request", (request) => {
      if (request.url().includes("/api/telemetry/reading/")) sentEvents++;
    });
    await page.goto(`${baseUrl}/p/${arxivId}`);
    await page.getByRole("button", { name: "Next slide" }).press("Enter");
    await expect(page.getByText("Slide 2 of 8", { exact: true })).toBeVisible();
    await page.getByRole("link", { name: "Library" }).click();
    await page.getByRole("tab", { name: "Recently read" }).click();
    const recent = page.getByRole("tabpanel", { name: "Recently read" });
    await expect(recent.getByText("You haven't read any papers yet.")).toBeVisible();
    assert.equal(sentEvents, 0);

    const [cookie] = await page.context().cookies();
    assert.equal((await recordReading({ cookie: `${cookie.name}=${cookie.value}` }, 2)).status, 204);
    await page.reload();
    const paper = recent.getByRole("link", { name: title });
    await paper.click();
    await expect(page).toHaveURL(`${baseUrl}/p/${arxivId}`);
    await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();
  }, { userAgent: visitorUserAgent });
});

test("Hide read keeps cover views, excludes read papers on every page and stays private", async () => {
  const readPaper = "2612.00002";
  const seenPaper = "2612.00003";
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/?tab=fresh`);
    const [cookie] = await page.context().cookies();
    const guest = { cookie: `${cookie.name}=${cookie.value}` };
    assert.equal((await recordReading(guest, 3, readPaper)).status, 204);
    assert.equal((await recordReading(guest, 1, seenPaper)).status, 204);
    const open = page.getByRole("button", { name: "Sort and filter" });
    await open.click();
    const hideRead = page.getByRole("checkbox", { name: "Hide papers I've read" });
    await hideRead.check();
    await page.getByRole("button", { name: "Done" }).click();
    await expect(page).toHaveURL((url) => url.searchParams.get("hideRead") === "true");
    await open.click();
    await expect(hideRead).toBeChecked();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("article", { name: `Paper ${seenPaper}` })).toBeVisible();
    await expect(page.getByRole("article", { name: `Paper ${readPaper}` })).toHaveCount(0);
    await page.getByRole("status").getByText("Scroll for more papers.", { exact: true }).scrollIntoViewIfNeeded();
    await expect(page.getByRole("article", { name: "Paper 2612.00008" })).toBeVisible();
    await expect(page.getByRole("article", { name: `Paper ${readPaper}` })).toHaveCount(0);

    const api = `${baseUrl}/api/feed/personal?tab=fresh&hideRead=true`;
    const response = await fetch(api, { headers: guest });
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    const { items, nextCursor } = await response.json();
    assert.equal(items[0].arxivId, seenPaper);
    assert.ok(nextCursor);
    const otherGuest = await guestHeaders();
    const otherPage = await fetch(api, { headers: otherGuest });
    assert.equal((await otherPage.json()).items[0].arxivId, readPaper);
    assert.equal((await fetch(`${api}&cursor=${nextCursor}`, { headers: otherGuest })).status, 400);

    await page.getByRole("tab", { name: "Trending" }).click();
    await expect(page).toHaveURL((url) => url.searchParams.get("hideRead") === "true"
      && url.searchParams.get("tab") === "trending");
    await open.click();
    await expect(hideRead).toBeChecked();
    await page.keyboard.press("Escape");
  }, { viewport: { width: 375, height: 667 } });
});

/** @param {Response} response */
async function feedPaperIds(response) {
  assert.equal(response.status, 200);
  const { items } = /** @type {{ items: { arxivId: string }[] }} */ (await response.json());
  return items.map(({ arxivId }) => arxivId);
}

test("Trending counts recent readers and likes and ignores activity older than seven days", async () => {
  const liked = "2612.00004";
  const read = "2612.00005";
  const oldActivity = "2612.00008";
  const reader = await guestHeaders();
  assert.equal((await fetch(`${baseUrl}/api/reactions/likes/${liked}`, {
    method: "PUT", headers: visitorWriteHeaders((await guestHeaders()).cookie),
  })).status, 200);
  assert.equal((await recordReading(reader, 4, read)).status, 204);
  assert.equal((await recordReading(reader, 8, read)).status, 204);

  const first = await feedPaperIds(await fetch(`${baseUrl}/api/feed?tab=trending`));
  assert.deepEqual(first.filter((id) => [liked, read, oldActivity].includes(id)), [liked, read]);

  assert.equal((await recordReading(await guestHeaders(), 2, read)).status, 204);
  const updated = await feedPaperIds(await fetch(`${baseUrl}/api/feed?tab=fresh&sort=trending`));
  assert.deepEqual(updated.filter((id) => [liked, read, oldActivity].includes(id)), [read, liked]);
});

test("For you promotes a topic the guest has read while other guests keep the default order", async () => {
  const newest = "2612.00002";
  const related = "2612.00003";
  await withBrowserPage(async (page) => {
    await page.goto(baseUrl);
    const firstCard = page.getByRole("article").first();
    await expect(firstCard).toHaveAccessibleName(`Paper ${newest}`);
    const [cookie] = await page.context().cookies();
    const guest = { cookie: `${cookie.name}=${cookie.value}` };
    assert.equal((await recordReading(guest, 3)).status, 204);
    await page.reload();
    await expect(firstCard).toHaveAccessibleName(`Paper ${related}`);

    const personal = `${baseUrl}/api/feed/personal?tab=for-you`;
    assert.equal((await feedPaperIds(await fetch(personal, { headers: guest })))[0], related);
    assert.equal((await feedPaperIds(await fetch(personal, { headers: await guestHeaders() })))[0], newest);
    const feed = `${baseUrl}/api/feed`;
    assert.equal((await feedPaperIds(await fetch(feed)))[0], newest);
    assert.equal((await feedPaperIds(await fetch(feed, { headers: guest })))[0], related);

    await page.getByRole("button", { name: "Sort and filter" }).click();
    await page.getByRole("radio", { name: "Newest first" }).check();
    await page.getByRole("button", { name: "Done" }).click();
    await expect(firstCard).toHaveAccessibleName(`Paper ${newest}`);
  });
});

test("For you keeps later papers reachable when the guest reads a new topic before scrolling", async () => {
  const guest = await guestHeaders();
  const url = `${baseUrl}/api/feed/personal?tab=for-you`;
  const first = await fetch(url, { headers: guest });
  assert.equal(first.status, 200);
  const { nextCursor } = await first.json();
  assert.ok(nextCursor);

  assert.equal((await recordReading(guest, 2, "2612.00002")).status, 204);
  const next = await fetch(`${url}&cursor=${nextCursor}`, { headers: guest });
  assert.deepEqual(await feedPaperIds(next), ["2612.00008", "2612.00007"]);
});
