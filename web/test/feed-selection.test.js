import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { test } from "node:test";
import { URL, URLSearchParams } from "node:url";
import { baseUrl, expect, useLocalApp, visitorUserAgent, withBrowserPage } from "./local-app.js";

useLocalApp({ seed: seedPapers });

/** @param {string} directory */
function seedPapers(directory) {
  execFileSync(process.execPath, [
    "node_modules/wrangler/bin/wrangler.js", "d1", "execute", "DB", "--config", "web/wrangler.jsonc",
    "--local", "--persist-to", directory, "--command", `
      WITH RECURSIVE readers(id) AS (VALUES (1) UNION ALL SELECT id + 1 FROM readers WHERE id < 9)
      INSERT INTO guests (id, cookie_token, display_name)
      SELECT 'reader-' || id, 'session-' || id, 'Test reader ' || id FROM readers;

      WITH RECURSIVE ids(id) AS (VALUES (2) UNION ALL SELECT id + 1 FROM ids WHERE id < 8)
      INSERT INTO papers (arxiv_id, title) SELECT printf('2612.%05d', id), 'Paper ' || id FROM ids;

      WITH fixtures(id, age, seconds, has_code) AS (VALUES
        (2, 0, 45, 0), (3, 1, 90, 1), (4, 6, 180, 1), (5, 7, 75, 0),
        (6, 29, 55, 1), (7, 30, 200, 1), (8, 40, 120, 1)
      )
      INSERT INTO decks (arxiv_id, paper_version, content, state, evidence, cost_usd_micros)
      SELECT paper.arxiv_id, 1, json_set(
        CASE WHEN has_code THEN sample.content ELSE json_remove(sample.content, '$.slides[#-1].links.code') END,
        '$.arxivId', paper.arxiv_id, '$.paperVersion', 1, '$.readTimeSeconds', seconds,
        '$.slides[0].date', date('now', '-' || age || ' days'), '$.slides[0].originalTitle', paper.title
      ), 'published', '[]', 0
      FROM fixtures JOIN papers AS paper ON paper.arxiv_id = printf('2612.%05d', id)
      CROSS JOIN decks AS sample WHERE sample.arxiv_id = '2612.00001';

      UPDATE decks SET state = 'unpublished' WHERE arxiv_id = '2612.00001';

      WITH topics(id, topic) AS (
        VALUES (2, 'Systems'), (3, 'Learning'), (4, 'Systems'), (5, 'Learning'),
               (6, 'Learning'), (7, 'Systems'), (8, 'Learning')
      )
      INSERT INTO paper_metadata (arxiv_id, paper_version, primary_topic, abstract)
      SELECT printf('2612.%05d', id), 1, topic, 'Paper about ' || topic FROM topics;

      WITH reactions(arxiv_id, likes, age) AS (VALUES
        ('2612.00003', 1, 0), ('2612.00004', 4, 6), ('2612.00005', 9, 8), ('2612.00006', 2, 1)
      )
      INSERT INTO paper_likes (guest_id, arxiv_id, created_at)
      SELECT guest.id, reactions.arxiv_id, datetime('now', '-' || reactions.age || ' days')
      FROM reactions CROSS JOIN guests AS guest WHERE CAST(substr(guest.id, 8) AS INTEGER) <= likes;
    `,
  ], { env: { ...process.env, WRANGLER_SEND_METRICS: "false", WRANGLER_LOG_PATH: join(directory, "fixtures.log") } });
}

/** @param {URLSearchParams} [query] */
async function feedPage(query = new URLSearchParams()) {
  const response = await fetch(`${baseUrl}/api/feed?${query}`);
  assert.equal(response.status, 200);
  const { items, nextCursor } = /** @type {{ items: { arxivId: string }[], nextCursor: string | null }} */ (await response.json());
  return { papers: items.map(({ arxivId }) => arxivId), nextCursor };
}

