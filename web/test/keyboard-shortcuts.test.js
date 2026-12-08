import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { test } from "node:test";
import { baseUrl, expect, observeBeforeResponse, useLocalApp, visitorUserAgent, withBrowserPage } from "./local-app.js";

const sampleTitle = "Selective Caching for Repeated Requests";

useLocalApp({ seed: seedPapers });

// Every date is in the past. A deck dated today would start a daily session and replace the feed.
// The sample deck moves with the others, so it stays the oldest, level with Paper 8.
/** @param {string} directory */
function seedPapers(directory) {
  const ids = "WITH RECURSIVE papers_to_add(number) AS (VALUES (2) UNION ALL SELECT number + 1 FROM papers_to_add WHERE number < 8)";
  execFileSync(process.execPath, [
    "node_modules/wrangler/bin/wrangler.js", "d1", "execute", "DB", "--config", "web/wrangler.jsonc",
    "--local", "--persist-to", directory, "--command", `
      ${ids}
      INSERT INTO papers (arxiv_id, title)
      SELECT printf('2612.%05d', number), 'Paper ' || number FROM papers_to_add;

      ${ids}
      INSERT INTO decks (arxiv_id, paper_version, content, state, evidence, cost_usd_micros)
      SELECT printf('2612.%05d', number), 1, json_set(
        CASE WHEN number = 5 THEN json_remove(sample.content, '$.slides[#-1].links.code') ELSE sample.content END,
        '$.arxivId', printf('2612.%05d', number), '$.paperVersion', 1,
        '$.slides[0].originalTitle', 'Paper ' || number, '$.slides[0].headline', 'Finding ' || number,
        '$.slides[0].date', CASE WHEN number = 8 THEN '2026-11-01' ELSE date('2026-11-01', '+' || number || ' days') END,
        '$.slides[#-1].links.pdf', 'https://arxiv.org/pdf/' || printf('2612.%05dv1', number)
      ), 'published', '[]', 0
      FROM papers_to_add CROSS JOIN decks AS sample WHERE sample.arxiv_id = '2612.00001';

      UPDATE decks SET content = json_set(content, '$.slides[0].date', '2026-11-01') WHERE arxiv_id = '2612.00001';
    `,
  ], {
    env: { ...process.env, WRANGLER_SEND_METRICS: "false", WRANGLER_LOG_PATH: join(directory, "fixtures.log") },
  });
}

test("a reader opens the shortcut list from the keyboard and returns to the same control", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(baseUrl);
    const card = page.getByRole("article", { name: "Paper 7", exact: true });
    const nextSlide = card.getByRole("button", { name: "Next slide" });
    await expect(nextSlide).toBeVisible();
    await nextSlide.press("?");
    const shortcuts = page.getByRole("dialog", { name: "Keyboard shortcuts" });
    await expect(shortcuts).toBeVisible();
    await expect(shortcuts.getByText("Next or previous slide", { exact: true })).toBeVisible();
    await expect(shortcuts.getByRole("button", { name: "Close" })).toBeFocused();

    await page.keyboard.press("ArrowRight");
    await expect(card.getByText("Slide 1 of 8", { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(shortcuts).toBeHidden();
    await expect(nextSlide).toBeFocused();
  });
});

test("Flow shortcuts go back and forward in the filtered paper order from a direct entry", async () => {
  const address = `${baseUrl}/flow?tab=fresh&sort=newest&codeOnly=true&id=2612.00006`;
  const response = await fetch(address);
  assert.equal(response.status, 200);
  assert.match(await response.text(), /id=2612\.00007" data-previous-paper aria-label="Previous paper"/);

  await withBrowserPage(async (page) => {
    const deck = (/** @type {string} */ name) => page.getByRole("region", { name, exact: true });
    const ready = (/** @type {string} */ name) => expect(deck(name).getByRole("button", { name: "Next slide" })).toBeVisible();
    await page.goto(address);
    await ready("Paper 6");
    await page.keyboard.press("ArrowUp");
    await ready("Paper 7");
    await expect(page.getByRole("link", { name: "Previous paper" })).toHaveCount(0);

    await page.keyboard.press("j");
    await ready("Paper 6");
    await page.keyboard.press("ArrowDown");
    await ready("Paper 4");
    await page.keyboard.press("k");
    await ready("Paper 6");
  });
});

test("Settings opens the same shortcut list and typing a question mark keeps it closed", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/settings`);
    const field = page.getByRole("textbox", { name: "Display name" });
    const shortcuts = page.getByRole("dialog", { name: "Keyboard shortcuts" });
    await field.fill("Reader");
    await field.press("End");
    await page.keyboard.press("Shift+Slash");
    await expect(shortcuts).toBeHidden();
    await expect(field).toHaveValue("Reader?");

    const open = page.getByRole("button", { name: "Keyboard shortcuts" });
    await open.click();
    await expect(shortcuts).toBeVisible();
    await expect(shortcuts.getByText("Next or previous slide", { exact: true })).toBeVisible();
    await shortcuts.getByRole("button", { name: "Close" }).press("Enter");
    await expect(shortcuts).toBeHidden();
    await expect(open).toBeFocused();
  }, { viewport: { width: 390, height: 844 } });
});

test("typing in a comment leaves the shortcut dialogs closed", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/p/2612.00007#comments`);
    const comment = page.getByRole("textbox", { name: "Comment", exact: true });
    const shortcuts = page.getByRole("dialog", { name: "Keyboard shortcuts" });
    await expect(comment).toBeEditable();
    await comment.pressSequentially("How does this scale");
    await comment.press("Shift+Slash");
    await expect(comment).toHaveValue("How does this scale?");
    await expect(comment).toBeFocused();
    await expect(shortcuts).toBeHidden();
    await expect(page.getByRole("dialog", { name: "Sign in to save" })).toBeHidden();
    await expect(page.getByText("Slide 1 of 8", { exact: true })).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(comment).toBeHidden();
    await page.getByRole("button", { name: "Next slide" }).press("?");
    await expect(shortcuts).toBeVisible();
  });
});

