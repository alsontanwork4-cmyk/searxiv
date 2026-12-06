import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { test } from "node:test";
import { baseUrl, useLocalApp, withBrowserPage } from "./local-app.js";

const samplePaper = "2612.00001";
const sampleTitle = "Selective Caching for Repeated Requests";

useLocalApp({ seed: seedPapers });

/** @param {string} directory */
function seedPapers(directory) {
  execFileSync(process.execPath, [
    "node_modules/wrangler/bin/wrangler.js", "d1", "execute", "DB", "--config", "web/wrangler.jsonc",
    "--local", "--persist-to", directory, "--command", `
      WITH RECURSIVE ids(id) AS (VALUES (2) UNION ALL SELECT id + 1 FROM ids WHERE id < 11)
      INSERT INTO papers (arxiv_id, title)
      SELECT printf('2612.%05d', id), 'Paper ' || id FROM ids;

      WITH fixtures(id, age, seconds, has_code) AS (VALUES
        (2, 2, 60, 1), (3, 1, 100, 1), (4, 0, 95, 0), (5, 8, 105, 1), (6, 5, 80, 1),
        (7, 0, 50, 1), (8, 1, 120, 1), (9, 1, 70, 1), (10, 0, 90, 1), (11, 0, 110, 1)
      )
      INSERT INTO decks (arxiv_id, paper_version, content, state, evidence, cost_usd_micros)
      SELECT paper.arxiv_id, 1, json_set(
        CASE WHEN has_code THEN sample.content ELSE json_remove(sample.content, '$.slides[#-1].links.code') END,
        '$.arxivId', paper.arxiv_id, '$.slides[0].originalTitle', paper.title, '$.slides[0].headline', 'Finding ' || id,
        '$.slides[0].date', date('now', '-' || age || ' days'), '$.readTimeSeconds', seconds
      ), CASE WHEN id = 11 THEN 'unpublished' ELSE 'published' END, '[]', 0
      FROM fixtures JOIN papers AS paper ON paper.arxiv_id = printf('2612.%05d', id)
      CROSS JOIN decks AS sample WHERE sample.arxiv_id = '${samplePaper}';

      UPDATE decks SET content = json_set(content, '$.slides[0].date', date('now', '-35 days'))
      WHERE arxiv_id = '${samplePaper}';

      INSERT INTO paper_metadata (arxiv_id, paper_version, primary_topic, abstract)
      VALUES ('2612.00002', 1, 'Vision', 'Paper about vision'),
             ('2612.00003', 1, 'Learning', 'Paper about learning'),
             ('2612.00006', 1, 'Vision', 'Another paper about vision');
    `,
  ], {
    env: { ...process.env, WRANGLER_SEND_METRICS: "false", WRANGLER_LOG_PATH: join(directory, "fixtures.log") },
  });
}

test("a direct Flow address serves one deck in a full-screen reader on desktop and phone", async () => {
  const address = `${baseUrl}/flow?id=${samplePaper}`;
  const response = await fetch(address);
  assert.equal(response.status, 200);
  assert.match(await response.text(), /Cache less and still reuse work/);

  await withBrowserPage(async (page) => {
    await page.goto(address);
    const main = page.getByRole("main");
    await main.getByRole("region", { name: sampleTitle }).waitFor();
    assert.equal(await main.getByRole("region").count(), 1);
    assert.equal(await main.getByRole("group").count(), 1);
    assert.equal(await page.getByRole("navigation", { name: "Main" }).count(), 0);

    for (const viewport of [{ width: 1440, height: 900 }, { width: 375, height: 667 }]) {
      await page.setViewportSize(viewport);
      const screen = await main.boundingBox();
      const slide = await main.getByRole("group", { name: "1 of 8" }).boundingBox();
      assert.ok(screen && slide);
      assert.deepEqual(screen, { x: 0, y: 0, ...viewport });
      assert.ok(slide.x >= 0 && slide.x + slide.width <= viewport.width);
      assert.ok(slide.y >= 0 && slide.y + slide.height <= viewport.height);
    }
  });
});

test("the Back to the feed link works from a direct Flow entry with no previous page", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/flow?id=${samplePaper}`);
    await page.getByRole("link", { name: "Back to the feed" }).click();
    await page.getByRole("heading", { name: "Feed", exact: true }).waitFor();
    assert.equal(page.url(), `${baseUrl}/`);
  }, { javaScriptEnabled: false });
});

test("a card opens Flow at its selected slide and left and right stay within that deck", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/?sort=shortest`);
    const card = page.getByRole("article", { name: "Paper 2" });
    await card.getByRole("button", { name: "Next slide" }).click();
    await card.getByRole("link", { name: "Open in Flow" }).click();

    const deck = page.getByRole("region", { name: "Paper 2" });
    await deck.getByRole("group", { name: "2 of 8" }).waitFor();
    assert.equal(await deck.getByRole("progressbar").getAttribute("value"), "2");
    assert.equal(await page.getByRole("region").count(), 1);

    await page.reload();
    await deck.getByRole("group", { name: "2 of 8" }).waitFor();
    await deck.getByRole("button", { name: "Next slide" }).press("ArrowLeft");
    await deck.getByRole("group", { name: "1 of 8" }).waitFor();
    await page.keyboard.press("ArrowRight");
    await deck.getByRole("group", { name: "2 of 8" }).waitFor();
  });
});

