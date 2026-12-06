import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { test } from "node:test";
import { baseUrl, expect, expectBrowserState, useLocalApp, withBrowserPage } from "./local-app.js";

const day = "2026-12-04";
const first = "2612.08001";
const second = "2612.08002";
const third = "2612.08003";

useLocalApp({ seed: (directory) => {
  execFileSync(process.execPath, [
    "node_modules/wrangler/bin/wrangler.js", "d1", "execute", "DB", "--config", "web/wrangler.jsonc",
    "--local", "--persist-to", directory, "--command", `
      INSERT INTO papers (arxiv_id, title) VALUES
        ('${first}', 'Measuring Cache Efficiency'), ('${second}', 'Comparing Retention Policies'),
        ('${third}', 'Selective Retention for Repeated Requests');
      INSERT INTO decks (arxiv_id, paper_version, content, state, evidence, cost_usd_micros)
      SELECT paper.arxiv_id, 1, json_set(sample.content, '$.arxivId', paper.arxiv_id, '$.paperVersion', 1,
        '$.slides[0].originalTitle', paper.title, '$.slides[0].affiliation', 'Systems Research Lab',
        '$.slides[0].date', '${day}', '$.readTimeSeconds', CASE paper.arxiv_id
          WHEN '${first}' THEN 240 WHEN '${second}' THEN 25 ELSE 20 END
      ), 'published', '[]', 0
      FROM papers AS paper CROSS JOIN published_decks AS sample
      WHERE sample.arxiv_id = '2612.00001' AND paper.arxiv_id IN ('${first}', '${second}', '${third}')
      ORDER BY paper.arxiv_id;
      INSERT INTO paper_metadata (arxiv_id, paper_version, primary_topic, abstract)
      VALUES ('${first}', 1, 'Training & fine-tuning', ''), ('${second}', 1, 'Training & fine-tuning', ''),
        ('${third}', 1, 'Training & fine-tuning', '');
    `,
  ], { env: { ...process.env, WRANGLER_LOG_PATH: join(directory, "flow-fixtures.log"), WRANGLER_SEND_METRICS: "false" } });
} });

test("Flow's swipe hint names the destination board in session and sorted feed order", async () => {
  await withBrowserPage(async (page) => {
    const session = `${baseUrl}/flow?session=${day}&id=${second}`;
    const response = await fetch(session);
    assert.equal(response.status, 200);
    await page.goto(session);
    const next = page.getByRole("link", { name: "Next paper" });
    await expect(next.getByText("Swipe up for board 03")).toBeInViewport();
    await next.click();
    await expect(page.getByRole("region", { name: "Selective Retention for Repeated Requests" })).toBeVisible();
    await expect(next).toHaveCount(0);

    await page.goto(`${baseUrl}/flow?sort=shortest&id=${third}`);
    await expect(next.getByText("Swipe up for board 02")).toBeInViewport();
    await expect(next).toHaveAttribute("href", /id=2612\.08002/);
  }, { viewport: { width: 390, height: 844 } });
});

test("Flow keeps its navigation and dark stage around the themed slide", async () => {
  await withBrowserPage(async (page) => {
    for (const size of [
      { width: 390, height: 844, rail: 0, slide: 390 },
      { width: 1440, height: 900, rail: 248, slide: 488 },
    ]) {
      const { width, height, rail, slide } = size;
      await page.setViewportSize({ width, height });
      for (const colorScheme of ["light", "dark"]) {
        await page.emulateMedia({ colorScheme: /** @type {"light" | "dark"} */ (colorScheme) });
        await page.goto(`${baseUrl}/flow?id=${second}&slide=4`);
        const stage = page.getByRole("main");
        const sheet = stage.getByRole("group", { name: "4 of 8" });
        const nav = page.getByRole("navigation", { name: "Main" });
        const flow = nav.getByRole("link", { name: "Flow" });
        await expect(stage).toHaveCSS("background-color", "rgb(21, 23, 27)");
        await expect(sheet).toHaveCSS("background-color", colorScheme === "light" ? "rgb(255, 255, 255)" : "rgb(31, 34, 39)");
        await expect(flow).toHaveAttribute("aria-current", "page");
        await expect(nav).toBeVisible();
        const close = stage.getByRole("link", { name: "Back to the feed" });
        const sound = stage.getByRole("button", { name: "Play ambient music" });
        const tile = stage.getByRole("img", { name: "Board 02" }).getByText("02", { exact: true });
        await expect(stage.getByText("Systems Research Lab", { exact: true })).toBeVisible();
        await expect(tile).toHaveCSS("background-color", "rgb(255, 138, 43)");
        await expect(tile).toHaveCSS("font-family", /^"JetBrains Mono",/);
        await expect(tile).toHaveCSS("font-size", "12px");
        await expect(sound).toBeEnabled();
        await expect(sound).toHaveCSS("background-color", "rgba(255, 255, 255, 0.14)");
        await expectBrowserState(async () => {
          const ground = await stage.boundingBox();
          const paper = await sheet.boundingBox();
          const board = await tile.boundingBox();
          const tabs = await nav.boundingBox();
          assert.ok(ground && paper && board && tabs);
          assert.deepEqual([ground.x, ground.width], [rail, width - rail]);
          assert.deepEqual([paper.x, paper.y, paper.width, paper.height], [(width + rail - slide) / 2, 58, slide, slide * 1.25]);
          assert.deepEqual([board.width, board.height], [32, 32]);
          if (rail === 0) assert.deepEqual([tabs.y, tabs.height], [780, 64]);
          for (const control of [close, sound]) {
            const target = await control.boundingBox();
            assert.ok(target && target.y < paper.y && target.width >= 44 && target.height >= 44);
          }
        });
        if (rail) await expect(stage.getByText("Board 02 of 3 · Fri 4 Dec")).toBeVisible();
      }
    }
  });
});

