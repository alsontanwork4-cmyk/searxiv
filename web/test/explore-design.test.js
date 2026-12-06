import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { test } from "node:test";
import { baseUrl, expect, expectBrowserState, useLocalApp, withBrowserPage } from "./local-app.js";

useLocalApp({ seed(directory) {
  const fixtures = ["Agents", "Reasoning", "Architectures", "Language", "Generative models", "Vision"]
    .map((topic, index) => `('2612.0810${index}', '${topic}')`).join(", ");
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 190">
    <rect x="20" y="20" width="280" height="80" fill="none" stroke="#14161a"/>
    <text x="80" y="65">Check cache</text>
  </svg>`).toString("base64");
  execFileSync(process.execPath, [
    "node_modules/wrangler/bin/wrangler.js", "d1", "execute", "DB", "--config", "web/wrangler.jsonc",
    "--local", "--persist-to", directory, "--command", `
      INSERT INTO papers (arxiv_id, title) VALUES ${fixtures};
      INSERT INTO decks (arxiv_id, paper_version, content, state, evidence, cost_usd_micros)
      SELECT paper.arxiv_id, 2, json_set(deck.content, '$.arxivId', paper.arxiv_id,
        '$.slides[0].date', date('now'), '$.slides[0].originalTitle', paper.title), 'published', '[]', 0
      FROM papers AS paper CROSS JOIN published_decks AS deck
      WHERE paper.arxiv_id BETWEEN '2612.08100' AND '2612.08105' AND deck.arxiv_id = '2612.00001';
      UPDATE decks SET content = json_set(content, '$.slides[0].figure.image', 'data:image/svg+xml;base64,${svg}')
      WHERE arxiv_id = '2612.08103';
      INSERT INTO paper_metadata (arxiv_id, paper_version, primary_topic, abstract)
      SELECT arxiv_id, 2, title, '' FROM papers WHERE arxiv_id BETWEEN '2612.08100' AND '2612.08105';
      INSERT INTO guests (id, cookie_token, display_name) VALUES ('saver', 'test-saver', 'Paper Reader');
      INSERT INTO google_accounts (google_subject, guest_id, theme) VALUES ('test-saver', 'saver', 'system');
      INSERT INTO reading_list_saves (guest_id, arxiv_id) VALUES ('saver', '2612.08105');
    `,
  ], { env: { ...process.env, WRANGLER_LOG_PATH: join(directory, "fixtures.log"), WRANGLER_SEND_METRICS: "false" } });
} });

test("the Explore illustration leaves out the lettering visible on the paper cover", async () => {
  await withBrowserPage(async (page) => {
    for (const [id, title] of [
      ["2612.00001", "Selective Caching for Repeated Requests"], ["2612.08103", "Language"],
    ]) {
      await page.goto(`${baseUrl}/explore`);
      const covers = page.getByRole("list", { name: "Deck covers" });
      const thumbnail = covers.getByRole("link", { name: title, exact: true }).getByRole("img");
      await expect(thumbnail).toBeVisible();
      const thumbnailSource = await thumbnail.getAttribute("src");
      assert.ok(thumbnailSource);

      await page.goto(`${baseUrl}/p/${id}`);
      const fullFigure = page.getByRole("img", { name: /checks the cache/ });
      await expect(fullFigure).toBeVisible();
      const fullSource = await fullFigure.getAttribute("src");
      assert.ok(fullSource);

      const lettering = page.getByText("Check cache", { exact: true });
      await page.goto(new globalThis.URL(thumbnailSource, baseUrl).href);
      await lettering.waitFor({ state: "attached" });
      assert.equal(await lettering.isVisible(), false, title);

      await page.goto(new globalThis.URL(fullSource, baseUrl).href);
      await expect(lettering).toBeVisible();
    }
  });
});

test("Explore topic chips identify the selected filter and use the theme's topic spot", async () => {
  for (const [colorScheme, spot] of /** @type {const} */ ([
    ["light", "rgb(94, 110, 0)"], ["dark", "rgb(205, 224, 74)"],
  ])) {
    await withBrowserPage(async (page) => {
      await page.goto(`${baseUrl}/explore`);
      const topics = page.getByRole("navigation", { name: "Explore topics" });
      const everything = topics.getByRole("link", { name: "Everything" });
      const inference = topics.getByRole("link", { name: "Efficient inference" });
      const inferenceChip = inference.getByText("Efficient inference");
      await expect(everything).toHaveAttribute("aria-current", "page");
      await expect(inferenceChip).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await expect(inferenceChip).toHaveCSS("font-size", "13.5px");
      await expectBrowserState(async () => {
        const bounds = await inference.boundingBox();
        assert.ok(bounds && bounds.width >= 44 && bounds.height >= 44);
        const square = await inferenceChip.evaluate((chip) => {
          const style = getComputedStyle(chip, "::before");
          return [style.width, style.height, style.backgroundColor];
        });
        assert.deepEqual(square, ["8px", "8px", spot]);
      });
      await inference.click();
      await expect(page).toHaveURL((url) => url.searchParams.get("topic") === "Efficient inference");
      await expect(inference).toHaveAttribute("aria-current", "page");
      await expect(inferenceChip).toHaveCSS("background-color", "rgb(255, 210, 31)");
      await expect(inferenceChip).toHaveCSS("color", "rgb(20, 22, 26)");
      await expect(everything.getByText("Everything")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    }, { viewport: { width: 390, height: 844 }, colorScheme });
  }
});

test("desktop Explore lets readers reach more topics and browse from the right rail", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/explore`);
    const track = page.getByRole("navigation", { name: "Explore topics" });
    const vision = track.getByRole("link", { name: "Vision", exact: true });
    await expect(track).toBeVisible();
    const rail = page.getByRole("complementary", { name: "Explore details" });
    await expect(rail.getByRole("heading", { name: "Today's session" })).toBeVisible();
    await expect(rail.getByRole("region", { name: "Most saved this week" })
      .getByRole("link", { name: /^Vision/ })).toHaveAttribute("href", "/p/2612.08105");
    await expect(vision).not.toBeInViewport();
    await page.getByRole("button", { name: "More topics" }).click();
    await expect(vision).toBeInViewport();

    await rail.getByRole("navigation", { name: "Browse by topic" })
      .getByRole("link", { name: "Vision", exact: true }).click();
    await expect(page).toHaveURL((url) => url.searchParams.get("topic") === "Vision");
    await expect(vision).toHaveAttribute("aria-current", "page");
    await expect(vision).toBeInViewport();
    await expect(page.getByRole("list", { name: "Deck covers" }).getByRole("link")).toHaveCount(1);
  });
});
