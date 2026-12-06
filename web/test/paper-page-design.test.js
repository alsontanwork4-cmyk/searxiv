import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { test } from "node:test";
import { baseUrl, expect, expectBrowserState, useLocalApp, visitorUserAgent, withBrowserPage } from "./local-app.js";

const paperPath = "/p/2612.00001";
const title = "Selective Caching for Repeated Requests";
const summary = "Repeated requests make it possible to avoid work that a model has already done. Keeping only the most useful results makes this possible even with a small storage budget.";

useLocalApp({ seed(directory) {
  execFileSync(process.execPath, [
    "node_modules/wrangler/bin/wrangler.js", "d1", "execute", "DB", "--config", "web/wrangler.jsonc",
    "--local", "--persist-to", directory, "--command", `
      INSERT INTO papers (arxiv_id, title)
      VALUES ('2612.00002', 'First board of the day'), ('2612.00003', 'Last board of the day'),
        ('2612.00004', 'Board from a different day');
      INSERT INTO decks (arxiv_id, paper_version, content, state, evidence, cost_usd_micros)
      SELECT paper.arxiv_id, 2, json_set(deck.content, '$.arxivId', paper.arxiv_id,
        '$.slides[0].originalTitle', paper.title, '$.slides[0].date', '2026-12-02'), 'published', '[]', 0
      FROM papers AS paper CROSS JOIN published_decks AS deck
      WHERE paper.arxiv_id IN ('2612.00002', '2612.00003', '2612.00004') AND deck.arxiv_id = '2612.00001';
      DELETE FROM session_boards WHERE arxiv_id IN ('2612.00001', '2612.00002', '2612.00003', '2612.00004');
      INSERT INTO session_boards (arxiv_id, session_date, board_number)
      VALUES ('2612.00002', date('now'), 1), ('2612.00001', date('now'), 2), ('2612.00003', date('now'), 3),
        ('2612.00004', date('now', '-1 day'), 1);
      UPDATE decks SET content = json_set(content, '$.summary', '${summary}')
      WHERE arxiv_id = '2612.00001' AND paper_version = 2;
      INSERT INTO review_actions (arxiv_id, paper_version, reviewer_id, action_type, acted_at)
      VALUES ('2612.00001', 2, 'test-reviewer', 'approved', '2026-12-04T12:00:00Z');
    `,
  ], { env: { ...process.env, WRANGLER_LOG_PATH: join(directory, "paper-page-fixtures.log"), WRANGLER_SEND_METRICS: "false" } });
} });

test("a shared slide has a yellow marker that can be dismissed while reading", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(baseUrl + paperPath + "/3");
    const marker = page.getByRole("region", { name: "Shared slide" });
    const slide = page.getByRole("group", { name: "3 of 8", exact: true });
    await expect(marker).toContainText("You opened a link to slide 3 of this paper.");
    await expect(marker).toHaveCSS("background-color", "rgb(255, 210, 31)");
    await expect(marker).toHaveCSS("color", "rgb(20, 22, 26)");
    await expect(marker.getByRole("link", { name: "Go to the feed" })).toHaveAttribute("href", "/");
    await expect(slide).toBeVisible();

    const dismiss = marker.getByRole("button", { name: "Dismiss shared slide notice" });
    await dismiss.focus();
    await expect(dismiss).toHaveCSS("outline-width", "2px");
    await expect(dismiss).toHaveCSS("width", "44px");
    await dismiss.press("Enter");
    await expect(marker).toBeHidden();
    await expect(slide).toBeFocused();
    await expect(page).toHaveURL(baseUrl + paperPath + "/3");

    await page.goto(baseUrl + paperPath);
    await expect(page.getByRole("group", { name: "1 of 8", exact: true })).toBeVisible();
    await expect(marker).toBeHidden();
  }, { viewport: { width: 390, height: 844 }, colorScheme: "dark", reducedMotion: "reduce" });
});

