import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { test } from "node:test";
import {
  baseUrl, expect, expectBrowserState, useLocalApp, visitorUserAgent, visitorWriteHeaders, withBrowserPage,
} from "./local-app.js";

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
        '$.arxivId', paper.arxiv_id, '$.paperVersion', 1,
        '$.slides[0].originalTitle', paper.title, '$.slides[0].headline', 'Finding ' || id,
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
  assert.match(await response.text(), /Selective Caching for Repeated Requests/);

  await withBrowserPage(async (page) => {
    await page.goto(address);
    const main = page.getByRole("main");
    await expect(main.getByRole("region", { name: sampleTitle })).toBeVisible();
    await expect(main.getByRole("region")).toHaveCount(1);
    await expect(main.getByRole("group", { name: /^\d+ of \d+$/ })).toHaveCount(1);
    await expect(page.getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: "Flow", exact: true })).toHaveAttribute("aria-current", "page");

    for (const viewport of [{ width: 1440, height: 900 }, { width: 375, height: 667 }]) {
      await page.setViewportSize(viewport);
      await expectBrowserState(async () => {
        const screen = await main.boundingBox();
        const slide = await main.getByRole("group", { name: "1 of 8" }).boundingBox();
        assert.ok(screen && slide);
        assert.deepEqual(screen, viewport.width === 1440
          ? { x: 248, y: 0, width: 1192, height: 900 }
          : { x: 0, y: 0, width: 375, height: 603 });
        assert.ok(slide.x >= screen.x && slide.x + slide.width <= screen.x + screen.width);
        assert.ok(slide.y >= screen.y && slide.y + slide.height <= screen.y + screen.height);
      });
    }
  });
});

test("the Back to the feed link works from a direct Flow entry with no previous page", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/flow?id=${samplePaper}`);
    await page.getByRole("link", { name: "Back to the feed" }).click();
    await expect(page.getByRole("heading", { name: "Feed", exact: true })).toBeVisible();
    await expect(page).toHaveURL(`${baseUrl}/`);
  }, { javaScriptEnabled: false });
});

test("a card opens Flow at its selected slide and left and right stay within that deck", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/?sort=shortest`);
    const card = page.getByRole("article", { name: "Paper 2" });
    await card.getByRole("button", { name: "Next slide" }).click();
    await card.getByLabel("More options", { exact: true }).click();
    await card.getByRole("link", { name: "Open in Flow" }).click();

    const deck = page.getByRole("region", { name: "Paper 2" });
    await expect(deck.getByRole("group", { name: "2 of 8" })).toBeVisible();
    await expect(deck.getByRole("progressbar")).toHaveAttribute("value", "2");
    await expect(page.getByRole("region")).toHaveCount(1);

    await page.reload();
    await expect(deck.getByRole("group", { name: "2 of 8" })).toBeVisible();
    const nextSlide = deck.getByRole("button", { name: "Next slide" });
    await expect(nextSlide).toBeVisible();
    await nextSlide.press("ArrowLeft");
    await expect(deck.getByRole("group", { name: "1 of 8" })).toBeVisible();
    await page.keyboard.press("ArrowRight");
    await expect(deck.getByRole("group", { name: "2 of 8" })).toBeVisible();
  });
});

test("ArrowDown and the next paper link continue in the filtered feed order across pages", async () => {
  const feed = `${baseUrl}/?tab=topics&sort=shortest&window=7d&codeOnly=true`;
  await withBrowserPage(async (page) => {
    await page.goto(feed);
    for (const topic of ["AI", "Learning", "Vision"]) {
      await page.getByRole("button", { name: `Follow ${topic}`, exact: true }).click();
      await expect(page.getByRole("button", { name: `Unfollow ${topic}`, exact: true })).toBeVisible();
    }
    const card = page.getByRole("article", { name: "Paper 10" });
    await card.getByLabel("More options", { exact: true }).click();
    await card.getByRole("link", { name: "Open in Flow" }).click();
    const first = page.getByRole("region", { name: "Paper 10" });
    await expect(first.getByRole("group", { name: "1 of 8" })).toBeVisible();
    const nextPaper = page.getByRole("link", { name: "Next paper" });
    await expect(nextPaper).toHaveAttribute("href", /id=2612\.00003/);
    const nextSlide = first.getByRole("button", { name: "Next slide" });
    await expect(nextSlide).toBeVisible();
    await nextSlide.press("ArrowRight");
    await expect(first.getByRole("group", { name: "2 of 8" })).toBeVisible();

    await page.keyboard.press("ArrowDown");
    await expect(page.getByRole("region", { name: "Paper 3" }).getByRole("group", { name: "1 of 8" })).toBeVisible();
    await nextPaper.click();
    await expect(page.getByRole("region", { name: "Paper 8" }).getByRole("group", { name: "1 of 8" })).toBeVisible();
    await expect(nextPaper).toHaveCount(0);

    await page.getByRole("link", { name: "Back to the feed" }).click();
    await expect(page).toHaveURL(feed);
    await expect(page.getByRole("tab", { selected: true })).toHaveText("Topics");
    await page.getByRole("button", { name: "Sort and filter" }).click();
    await expect(page.getByRole("checkbox", { name: "Only papers with code" })).toBeChecked();
    await page.keyboard.press("Escape");
  }, { userAgent: visitorUserAgent });
});