test("the feed tabs can be selected by keyboard and expose the selected panel", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(baseUrl);
    const tablist = page.getByRole("tablist", { name: "Feed" });
    await expect.poll(() => tablist.getByRole("tab").allTextContents()).toEqual(["For you", "Trending", "Fresh", "Topics"]);
    const selected = tablist.getByRole("tab", { selected: true });
    await expect.poll(() => selected.textContent()).toBe("For you");
    await expect(selected).toHaveAttribute("tabindex", "0");
    await expect(selected).toHaveAttribute("aria-controls", /\S+/);
    const panelId = await selected.getAttribute("aria-controls");
    assert.ok(panelId);
    await expect(page.getByRole("tabpanel", { name: "For you" })).toHaveAttribute("id", panelId);

    await selected.press("End");
    const topics = tablist.getByRole("tab", { name: "Topics" });
    await expect(topics).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await selected.and(page.locator(":focus")).waitFor();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Space");
    await page.getByRole("tabpanel", { name: "Fresh" }).waitFor();
    await expect(page).toHaveURL((url) => url.searchParams.get("tab") === "fresh");
    await expect.poll(() => selected.textContent()).toBe("Fresh");
    await selected.and(page.locator(":focus")).waitFor();
    await expect(page.getByRole("tabpanel")).toHaveCount(1);
  }, { viewport: { width: 375, height: 667 } });
});

test("For you blends paper dates with all likes and Trending counts recent likes when paging", async () => {
  const recommended = await feedPage();
  assert.deepEqual(recommended.papers, [
    "2612.00005", "2612.00002", "2612.00003", "2612.00004", "2612.00006", "2612.00007",
  ]);
  assert.ok(recommended.nextCursor);
  assert.deepEqual(await feedPage(new URLSearchParams({ cursor: recommended.nextCursor })), {
    papers: ["2612.00008"], nextCursor: null,
  });

  const trending = await feedPage(new URLSearchParams({ tab: "trending" }));
  assert.deepEqual(trending.papers, [
    "2612.00004", "2612.00006", "2612.00003", "2612.00002", "2612.00005", "2612.00007",
  ]);
  assert.ok(trending.nextCursor);
  assert.deepEqual(await feedPage(new URLSearchParams({ tab: "trending", cursor: trending.nextCursor })), {
    papers: ["2612.00008"], nextCursor: null,
  });

  const wrongTab = new URLSearchParams({ tab: "trending", cursor: recommended.nextCursor });
  const refused = await fetch(`${baseUrl}/api/feed?${wrongTab}`);
  assert.equal(refused.status, 400);
});

/** @param {import("playwright").Page} page */
function visiblePapers(page) {
  return page.getByRole("article").evaluateAll((articles) => articles.map((article) => article.getAttribute("aria-label")));
}

test("the reader can override the tab order by paper date, recent likes or deck read time", async () => {
  await withBrowserPage(async (page) => {
    // Start from the Topics tab so its default does not mask the explicit sort options.
    await page.goto(`${baseUrl}/?tab=fresh`);
    for (const [label, order, firstPage] of /** @type {const} */ ([
      ["Newest", "newest", ["Paper 2", "Paper 3", "Paper 4", "Paper 5", "Paper 6", "Paper 7"]],
      ["Most trending", "trending", ["Paper 4", "Paper 6", "Paper 3", "Paper 2", "Paper 5", "Paper 7"]],
      ["Shortest", "shortest", ["Paper 2", "Paper 6", "Paper 5", "Paper 3", "Paper 8", "Paper 4"]],
      ["Longest", "longest", ["Paper 7", "Paper 4", "Paper 8", "Paper 3", "Paper 5", "Paper 6"]],
    ])) {
      await page.getByLabel("Sort and filter", { exact: true }).click();
      await page.getByRole("combobox", { name: "Sort by" }).selectOption({ label });
      await Promise.all([page.waitForURL((url) => url.searchParams.get("sort") === order),
        page.getByRole("button", { name: "Apply" }).click()]);
      await expect(page).toHaveURL((url) => url.searchParams.get("tab") === "fresh");
      await expect.poll(() => visiblePapers(page), label).toEqual(firstPage);
    }

    await page.keyboard.press("End");
    await page.getByRole("article", { name: "Paper 2" }).waitFor();
    await expect.poll(() => visiblePapers(page)).toEqual(["Paper 7", "Paper 4", "Paper 8", "Paper 3", "Paper 5", "Paper 6", "Paper 2"]);
  });
});