test("the abstract and source links accompany the deck and the desktop panel has the primary PDF action", async () => {
  for (const [colorScheme, ground, panel, fill, ink, secondary] of /** @type {const} */ ([
    ["light", "rgb(238, 240, 243)", "rgb(255, 255, 255)", "rgb(225, 228, 234)", "rgb(20, 22, 26)", "rgb(58, 63, 72)"],
    ["dark", "rgb(21, 23, 27)", "rgb(31, 34, 39)", "rgb(43, 47, 54)", "rgb(242, 243, 245)", "rgb(201, 205, 212)"],
  ])) {
    await withBrowserPage(async (page) => {
      await page.goto(baseUrl + paperPath);
      const abstract = page.getByRole("region", { name: "Abstract", exact: true });
      const heading = abstract.getByRole("heading", { name: title, level: 1 });
      await expect(heading).toHaveCSS("font-family", /^Besley,/);
      await expect(heading).toHaveCSS("font-size", "21px");
      await expect(abstract).toHaveCSS("background-color", panel);
      await expect(abstract).toHaveCSS("border-radius", "8px");
      const text = abstract.getByText("We compare selective retention with a cache that retains every result.");
      await expect(text).toHaveCSS("font-size", "14px");
      await expect(text).toHaveCSS("color", secondary);
      const source = abstract.getByText("arXiv 2612.00001 · Efficient inference · 1 Dec 2026");
      await expect(source).toHaveCSS("font-family", /^"JetBrains Mono",/);
      await expect(abstract.getByRole("link", { name: "Full abstract on arXiv" }))
        .toHaveAttribute("href", "https://arxiv.org/abs/2612.00001v2");
      const pdf = abstract.getByRole("link", { name: "PDF", exact: true });
      await expect(pdf).toHaveAttribute("href", "https://arxiv.org/pdf/2612.00001v2");
      await expect(pdf).toHaveCSS("background-color", fill);
      await expect(pdf).toHaveCSS("min-height", "44px");
      await expect(abstract.getByRole("link", { name: "arXiv page" }))
        .toHaveAttribute("href", "https://arxiv.org/abs/2612.00001v2");
      await expect(abstract.getByRole("link", { name: "Code" }))
        .toHaveAttribute("href", "https://example.org/cache/code");

      const about = page.getByRole("complementary", { name: "About this paper" });
      const aboutHeading = about.getByRole("heading", { name: "About this paper" });
      await expect(aboutHeading).toHaveCSS("font-size", "26px");
      for (const value of ["The Example Research Group", "1 Dec 2026", "Efficient inference", "2612.00001"]) {
        await expect(about.getByText(value, { exact: true })).toBeVisible();
      }
      const primary = about.getByRole("link", { name: "Read the PDF" });
      await expect(primary).toHaveCSS("background-color", ink);
      await expect(primary).toHaveCSS("color", ground);
      await expect(primary).toHaveCSS("min-height", "44px");
      await expect(primary).toHaveAttribute("href", "https://arxiv.org/pdf/2612.00001v2");
      const cover = page.getByRole("group", { name: "1 of 8", exact: true });
      await expect(cover).toBeVisible();
      await expectBrowserState(async () => {
        const [deckBox, aboutBox, abstractBox] = await Promise.all(
          [cover, aboutHeading, abstract].map((element) => element.boundingBox()),
        );
        assert.ok(deckBox && aboutBox && abstractBox);
        assert.equal(deckBox.width, 520);
        assert.equal(deckBox.height, 650);
        assert.ok(deckBox.x + deckBox.width < aboutBox.x && aboutBox.y < deckBox.y + deckBox.height);
        assert.ok(abstractBox.y > deckBox.y + deckBox.height);
      });

      await abstract.getByRole("button", { name: "Copy BibTeX" }).click();
      await expect(abstract.getByRole("status")).toHaveText("BibTeX copied.");
      await expect.poll(() => page.evaluate(() => navigator.clipboard.readText()))
        .toContain("@misc{selective-cache, title={Selective Caching for Repeated Requests}, year={2026}}");

      await page.goto(baseUrl + paperPath + "/8");
      const outro = page.getByRole("group", { name: "8 of 8", exact: true });
      await expect(outro.getByRole("link", { name: "Read the PDF" })).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await expect(primary).toHaveCSS("background-color", ink);
    }, { colorScheme, permissions: ["clipboard-read", "clipboard-write"] });
  }
});

test("the paper links to the other boards in its own session, in board order", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(baseUrl + paperPath);
    const more = page.getByRole("region", { name: "More from today's session" });
    await expect(more.getByRole("heading", { name: "More from today's session" })).toBeVisible();
    await expect(more.getByRole("link")).toHaveCount(2);
    const first = more.getByRole("link", { name: /Board 01.*First board of the day/ });
    const last = more.getByRole("link", { name: /Board 03.*Last board of the day/ });
    await expect(more.getByRole("link").first()).toHaveAttribute("href", "/p/2612.00002");
    await expect(first.getByText("01", { exact: true })).toHaveCSS("font-size", "12px");
    await expect(last).toBeVisible();
    await expect(more.getByText("Board from a different day")).toHaveCount(0);

    await first.click();
    await expect(page).toHaveURL(baseUrl + "/p/2612.00002");
    await expect(page.getByRole("heading", { name: "First board of the day", level: 1 })).toBeVisible();
    await expect(more.getByRole("link", { name: /Board 02.*Selective Caching for Repeated Requests/ })).toBeVisible();
  }, { javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
});