test("ArrowDown and the next paper link continue in the filtered feed order across pages", async () => {
  const feed = `${baseUrl}/?tab=topics&sort=shortest&window=7d&codeOnly=true`;
  await withBrowserPage(async (page) => {
    await page.goto(feed);
    await page.getByRole("article", { name: "Paper 10" }).getByRole("link", { name: "Open in Flow" }).click();
    const first = page.getByRole("region", { name: "Paper 10" });
    await first.getByRole("group", { name: "1 of 8" }).waitFor();
    assert.match(await page.getByRole("link", { name: "Next paper" }).getAttribute("href") ?? "", /id=2612\.00003/);
    await page.waitForLoadState();
    await page.keyboard.press("ArrowRight");
    await first.getByRole("group", { name: "2 of 8" }).waitFor();

    await page.keyboard.press("ArrowDown");
    await page.getByRole("region", { name: "Paper 3" }).getByRole("group", { name: "1 of 8" }).waitFor();
    await page.getByRole("link", { name: "Next paper" }).click();
    await page.getByRole("region", { name: "Paper 8" }).getByRole("group", { name: "1 of 8" }).waitFor();
    assert.equal(await page.getByRole("link", { name: "Next paper" }).count(), 0);

    await page.getByRole("link", { name: "Back to the feed" }).click();
    assert.equal(page.url(), feed);
    assert.equal(await page.getByRole("tab", { selected: true }).textContent(), "Topics");
    assert.ok(await page.getByRole("checkbox", { name: "Papers with code only" }).isChecked());
  });
});

test("a horizontal swipe moves a slide and an upward swipe opens the next paper on a phone", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/flow?id=2612.00010&sort=shortest&window=7d&codeOnly=true`);
    const touch = await page.context().newCDPSession(page);
    const deck = page.getByRole("region", { name: "Paper 10" });
    const frame = await deck.getByRole("group", { name: "1 of 8" }).boundingBox();
    assert.ok(frame);
    const x = Math.round(frame.x + frame.width / 2);
    const y = Math.round(frame.y + frame.height / 2);

    /** @param {{ x: number, y: number }} from @param {{ x: number, y: number }} to */
    async function swipe(from, to) {
      await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [from] });
      await touch.send("Input.dispatchTouchEvent", { type: "touchMove",
        touchPoints: [{ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }] });
      await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [to] });
      await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    }

    await swipe({ x: x + 70, y }, { x: x - 70, y });
    await deck.getByRole("group", { name: "2 of 8" }).waitFor();

    await swipe({ x, y: y + 70 }, { x, y: y - 70 });
    await page.getByRole("region", { name: "Paper 3" }).getByRole("group", { name: "1 of 8" }).waitFor();
  }, { hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
});

test("Flow tints the screen and slide using the paper's topic palette", async () => {
  await withBrowserPage(async (page) => {
    /** @param {string} id */
    async function colors(id) {
      await page.goto(`${baseUrl}/flow?id=${id}`);
      const backdrop = await page.evaluate(() => {
        const corner = document.elementFromPoint(1, 1);
        return corner && getComputedStyle(corner).backgroundColor;
      });
      const slide = await page.getByRole("group", { name: "1 of 8" }).evaluate((el) => getComputedStyle(el).backgroundColor);
      return { backdrop, slide };
    }

    const vision = await colors("2612.00002");
    const learning = await colors("2612.00003");
    assert.notEqual(vision.backdrop, learning.backdrop);
    assert.notEqual(vision.slide, learning.slide);
    assert.deepEqual(await colors("2612.00006"), vision);
  }, { javaScriptEnabled: false, colorScheme: "light" });
});

test("reduced-motion readers can change slides and papers from Flow's keyboard controls", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/flow?id=2612.00010&sort=shortest&window=7d&codeOnly=true`);
    const main = page.getByRole("main");
    const back = main.getByRole("link", { name: "Back to the feed" });
    await back.press("ArrowRight");
    const second = main.getByRole("group", { name: "2 of 8" });
    await second.waitFor();
    assert.equal(await second.evaluate((slide) => getComputedStyle(slide).animationName), "none");

    await page.keyboard.press("ArrowDown");
    await main.getByRole("region", { name: "Paper 3" }).waitFor();
    assert.equal(await main.evaluate((stage) => stage.getAnimations({ subtree: true }).length), 0);
  }, { reducedMotion: "reduce" });
});