test("the time window includes the current UTC date and excludes papers outside the chosen days", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/?tab=fresh`);
    const window = page.getByRole("combobox", { name: "Time window" });
    const filter = page.getByLabel("Sort and filter", { exact: true });
    for (const [value, label, papers] of /** @type {const} */ ([
      ["today", "Today", ["Paper 2"]],
      ["7d", "7 days", ["Paper 2", "Paper 3", "Paper 4"]],
      ["30d", "30 days", ["Paper 2", "Paper 3", "Paper 4", "Paper 5", "Paper 6"]],
      ["all", "All time", ["Paper 2", "Paper 3", "Paper 4", "Paper 5", "Paper 6", "Paper 7"]],
    ])) {
      await filter.click();
      await window.selectOption({ label });
      await Promise.all([page.waitForURL((url) => url.searchParams.get("window") === value),
        page.getByRole("button", { name: "Apply" }).click()]);
      await filter.click();
      await expect(window).toHaveValue(value);
      await filter.click();
      await expect.poll(() => visiblePapers(page)).toEqual(papers);
    }
  });
});

test("code only shows published papers with a code link and explains an empty result", async () => {
  const selection = new URLSearchParams({ tab: "fresh", window: "7d", codeOnly: "true" });
  assert.deepEqual(await feedPage(selection), { papers: ["2612.00003", "2612.00004"], nextCursor: null });

  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/?tab=fresh&window=7d`);
    const filter = page.getByLabel("Sort and filter", { exact: true });
    const codeOnly = page.getByRole("checkbox", { name: "Papers with code only" });
    const apply = page.getByRole("button", { name: "Apply" });
    await filter.click();
    await codeOnly.check();
    await Promise.all([page.waitForURL((url) => url.searchParams.get("codeOnly") === "true"), apply.click()]);
    await expect.poll(() => visiblePapers(page)).toEqual(["Paper 3", "Paper 4"]);
    await expect(page.getByRole("article").getByRole("link", { name: "Code", exact: true })).toHaveCount(2);

    await filter.click();
    await page.getByRole("combobox", { name: "Time window" }).selectOption({ label: "Today" });
    await Promise.all([page.waitForURL((url) => url.searchParams.get("window") === "today"), apply.click()]);
    await page.getByText("No papers match these filters.", { exact: true }).waitFor();
    await expect.poll(() => visiblePapers(page)).toEqual([]);
  }, { viewport: { width: 375, height: 667 } });
});

test("the Topics tab groups papers from followed topics and Fresh leads with the newest paper", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(baseUrl);
    await page.getByRole("tab", { name: "Topics" }).click();
    await expect(page).toHaveURL((url) => url.searchParams.get("tab") === "topics");
    for (const topic of ["Learning", "Systems"]) {
      await page.getByRole("button", { name: `Follow ${topic}`, exact: true }).click();
      await expect(page.getByRole("button", { name: `Unfollow ${topic}`, exact: true })).toBeVisible();
    }
    await page.goto(`${baseUrl}/?tab=topics`);
    await expect(page.getByText("Papers grouped by topic.")).toBeVisible();
    await expect.poll(() => visiblePapers(page)).toEqual(["Paper 3", "Paper 5", "Paper 6", "Paper 8", "Paper 2", "Paper 4"]);
    await page.getByRole("status").getByText("Scroll for more papers.", { exact: true }).scrollIntoViewIfNeeded();
    await page.getByRole("article", { name: "Paper 7" }).waitFor();
    await expect.poll(() => visiblePapers(page)).toEqual(["Paper 3", "Paper 5", "Paper 6", "Paper 8", "Paper 2", "Paper 4", "Paper 7"]);

    await page.getByRole("tab", { name: "Fresh" }).click();
    await expect(page).toHaveURL((url) => url.searchParams.get("tab") === "fresh");
    await expect(page.getByRole("tabpanel", { name: "Fresh" })).toBeVisible();
    await expect.poll(() => visiblePapers(page)).toEqual(["Paper 2", "Paper 3", "Paper 4", "Paper 5", "Paper 6", "Paper 7"]);
  }, { userAgent: visitorUserAgent });
});