test("Feed paper and slide shortcuts follow the focused card across paging", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/?tab=fresh`);
    const card = (/** @type {string} */ name) => page.getByRole("article", { name, exact: true });
    const slide = (/** @type {string} */ name, /** @type {number} */ number) =>
      card(name).getByRole("group", { name: `${number} of 8` });
    await expect(card("Paper 7").getByRole("button", { name: "Next slide" })).toBeVisible();
    await expect(card(sampleTitle)).toHaveCount(0);
    await page.keyboard.press("ArrowDown");
    await expect(slide("Paper 6", 1)).toBeFocused();
    await expect(slide("Paper 6", 1)).toBeInViewport();
    await page.keyboard.press("l");
    await expect(slide("Paper 6", 2)).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(slide("Paper 6", 1)).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(slide("Paper 6", 2)).toBeFocused();

    for (const name of ["Paper 5", "Paper 4", "Paper 3", "Paper 2", "Paper 8", sampleTitle]) {
      await page.keyboard.press("j");
      await expect(slide(name, 1)).toBeFocused();
    }
    await expect(slide(sampleTitle, 1)).toBeInViewport();
    await page.keyboard.press("j");
    await expect(slide(sampleTitle, 1)).toBeFocused();

    for (const name of ["Paper 8", "Paper 2", "Paper 3", "Paper 4", "Paper 5"]) {
      await page.keyboard.press("k");
      await expect(slide(name, 1)).toBeFocused();
    }
    await page.keyboard.press("ArrowUp");
    await expect(slide("Paper 6", 2)).toBeFocused();
    await page.keyboard.press("h");
    await expect(slide("Paper 6", 1)).toBeFocused();
    await expect(slide("Paper 7", 1)).toBeVisible();

    await slide(sampleTitle, 1).scrollIntoViewIfNeeded();
    await expect(slide(sampleTitle, 1)).toBeInViewport();
    await expect(slide("Paper 6", 1)).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(slide(sampleTitle, 2)).toBeInViewport();
    await expect(slide("Paper 6", 1)).toBeVisible();
  }, { viewport: { width: 1024, height: 650 } });
});

test("Feed shortcuts reach newly loaded cards after a keyboard hide and work after Undo", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/?tab=fresh`);
    const card = (/** @type {string} */ name) => page.getByRole("article", { name, exact: true });
    const slide = (/** @type {string} */ name, /** @type {number} */ number) =>
      card(name).getByRole("group", { name: `${number} of 8` });
    const hidden = card("Paper 6");
    await hidden.getByRole("button", { name: "More options" }).press("Space");
    await page.getByRole("dialog").getByRole("button", { name: "Not interested" }).press("Space");
    const undo = page.getByRole("button", { name: "Undo" });
    await expect(undo).toBeVisible();
    await expect(hidden).toHaveCount(0);
    await page.waitForLoadState();

    await observeBeforeResponse(page, /\/api\/feed\/personal\?.*cursor=/, async () => {
      const lastCover = slide("Paper 8", 1);
      await lastCover.scrollIntoViewIfNeeded();
      await expect(lastCover).toBeInViewport();
      await lastCover.press("j");
      await expect(page.getByText("Loading more papers…", { exact: true })).toBeVisible();
    });
    await expect(slide(sampleTitle, 1)).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(slide(sampleTitle, 2)).toBeFocused();
    await expect(hidden).toHaveCount(0);

    await undo.press("Space");
    await expect(undo).toBeHidden();
    await expect(hidden).toBeVisible();
    await page.waitForLoadState();
    const firstCover = slide("Paper 7", 1);
    await firstCover.scrollIntoViewIfNeeded();
    await expect(firstCover).toBeInViewport();
    await firstCover.press("j");
    await expect(slide("Paper 6", 1)).toBeFocused();
  }, { userAgent: visitorUserAgent, viewport: { width: 1024, height: 650 }, serviceWorkers: "block" });
});

