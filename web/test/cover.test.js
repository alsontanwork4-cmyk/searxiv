import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { test } from "node:test";
import coverlessDeck from "../../contract/samples/invalid-cover-missing-figure.json" with { type: "json" };
import { baseUrl, expect, useLocalApp, withBrowserPage } from "./local-app.js";

const longTitle = "Learning Selective Caching for Long and Repeated Request Sequences Across Different Workloads with Limited Memory and Changing Access Patterns";
const paperCredit = "Figure 1, Example Research Group, Selective Caching for Repeated Requests · CC BY 4.0";

const pipelineToken = "local-cover-test-token";

useLocalApp({ vars: { PIPELINE_INGEST_TOKEN: pipelineToken }, seed: seedCoverFixtures });

/** @param {string} directory */
function seedCoverFixtures(directory) {
  execFileSync(process.execPath, [
    "node_modules/wrangler/bin/wrangler.js", "d1", "execute", "DB", "--config", "web/wrangler.jsonc",
    "--local", "--persist-to", directory, "--command", `
      INSERT INTO papers (arxiv_id, title) VALUES ('2612.01051', '${longTitle}');
      INSERT INTO decks (arxiv_id, paper_version, content, state, evidence, cost_usd_micros)
      SELECT '2612.01051', paper_version, json_set(content,
        '$.arxivId', '2612.01051', '$.slides[0].originalTitle', '${longTitle}',
        '$.slides[0].figure', json_object(
          'image', json_extract(content, '$.slides[2].image'),
          'aspectRatio', json_extract(content, '$.slides[2].aspectRatio'),
          'source', json_set(json_extract(content, '$.slides[2].source'),
            '$.attribution', 'Figure 1, Example Research Group, Selective Caching for Repeated Requests'),
          'alt', 'A request checks the cache before reaching the model'
        )
      ), 'published', '[]', 0
      FROM decks WHERE arxiv_id = '2612.00001';
      UPDATE decks SET content = json_remove(content, '$.slides[0].figure')
      WHERE arxiv_id = '2612.00001';
    `,
  ], {
    env: { ...process.env, WRANGLER_LOG_PATH: join(directory, "cover-fixtures.log"), WRANGLER_SEND_METRICS: "false" },
  });
  execFileSync(process.execPath, ["web/seed-local.js", directory]);
}