test("a shared feed address restores every choice on reload, in a fresh browser and on Back", async () => {
  let sharedUrl = "";
  await withBrowserPage(async (page) => {
    await page.goto(baseUrl);
    const sort = page.getByRole("combobox", { name: "Sort by" });
    const timeWindow = page.getByRole("combobox", { name: "Time window" });
    const codeOnly = page.getByRole("checkbox", { name: "Papers with code only" });
    const filter = page.getByLabel("Sort and filter", { exact: true });

    await filter.click();
    await sort.selectOption("longest");
    await timeWindow.selectOption("30d");
    await codeOnly.check();
    await page.getByRole("button", { name: "Apply" }).click();
    await expect(page).toHaveURL((url) => url.searchParams.get("sort") === "longest"
      && url.searchParams.get("window") === "30d" && url.searchParams.get("codeOnly") === "true");
    const filtered = page.url();

    await page.getByRole("tab", { name: "Trending" }).click();
    await expect.poll(() => Object.fromEntries(new URL(page.url()).searchParams)).toEqual({
      tab: "trending", sort: "longest", window: "30d", codeOnly: "true",
    });
    sharedUrl = page.url();
    await page.reload();
    const selected = page.getByRole("tab", { selected: true });
    await expect.poll(() => selected.textContent()).toBe("Trending");
    await filter.click();
    await expect(sort).toHaveValue("longest");
    await expect(timeWindow).toHaveValue("30d");
    await expect(codeOnly).toBeChecked();
    await expect.poll(() => visiblePapers(page)).toEqual(["Paper 4", "Paper 3", "Paper 6"]);

    await page.goBack();
    await expect(page).toHaveURL(filtered);
    await expect.poll(() => selected.textContent()).toBe("For you");
    await filter.click();
    await expect(sort).toHaveValue("longest");
    await expect(timeWindow).toHaveValue("30d");
    await expect(codeOnly).toBeChecked();

    await page.goBack();
    await expect(page).toHaveURL((url) => url.search === "");
    // Back can restore a document with its disclosure already open.
    if (!await sort.isVisible()) await filter.click();
    await expect(sort).toHaveValue("default");
    await expect(timeWindow).toHaveValue("all");
    await expect(codeOnly).not.toBeChecked();
    await expect.poll(() => visiblePapers(page)).toEqual(["Paper 5", "Paper 2", "Paper 3", "Paper 4", "Paper 6", "Paper 7"]);
  });

  await withBrowserPage(async (page) => {
    await page.goto(sharedUrl);
    await expect.poll(() => page.getByRole("tab", { selected: true }).textContent()).toBe("Trending");
    await page.getByLabel("Sort and filter", { exact: true }).click();
    await expect(page.getByRole("combobox", { name: "Sort by" })).toHaveValue("longest");
    await expect(page.getByRole("combobox", { name: "Time window" })).toHaveValue("30d");
    await expect(page.getByRole("checkbox", { name: "Papers with code only" })).toBeChecked();
    await expect.poll(() => visiblePapers(page)).toEqual(["Paper 4", "Paper 3", "Paper 6"]);
  }, { javaScriptEnabled: false });
});