test("the Like shortcut updates the selected Feed paper and can toggle it back in Flow", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/?tab=fresh`);
    const deck = page.getByRole("region", { name: "Paper 6", exact: true });
    const other = page.getByRole("region", { name: "Paper 7", exact: true });
    const like = deck.getByRole("button", { name: "Like", pressed: false });
    const liked = deck.getByRole("button", { name: "Like", pressed: true });
    await expect(like).toBeEnabled();
    await deck.getByRole("group", { name: "1 of 8" }).press("f");
    await expect(liked).toBeEnabled();
    await expect(deck.getByText("1 like", { exact: true })).toBeVisible();
    await expect(other.getByText("0 likes", { exact: true })).toBeVisible();
    const saved = await page.request.get(`${baseUrl}/api/library/liked`);
    assert.equal(saved.status(), 200);
    assert.deepEqual(await saved.json(), { items: [{ arxivId: "2612.00006", title: "Paper 6" }] });

    await deck.getByLabel("More options", { exact: true }).click();
    await deck.getByRole("link", { name: "Open in Flow" }).click();
    await expect(liked).toBeEnabled();
    await page.keyboard.press("f");
    await expect(like).toBeEnabled();
    await expect(deck.getByText("0 likes", { exact: true })).toBeVisible();
  }, { userAgent: visitorUserAgent });
});

test("the figure shortcut zooms the current slide and preserves Space on the slide controls", async () => {
  await withBrowserPage(async (page) => {
    for (const path of ["/?tab=fresh", "/flow?id=2612.00007"]) {
      await page.goto(`${baseUrl}${path}`);
      const deck = page.getByRole("region", { name: "Paper 7", exact: true });
      const next = deck.getByRole("button", { name: "Next slide" });
      await expect(next).toBeVisible();
      await deck.getByRole("group", { name: "1 of 8" }).press("l");
      await expect(deck.getByRole("group", { name: "2 of 8" })).toBeFocused();
      await page.keyboard.press("l");
      const figure = deck.getByRole("group", { name: "3 of 8" });
      await expect(figure).toBeFocused();

      const enlarged = deck.getByRole("dialog", { name: "Figure 1 enlarged" });
      const zoom = figure.getByRole("button", { name: "Zoom figure" });
      await page.keyboard.press("Space");
      await expect(enlarged.getByRole("img", { name: "Figure 1" })).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(enlarged).toBeHidden();
      await expect(zoom).toBeFocused();
      await figure.press("z");
      await expect(enlarged).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(enlarged).toBeHidden();
      await expect(zoom).toBeFocused();

      await next.press("Space");
      await expect(deck.getByRole("group", { name: "4 of 8" })).toBeVisible();
      await expect(enlarged).toBeHidden();
    }
  });
});

test("Space activates the Flow music control while the figure is visible", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/flow?tab=fresh&id=2612.00007&slide=3`);
    const figure = page.getByRole("group", { name: "3 of 8" });
    await expect(figure).toBeVisible();
    const play = page.getByRole("button", { name: "Play ambient music" });
    await expect(play).toBeEnabled();
    await play.press("Space");
    await expect(page.getByRole("button", { name: "Pause ambient music" })).toBeFocused();
    await expect(figure.getByRole("dialog", { name: "Figure 1 enlarged" })).toBeHidden();

    await page.keyboard.press("j");
    await expect(page.getByRole("region", { name: "Paper 6", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Resume ambient music" })).toBeEnabled();
  });
});

test("the PDF shortcut opens the current paper from its cover in Feed and Flow", async () => {
  await withBrowserPage(async (page) => {
    await page.route("https://arxiv.org/**", (route) => route.fulfill({
      contentType: "text/html",
      body: "<h1>arXiv PDF fixture</h1>",
    }));
    for (const path of ["/?tab=fresh", "/flow?id=2612.00006"]) {
      await page.goto(`${baseUrl}${path}`);
      const deck = page.getByRole("region", { name: "Paper 6", exact: true });
      await expect(deck.getByRole("button", { name: "Next slide" })).toBeVisible();
      await expect(deck.getByRole("button", { name: "Save paper", exact: true })).toBeEnabled();
      const cover = deck.getByRole("group", { name: "1 of 8" });
      await expect(cover).toBeVisible();
      await cover.press("o");
      await expect(page).toHaveURL("https://arxiv.org/pdf/2612.00006v1");
      await expect(page.getByRole("heading", { name: "arXiv PDF fixture" })).toBeVisible();
    }
  });
});

test("the Save shortcut opens the Google sign-in prompt for the current paper", async () => {
  await withBrowserPage(async (page) => {
    for (const path of ["/?tab=fresh", "/flow?id=2612.00006"]) {
      await page.goto(`${baseUrl}${path}`);
      const deck = page.getByRole("region", { name: "Paper 6", exact: true });
      await expect(deck.getByRole("button", { name: "Next slide" })).toBeVisible();
      const cover = deck.getByRole("group", { name: "1 of 8" });
      const save = page.getByRole("dialog", { name: "Sign in to save" });
      await cover.press("s");
      await expect(save).toBeVisible();
      await expect(save.getByText("Paper 6", { exact: true })).toBeVisible();
      await expect(save.getByText("Saving and downloading need an account, so your library follows you across devices. Reading, liking and commenting stay open to guests.", { exact: true })).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(save).toBeHidden();
      await expect(cover).toBeFocused();
    }
  });
});