test("HTTP ingest rejects a coverless deck and reseeding upgrades the original cover", async () => {
  const response = await fetch(`${baseUrl}/api/ingest/decks`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${pipelineToken}` },
    body: JSON.stringify({ deck: coverlessDeck, evidence: [], costUsdMicros: 0 }),
  });
  assert.equal(response.status, 422);
  assert.deepEqual(await response.json(), {
    error: "Deck contract failed.",
    errors: [{ path: "/slides/0/figure", message: "'figure' is required." }],
  });
  const snapshot = await fetch(`${baseUrl}/offline/decks/2612.00001`);
  assert.equal(snapshot.status, 200);
  assert.match(await snapshot.text(), /Illustration by searxiv\. Not a figure from the\s+paper\./);
});

const title = "Selective Caching for Repeated Requests";
const illustrationCredit = "Illustration by searxiv. Not a figure from the paper.";

test("the seeded cover reads like the paper's first page", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(baseUrl);
    const sheet = page.getByRole("region", { name: title }).getByRole("group", { name: "1 of 8", exact: true });
    const parts = [
      sheet.getByText("searxiv", { exact: true }),
      sheet.getByText("1/8", { exact: true }),
      sheet.getByRole("heading", { name: title }),
      sheet.getByText("The Example Research Group, Example Lab · Preprint", { exact: true }),
      sheet.getByRole("img", { name: "A request checks the cache before it returns a result" }),
      sheet.getByText(illustrationCredit, { exact: true }),
      sheet.getByText("A selective cache reduces repeated work in a small offline benchmark.", { exact: true }),
      sheet.getByText("arXiv 2612.00001", { exact: true }),
      sheet.getByText("8 slides, 2 min", { exact: true }),
    ];
    for (const part of parts) await expect(part).toBeVisible();
    await expect(parts[4]).toHaveJSProperty("complete", true);
    assert.ok(await parts[4].evaluate((img) => /** @type {HTMLImageElement} */ (img).naturalWidth > 0));
    const bounds = await Promise.all(parts.map((part) => part.boundingBox()));
    for (let index = 2; index < bounds.length; index++) {
      const [previous, current] = [bounds[index - 1], bounds[index]];
      assert.ok(previous && current && current.y >= previous.y, "cover parts appear in reading order");
    }
    await expect(sheet.getByText("25%", { exact: true })).toHaveCount(0);
    await expect(sheet.getByText("Cache less and still reuse work", { exact: true })).toHaveCount(0);
  });
});

test("a long-title cover fits its 4:5 sheet and credits the paper figure in either theme", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(baseUrl);
    const sheet = page.getByRole("region", { name: longTitle }).getByRole("group", { name: "1 of 8", exact: true });
    const heading = sheet.getByRole("heading", { name: longTitle, exact: true });
    const credit = sheet.getByText(paperCredit, { exact: true });
    const claim = sheet.getByText("A selective cache reduces repeated work in a small offline benchmark.");
    await expect(heading).toHaveCSS("font-size", "24px");
    await expect(heading).toHaveCSS("font-family", /^Besley,/);
    await expect(credit).toBeVisible();
    await expect(credit).toHaveCSS("font-family", /^Archivo,/);
    await expect(sheet.getByRole("img")).toBeVisible();
    await expect(sheet.getByText("arXiv 2612.01051")).toHaveCSS("font-family", /^"JetBrains Mono",/);

    for (const theme of /** @type {const} */ (["light", "dark"])) {
      await page.emulateMedia({ colorScheme: theme });
      await expect(sheet).toHaveCSS("background-color", theme === "dark" ? "rgb(31, 34, 39)" : "rgb(255, 255, 255)");
      await expect(credit).toHaveCSS("color", theme === "dark" ? "rgb(155, 161, 172)" : "rgb(92, 98, 109)");
      const background = await sheet.evaluate((element) => getComputedStyle(element).backgroundColor);
      for (const text of [heading, credit, claim]) {
        const foreground = await text.evaluate((element) => getComputedStyle(element).color);
        const [light, dark] = [foreground, background].map(luminance).sort((a, b) => b - a);
        assert.ok((light + 0.05) / (dark + 0.05) >= 4.5, `${theme} text contrast`);
      }
      for (const [viewport, width] of [[360, 360], [390, 390], [600, 520], [1440, 520]]) {
        await page.setViewportSize({ width: viewport, height: 900 });
        await expect(sheet).toHaveCSS("width", `${width}px`);
        await expect(sheet).toHaveCSS("height", `${width * 1.25}px`);
        const geometry = await sheet.evaluate(async (element) => {
          await document.fonts.ready;
          return { width: element.scrollWidth, height: element.scrollHeight, clientHeight: element.clientHeight };
        });
        assert.deepEqual(geometry, { width, height: geometry.clientHeight, clientHeight: Math.round(width * 1.25) });
        for (const [text, minimum] of /** @type {const} */ ([[credit, 12], [claim, 13]])) {
          assert.ok(await text.evaluate((element) => parseFloat(getComputedStyle(element).fontSize)) >= minimum);
        }
        const wordsPerLine = await credit.evaluate((element) => {
          const text = element.firstChild;
          if (!text?.textContent) return [];
          const lines = new Map();
          for (const word of text.textContent.matchAll(/\S+/g)) {
            const range = document.createRange();
            range.setStart(text, word.index);
            range.setEnd(text, word.index + word[0].length);
            const { top } = range.getBoundingClientRect();
            lines.set(top, (lines.get(top) ?? 0) + 1);
          }
          return [...lines.values()];
        });
        assert.ok(wordsPerLine.length > 0 && wordsPerLine.every((words) => words > 1));
      }
      await page.setViewportSize({ width: 1440, height: 900 });
    }
  }, { colorScheme: "light" });
});


/** @param {string} rgb */
function luminance(rgb) {
  const [red, green, blue] = (rgb.match(/\d+/g) ?? []).map((channel) => {
    const value = Number(channel) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}