test("a horizontal swipe moves a slide and an upward swipe opens the next paper on a phone", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/flow?id=2612.00010&sort=shortest&window=7d&codeOnly=true`);
    const touch = await page.context().newCDPSession(page);
    const deck = page.getByRole("region", { name: "Paper 10" });
    await expect(deck.getByRole("button", { name: "Next slide" })).toBeVisible();
    const slide = deck.getByRole("group", { name: "1 of 8" });
    await expect(slide).toBeVisible();
    const frame = await slide.boundingBox();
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
    await expect(deck.getByRole("group", { name: "2 of 8" })).toBeVisible();

    await swipe({ x, y: y + 70 }, { x, y: y - 70 });
    await expect(page.getByRole("region", { name: "Paper 3" }).getByRole("group", { name: "1 of 8" })).toBeVisible();
  }, { hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
});

test("Flow keeps the same stage and sheet colors across papers and topics", async () => {
  await withBrowserPage(async (page) => {
    for (const id of ["2612.00002", "2612.00003", "2612.00006"]) {
      await page.goto(`${baseUrl}/flow?id=${id}`);
      const cover = page.getByRole("group", { name: "1 of 8" });
      await expect(cover).toBeVisible();
      await expect(page.getByRole("main")).toHaveCSS("background-color", "rgb(21, 23, 27)");
      await expect(cover).toHaveCSS("background-color", "rgb(255, 255, 255)");
    }
  }, { javaScriptEnabled: false, colorScheme: "light" });
});

test("reduced-motion readers can change slides and papers from Flow's keyboard controls", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/flow?id=2612.00010&sort=shortest&window=7d&codeOnly=true`);
    const main = page.getByRole("main");
    const back = main.getByRole("link", { name: "Back to the feed" });
    await expect(main.getByRole("button", { name: "Next slide" })).toBeVisible();
    await back.press("ArrowRight");
    const second = main.getByRole("group", { name: "2 of 8" });
    await expect(second).toBeVisible();
    await expect(second).toHaveCSS("animation-name", "none");

    await page.keyboard.press("ArrowDown");
    await expect(main.getByRole("region", { name: "Paper 3" })).toBeVisible();
    await expect.poll(() => main.evaluate((stage) => stage.getAnimations({ subtree: true }).length)).toBe(0);
  }, { reducedMotion: "reduce" });
});

/** @param {import("playwright").Page} page @param {string} arxivId */
async function recordReading(page, arxivId) {
  const [cookie] = await page.context().cookies();
  const response = await fetch(`${baseUrl}/api/telemetry/reading/${arxivId}`, {
    method: "POST",
    headers: { ...visitorWriteHeaders(`${cookie.name}=${cookie.value}`), "Content-Type": "application/json" },
    body: JSON.stringify({ paperVersion: 1, slide: 2 }),
  });
  assert.equal(response.status, 204);
}