test("opening a paper from the Feed keeps the post actions around a full-width phone slide", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(baseUrl);
    await page.getByRole("article", { name: title }).getByRole("link", { name: title, exact: true }).click();
    await expect(page).toHaveURL(baseUrl + paperPath);
    const paper = page.getByRole("article", { name: title });
    const cover = paper.getByRole("group", { name: "1 of 8", exact: true });
    await expect(cover).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Feed" }))
      .toHaveAttribute("aria-current", "page");
    await expect(paper.getByRole("img", { name: "Board 02, unread" })).toBeVisible();
    await expect(paper.getByText("board 02 of 3")).toBeVisible();
    for (const width of [360, 390, 520]) {
      await page.setViewportSize({ width, height: 844 });
      await expectBrowserState(async () => {
        const box = await cover.boundingBox();
        assert.ok(box);
        assert.equal(box.x, 0);
        assert.equal(box.width, width);
        assert.equal(box.height, width * 1.25);
        assert.equal(await cover.evaluate((slide) => slide.scrollWidth), width);
        assert.equal(await cover.evaluate((slide) => slide.scrollHeight), Math.round(box.height));
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      });
      await expect(cover).toHaveCSS("border-radius", "0px");
    }
    await page.setViewportSize({ width: 390, height: 844 });

    const comments = paper.getByRole("button", { name: "Comments", exact: true });
    await expect(comments).toHaveCSS("width", "44px");
    await comments.click();
    const sheet = page.getByRole("dialog", { name: "Comments (0)" });
    await expect(sheet).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(comments).toBeFocused();
    await paper.getByRole("button", { name: "View all 0 comments" }).click();
    await expect(sheet).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();

    await paper.getByRole("button", { name: "Next slide" }).click();
    await expect(paper.getByRole("heading", { name: "What gets kept?" })).toBeVisible();
    await paper.getByRole("button", { name: "Share", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Share", exact: true }))
      .toContainText("Slide 2 of 8. Links open on this slide.");
  }, { viewport: { width: 390, height: 844 } });
});

test("the paper's comments control shows the current count after posting", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(baseUrl + paperPath);
    await page.getByRole("button", { name: "View all 0 comments" }).click();
    const comments = page.getByRole("dialog", { name: /^Comments/ });
    await expect(comments).toBeVisible();
    await comments.getByRole("textbox", { name: "Comment", exact: true }).fill("The cache example makes the result clear.");
    await comments.getByRole("button", { name: "Post comment" }).click();
    await expect(comments).toHaveAccessibleName("Comments (1)");
    await page.keyboard.press("Escape");
    await expect(comments).toBeHidden();
    await expect(page.getByRole("button", { name: "View all 1 comment", exact: true })).toBeFocused();
  }, { userAgent: visitorUserAgent, viewport: { width: 390, height: 844 } });
});

test("paper details show their figure sources and review date with room for the source actions", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(baseUrl + paperPath);
    const about = page.getByRole("complementary", { name: "About this paper" });
    await expect(about.getByText("1 illustration by searxiv and 1 figure from the paper.")).toBeVisible();
    await expect(about.getByText("By a reviewer, 4 Dec 2026")).toBeVisible();
    const citation = about.getByRole("button", { name: "BibTeX" });
    await expect(citation).toHaveCSS("white-space", "nowrap");
    await expectBrowserState(async () => {
      const [citeBox, codeBox] = await Promise.all([
        citation.boundingBox(), about.getByRole("link", { name: "Code" }).boundingBox(),
      ]);
      assert.ok(citeBox && codeBox);
      assert.equal(citeBox.y, codeBox.y);
    });

    await page.setViewportSize({ width: 390, height: 844 });
    const caption = page.getByRole("article", { name: title }).getByText(summary, { exact: true }).last();
    await expect(caption).toBeVisible();
    await expect.poll(() => caption.evaluate((text) => {
      const range = document.createRange();
      range.selectNodeContents(text);
      return text.parentElement && range.getBoundingClientRect().bottom <= text.parentElement.getBoundingClientRect().bottom + 1;
    })).toBe(true);
  });
});