test("Flow puts the caption below the slide and the paper actions within reach", async () => {
  const href = `${baseUrl}/flow?session=${day}&id=${second}&slide=4`;
  const response = await fetch(href);
  assert.equal(response.status, 200);
  assert.ok((await response.text()).includes('aria-label="More options"'), "Flow serves the More options control");

  await withBrowserPage(async (page) => {
    for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
      await page.setViewportSize(viewport);
      await page.goto(href);
      const slide = page.getByRole("group", { name: "4 of 8" });
      const caption = page.getByText("Comparing Retention Policies", { exact: true }).filter({ visible: true });
      const summary = page.getByText("A selective cache reduces repeated work in a small offline benchmark.", { exact: true })
        .filter({ visible: true });
      await expect(caption).toHaveCSS("font-family", /^Besley,/);
      await expect(caption).toHaveCSS("font-size", "18px");
      await expect(summary).toHaveCSS("font-size", "13px");

      const actions = page.getByRole("group", { name: "Paper actions" });
      const like = actions.getByRole("button", { name: "Like" });
      const comments = actions.getByRole("link", { name: "Comments" });
      const save = actions.getByRole("button", { name: "Save paper" });
      const share = actions.getByRole("button", { name: "Share" });
      await expect(like).toBeEnabled();
      await expect(comments).toHaveAttribute("href", `/p/${second}#comments`);
      await expect(save).toBeEnabled();
      await expect(share).toBeInViewport();
      await expect(share).toHaveCSS("background-color", "rgba(255, 255, 255, 0.14)");
      await expectBrowserState(async () => {
        const sheet = await slide.boundingBox();
        const title = await caption.boundingBox();
        assert.ok(sheet && title && title.y >= sheet.y + sheet.height);
        const positions = await Promise.all([like, comments, save, share].map(async (control) => {
          const box = await control.boundingBox();
          assert.ok(box && box.width === 44 && box.height === 44);
          return box;
        }));
        if (viewport.width === 390) {
          assert.ok(positions.every(({ y }) => y === positions[0].y && y > title.y));
          assert.ok(positions.every(({ x }, index) => index === 0 || x > positions[index - 1].x));
        } else {
          assert.ok(positions.every(({ x }) => x === sheet.x + sheet.width + 16));
          assert.ok(positions.every(({ y }, index) => index === 0 || y > positions[index - 1].y));
          assert.equal(positions[3].y + positions[3].height, sheet.y + sheet.height);
        }
      });

      await share.click();
      const sharing = page.getByRole("dialog", { name: "Share" });
      await expect(sharing.getByText("Slide 4 of 8. Links open on this slide.")).toBeVisible();
      await expect(sharing.getByRole("button", { name: "Copy link to this slide" })).toHaveCSS("color", "rgb(20, 22, 26)");
      await page.keyboard.press("Escape");
      await expect(share).toBeFocused();

      const more = page.getByRole("button", { name: "More options" });
      await more.press("Enter");
      const options = page.getByRole("dialog", { name: "More options" });
      await expect(options.getByRole("button", { name: "Flag an inaccuracy" })).toBeVisible();
      if (viewport.width === 390) {
        await options.getByRole("link", { name: "Previous paper" }).click();
        await expect(page.getByRole("region", { name: "Measuring Cache Efficiency" })).toBeVisible();
      }
    }
  }, { colorScheme: "light" });
});

test("a phone reader without scripts can still open the previous board and reach arXiv", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/flow?session=${day}&id=${second}`);
    const source = page.getByRole("link", { name: `arXiv:${second}` });
    await expect(source).toHaveAttribute("href", `https://arxiv.org/abs/${second}`);
    const previous = page.getByRole("link", { name: "Previous paper" });
    await expect(previous).toBeVisible();
    await previous.click();
    await expect(page.getByRole("region", { name: "Measuring Cache Efficiency" })).toBeVisible();
  }, { javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
});