test("Flow hides read papers and keeps moving after the guest reads and reloads the current deck", async () => {
  await withBrowserPage(async (page) => {
    await page.addInitScript(() => Object.defineProperty(navigator, "webdriver", { value: false }));
    await page.goto(`${baseUrl}/?sort=shortest&hideRead=true`);
    await recordReading(page, "2612.00002");
    await page.reload();
    await expect(page.getByRole("article", { name: "Paper 2", exact: true })).toHaveCount(0);
    const card = page.getByRole("article", { name: "Paper 7", exact: true });
    await card.getByLabel("More options", { exact: true }).click();
    await card.getByRole("link", { name: "Open in Flow" }).click();
    const deck = page.getByRole("region", { name: "Paper 7", exact: true });
    await expect(deck.getByRole("group", { name: "1 of 8" })).toBeVisible();
    const next = page.getByRole("link", { name: "Next paper" });
    await expect(next).toHaveAttribute("href", /id=2612\.00009/);

    const reading = page.waitForResponse((result) => result.url() === `${baseUrl}/api/telemetry/reading/2612.00007`
      && result.request().postDataJSON()?.slide === 2);
    await deck.getByRole("button", { name: "Next slide" }).click();
    await expect(deck.getByRole("group", { name: "2 of 8" })).toBeVisible();
    assert.equal((await reading).status(), 204);
    const history = await page.request.get(`${baseUrl}/api/library/recently-read`);
    assert.deepEqual((await history.json()).items[0], {
      arxivId: "2612.00007", title: "Paper 7", furthestSlide: 2, finished: false,
    });

    await page.reload();
    await expect(deck).toBeVisible();
    await next.click();
    await expect(page.getByRole("region", { name: "Paper 9", exact: true })).toBeVisible();
    await page.getByRole("link", { name: "Back to the feed" }).click();
    await page.getByRole("button", { name: "Sort and filter" }).click();
    await expect(page.getByRole("checkbox", { name: "Hide papers I've read" })).toBeChecked();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("article", { name: "Paper 7", exact: true })).toHaveCount(0);
  }, { userAgent: visitorUserAgent });
});

test("Flow keeps the For you topic scores of the feed the guest opened it from", async () => {
  await withBrowserPage(async (page) => {
    // Three decks are dated today. Browsing all papers shows the scored feed on a session day too.
    await page.goto(`${baseUrl}/?window=all`);
    await recordReading(page, "2612.00006");
    await page.reload();
    await expect(page.getByRole("article").nth(3)).toHaveAccessibleName("Paper 2");

    const openFlow = async (/** @type {string} */ name) => {
      const card = page.getByRole("article", { name, exact: true });
      await card.getByLabel("More options", { exact: true }).click();
      await card.getByRole("link", { name: "Open in Flow" }).click();
    };
    await openFlow("Paper 4");
    const next = page.getByRole("link", { name: "Next paper" });
    await expect(next).toHaveAttribute("href", /id=2612\.00002/);
    await page.getByRole("link", { name: "Back to the feed" }).click();

    await openFlow("Paper 8");
    await expect(next).toHaveAttribute("href", /id=2612\.00003/);
    await recordReading(page, "2612.00003");
    await page.reload();
    await expect(next).toHaveAttribute("href", /id=2612\.00003/);
    await next.click();
    await expect(page.getByRole("region", { name: "Paper 3", exact: true })).toBeVisible();
    await expect(next).toHaveAttribute("href", /id=2612\.00006/);
  });
});

test("a like from Flow carries over to the paper's slide link and the Trending order", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/flow?id=2612.00007&slide=4`);
    const deck = page.getByRole("region", { name: "Paper 7", exact: true });
    const like = deck.getByRole("button", { name: "Like" });
    await expect(deck.getByRole("group", { name: "4 of 8" })).toBeVisible();
    await expect(like).toBeEnabled();
    const saved = page.waitForResponse((response) => response.url() === `${baseUrl}/api/reactions/likes/2612.00007`
      && response.request().method() === "PUT");
    await like.click();
    assert.equal((await saved).status(), 200);
    await expect(like).toHaveAttribute("aria-pressed", "true");
    await expect(deck.getByText("1 like", { exact: true })).toBeVisible();

    await page.goto(`${baseUrl}/p/2612.00007/4`);
    await expect(deck.getByRole("group", { name: "4 of 8" })).toBeVisible();
    await expect(like).toHaveAttribute("aria-pressed", "true");

    await page.goto(`${baseUrl}/?tab=trending&window=today&codeOnly=true`);
    const first = page.getByRole("article").first();
    await expect(first).toHaveAccessibleName("Paper 7");
    await first.getByLabel("More options", { exact: true }).click();
    await first.getByRole("link", { name: "Open in Flow" }).click();
    await expect(deck.getByRole("group", { name: "1 of 8" })).toBeVisible();
    await page.getByRole("link", { name: "Next paper" }).click();
    await expect(page.getByRole("region", { name: "Paper 10", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Next paper" })).toHaveCount(0);
  }, { userAgent: visitorUserAgent });
});
