import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { test } from "node:test";
import sample from "../../contract/samples/valid-all-slide-types.json" with { type: "json" };
import { baseUrl, expect, useLocalApp, withBrowserPage } from "./local-app.js";

const paperPath = "/p/2612.00001";
const evidencePaperId = "2612.00053";
const evidenceTitle = "Selective Retention for Repeated Requests";
const evidencePath = `/p/${evidencePaperId}`;
const intuition = "Give frequently reused results a higher score when they take up less space.";
const explanation = "A matching request can reuse its cached result. Otherwise the model runs and the new result gets scored.";
const comparison = {
  heading: "Lower latency on repeated requests",
  columns: [
    { label: "Median latency (ms)", direction: "down" },
    { label: "Cache hits (%)", direction: "up" },
    { label: "Storage (MB)", direction: "neutral" },
  ],
  rows: [
    { method: "Keep every result", values: [40, 98.2, "175,255.8"], proposed: false },
    { method: "Keep recent results", values: [36, 91.0, 850.6], proposed: false },
    { method: "Keep frequent results", values: [34, 97.5, 335.4], proposed: false },
    { method: "Selective cache", values: [30, 98.5, 254], proposed: true, delta: "−25% latency" },
  ],
  footnote: "From Table 1 of the paper. The badge compares median latency with keeping every result.",
};

useLocalApp({ seed: seedEvidenceDeck });

/** @param {string} directory */
function seedEvidenceDeck(directory) {
  const slides = sample.slides.map((slide) => slide.type === "cover" ? {
    ...slide, originalTitle: evidenceTitle,
  } : slide.type === "figure" ? {
    ...slide,
    heading: "The cache is checked before the model runs",
    figureReference: "Request flow",
    image: "/figures/2612.00001/illustration.svg",
    source: { type: "illustration" },
    caption: explanation,
  } : slide.type === "equation" ? {
    ...slide,
    heading: "Give each cached result a score",
    latex: "s = s_0 + \\frac{f_{t}r}{c}",
    intuition,
    legend: [
      { symbol: "s", meaning: "New score", accentColour: "teal" },
      { symbol: "s_0", meaning: "Initial score", accentColour: "ink" },
      { symbol: "f_t", meaning: "Measured reuse frequency", accentColour: "#2563EB" },
      { symbol: "r", meaning: "Estimated time saved", accentColour: "teal" },
      { symbol: "c", meaning: "Storage cost", accentColour: "ink" },
    ],
  } : slide.type === "results_table" ? { ...slide, ...comparison } : slide);
  const content = JSON.stringify({ ...sample, arxivId: evidencePaperId, slides }).replaceAll("'", "''");
  execFileSync(process.execPath, [
    "node_modules/wrangler/bin/wrangler.js", "d1", "execute", "DB", "--config", "web/wrangler.jsonc",
    "--local", "--persist-to", directory, "--command", `
      INSERT INTO papers (arxiv_id, title) VALUES ('${evidencePaperId}', '${evidenceTitle}');
      INSERT INTO decks (arxiv_id, paper_version, content, state, evidence, cost_usd_micros)
      VALUES ('${evidencePaperId}', ${sample.paperVersion}, '${content}', 'published', '[]', 0);
      INSERT INTO paper_metadata (arxiv_id, paper_version, primary_topic, abstract)
      VALUES ('${evidencePaperId}', ${sample.paperVersion}, 'Training & fine-tuning', 'We compare selective retention with a cache that retains every result.');
    `,
  ], {
    env: { ...process.env, WRANGLER_LOG_PATH: join(directory, "evidence-fixtures.log"), WRANGLER_SEND_METRICS: "false" },
  });
}

/** @param {import("playwright").Page} page @param {number} number @param {string} [path] */
async function openSlide(page, number, path = paperPath) {
  const response = await page.goto(`${baseUrl}${path}/${number}`);
  assert.equal(response?.status(), 200);
  const slide = page.getByRole("group", { name: `${number} of 8` });
  await expect(slide.getByRole("heading")).toBeVisible();
  return slide;
}

test("every slide presents the same wordmark, progress and paper reference as the cover", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(baseUrl);
    const deck = page.getByRole("region", { name: evidenceTitle, exact: true });
    const names = [null, "Before and after", "Figure", "How it works", "The equation", "Results", "The catch", "Takeaways"];
    for (const [index, name] of names.entries()) {
      if (index > 0) await deck.getByRole("button", { name: "Next slide" }).click();
      const number = index + 1;
      const slide = deck.getByRole("group", { name: `${number} of 8`, exact: true });
      await expect(slide).toBeVisible();
      await expect(slide.getByText("searxiv", { exact: true })).toHaveCSS("font-family", /^Besley,/, { timeout: 4000 });
      await expect(slide.getByText(`${number}/8`, { exact: true })).toHaveCSS("font-family", /^"JetBrains Mono",/);
      await expect(slide.getByText(`arXiv ${evidencePaperId}`, { exact: true })).toBeVisible();
      if (name) await expect(slide.getByText(name, { exact: true })).toBeVisible();
      const segments = await slide.evaluate((sheet) => {
        const top = sheet.getBoundingClientRect().top;
        return [...sheet.querySelectorAll("span")].flatMap((segment) => {
          const bounds = segment.getBoundingClientRect();
          return bounds.top - top === 11 && bounds.height === 3
            ? [getComputedStyle(segment).backgroundColor] : [];
        });
      });
      assert.deepEqual(segments, Array.from({ length: 8 }, (_, part) => part < number
        ? "rgb(20, 22, 26)" : "color(srgb 0.0784314 0.0862745 0.101961 / 0.2)"));
    }
  }, { colorScheme: "light", reducedMotion: "reduce" });
});

test("the figure slide places the visible evidence and its attribution on a quiet sheet", async () => {
  for (const colorScheme of /** @type {const} */ (["light", "dark"])) {
    await withBrowserPage(async (page) => {
      const slide = await openSlide(page, 3);
      const image = slide.getByRole("img", { name: "Figure 1" });
      await expect(image).toBeVisible();
      await expect(image).toHaveAccessibleName(/The cache is checked before the model runs/, { timeout: 4000 });
      await expect(image.locator("..")).toHaveCSS("border-top-left-radius", "3px", { timeout: 4000 });
      const figure = slide.getByRole("figure");
      const caption = figure.getByText("The cache is checked before the model runs.", { exact: true });
      await expect(caption).toHaveCSS("font-family", /Besley/);
      assert.ok(parseFloat(await caption.evaluate((node) => getComputedStyle(node).fontSize)) >= 13);
      const credit = figure.getByText("CC BY 4.0", { exact: true });
      await expect(credit).toBeVisible();
      assert.ok(parseFloat(await credit.evaluate((node) => getComputedStyle(node).fontSize)) >= 12);
      await expect(slide).toHaveCSS("background-color", colorScheme === "light" ? "rgb(255, 255, 255)" : "rgb(31, 34, 39)");
      const asset = await image.evaluate(async (node) => {
        const img = /** @type {HTMLImageElement} */ (node);
        await img.decode();
        const ratio = img.naturalWidth / img.naturalHeight;
        const width = Math.min(img.width, img.height * ratio);
        return { url: img.currentSrc, width: Math.floor(width), height: Math.floor(width / ratio) };
      });
      await page.setViewportSize({ width: asset.width, height: asset.height });
      const assetResponse = await page.goto(asset.url);
      assert.equal(assetResponse?.status(), 200);
      await page.locator("svg").evaluate((node) => {
        const svg = /** @type {SVGSVGElement} */ (node);
        svg.style.width = "100%";
        svg.style.height = "auto";
      });
      const labels = page.locator("svg text");
      await expect(labels.first()).toBeVisible();
      for (const label of await labels.all()) {
        const size = await label.evaluate((node) => {
          const rendered = /** @type {SVGTextElement} */ (node);
          return parseFloat(getComputedStyle(rendered).fontSize) * (rendered.getScreenCTM()?.a ?? 0);
        });
        assert.ok(size >= 12, `figure lettering renders at ${size}px`);
      }
    }, { colorScheme, viewport: { width: 390, height: 844 } });
  }
});

test("the outlined figure zoom opens a white panel over the reader and returns keyboard focus", async () => {
  await withBrowserPage(async (page) => {
    const slide = await openSlide(page, 3);
    const zoom = slide.getByRole("button", { name: "Zoom figure" });
    await expect(zoom).toBeVisible();
    await expect(zoom).toHaveCSS("border-top-color", "rgb(242, 243, 245)", { timeout: 4000 });
    await expect(zoom).toHaveCSS("background-color", "rgb(31, 34, 39)");
    const target = await zoom.boundingBox();
    assert.ok(target && target.width >= 44 && target.height >= 44);
    await zoom.focus();
    await expect(zoom).toHaveCSS("outline-width", "2px");
    await zoom.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Figure 1 enlarged" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("region", { name: "Enlarged image" })).toHaveCSS("background-color", "rgb(255, 255, 255)");
    await expect(dialog.getByText("CC BY 4.0", { exact: true })).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Close figure" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(zoom).toBeFocused();
  }, { colorScheme: "dark", viewport: { width: 390, height: 844 } });
});

test("the illustration credit and explanation fit above the phone slide foot", async () => {
  await withBrowserPage(async (page) => {
    for (const width of [360, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(baseUrl);
      const deck = page.getByRole("region", { name: evidenceTitle, exact: true });
      await deck.getByRole("button", { name: "Next slide" }).click();
      await deck.getByRole("button", { name: "Next slide" }).click();
      const slide = deck.getByRole("group", { name: "3 of 8" });
      const figure = slide.getByRole("figure");
      await expect(figure.getByText("Illustration", { exact: true })).toBeVisible();
      await expect(figure.getByText("Drawn by searxiv. Not a figure from the paper.")).toBeVisible();
      await figure.getByRole("img").evaluate((node) => (/** @type {HTMLImageElement} */ (node)).decode());
      const caption = figure.getByText(explanation, { exact: true });
      await expect(caption).toBeVisible();
      await page.evaluate(async () => { await document.fonts.ready; });
      const [words, foot] = await Promise.all([
        caption.boundingBox(), slide.getByText("Figure", { exact: true }).boundingBox(),
      ]);
      assert.ok(words && foot && words.y + words.height <= foot.y - 4, `caption fits in the ${width}px sheet`);
    }
  }, { isMobile: true, hasTouch: true });
});

/** @param {string} foreground @param {string} background */
function contrast(foreground, background) {
  /** @param {string} color */
  const luminance = (color) => {
    const rgb = color.match(/^rgb\((\d+), (\d+), (\d+)\)$/);
    assert.ok(rgb, color);
    const [r, g, b] = rgb.slice(1).map((value) => {
      const channel = Number(value) / 255;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const first = luminance(foreground);
  const second = luminance(background);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

test("the equation and legend give only the selected terms the paper's topic colour", async () => {
  await withBrowserPage(async (page) => {
    for (const [colorScheme, ink, spot] of /** @type {const} */ ([
      ["light", "rgb(20, 22, 26)", "rgb(173, 75, 0)"],
      ["dark", "rgb(242, 243, 245)", "rgb(255, 192, 138)"],
    ])) {
      await page.emulateMedia({ colorScheme });
      const slide = await openSlide(page, 5, evidencePath);
      const equation = slide.getByRole("region", { name: "Equation" });
      const formula = equation.locator("math");
      const trained = formula.locator("msub").filter({ hasText: "ft" });
      await expect(trained).toHaveCSS("color", spot, { timeout: 4000 });
      await expect(formula.locator("msub").filter({ hasText: "s0" }).locator("mi")).toHaveCSS("color", ink, { timeout: 4000 });
      await expect(formula.locator("mi").filter({ hasText: /^r$/ })).toHaveCSS("color", spot);
      await expect(formula.locator("mi").filter({ hasText: /^c$/ })).toHaveCSS("color", ink);
      await expect(formula).toHaveCSS("font-family", /^Besley,/);

      const explanation = slide.getByText(intuition, { exact: true });
      await expect(explanation).toHaveCSS("font-style", "italic");
      const term = slide.getByRole("term").filter({ hasText: "ft" });
      await expect(term.locator("math")).toHaveCSS("color", spot);
      const [band, words, legend] = await Promise.all([
        equation.boundingBox(), explanation.boundingBox(), term.boundingBox(),
      ]);
      assert.ok(band && words && legend && words.y >= band.y + band.height && legend.y >= words.y + words.height);
      const background = await slide.evaluate((node) => getComputedStyle(node).backgroundColor);
      const highlighted = await trained.evaluate((node) => getComputedStyle(node).color);
      assert.ok(contrast(highlighted, background) >= 4.5);
      const lastDefinition = slide.getByRole("definition").filter({ hasText: "Storage cost" });
      await expect(lastDefinition).toBeVisible();
      await page.evaluate(async () => { await document.fonts.ready; });
      const [last, foot] = await Promise.all([
        lastDefinition.boundingBox(), slide.getByText("The equation", { exact: true }).boundingBox(),
      ]);
      assert.ok(last && foot && last.y + last.height <= foot.y - 4, "the phone sheet shows the full legend");
    }
  }, { viewport: { width: 390, height: 844 } });
});

test("a four-column results table fits the phone sheet and marks the improvement in both themes", async () => {
  await withBrowserPage(async (page) => {
    for (const width of [360, 390]) {
      await page.setViewportSize({ width, height: 844 });
      for (const colorScheme of /** @type {const} */ (["light", "dark"])) {
        await page.emulateMedia({ colorScheme });
        const slide = await openSlide(page, 6, evidencePath);
        const region = slide.getByRole("region", { name: "Results table" });
        const table = region.getByRole("table", { name: comparison.heading });
        await expect(table.getByRole("columnheader")).toHaveCount(4, { timeout: 4000 });
        await expect(table.getByRole("columnheader", { name: /Median latency \(ms\).*Lower is better/ }).getByText("↓")).toBeVisible();
        await expect(table.getByRole("columnheader", { name: /Cache hits \(%\).*Higher is better/ }).getByText("↑")).toBeVisible();
        const baseline = table.getByRole("rowheader", { name: "Keep every result" });
        await expect(baseline).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
        const storage = table.getByRole("cell", { name: "175,255.8", exact: true });
        await expect(storage).toBeVisible();
        const lines = await storage.evaluate((node) => {
          const text = document.createRange();
          text.selectNodeContents(node);
          return text.getClientRects().length;
        });
        assert.equal(lines, 1, "the storage value reads as one number");
        const proposed = table.getByRole("rowheader", { name: /Selective cache.*Proposed/ });
        await expect(proposed).toHaveCSS("background-color", "color(srgb 1 0.541176 0.168627 / 0.16)");
        assert.ok(parseFloat(await proposed.evaluate((node) => getComputedStyle(node).fontSize)) >= 13);
        const badge = proposed.getByText("−25% latency");
        await expect(badge).toHaveCSS("background-color", "rgb(255, 138, 43)");
        await expect(badge).toHaveCSS("color", "rgb(43, 18, 0)");
        const style = await badge.evaluate((node) => {
          const computed = getComputedStyle(node);
          return { background: computed.backgroundColor, color: computed.color, size: parseFloat(computed.fontSize) };
        });
        assert.ok(style.size >= 12);
        assert.ok(contrast(style.color, style.background) >= 4.5);
        const footnote = slide.getByText(comparison.footnote, { exact: true });
        await expect(footnote).toBeVisible();
        assert.ok(parseFloat(await footnote.evaluate((node) => getComputedStyle(node).fontSize)) >= 12);
        for (const surface of [region, slide, page.locator("html")]) {
          assert.ok(await surface.evaluate((node) => node.scrollWidth <= node.clientWidth),
            `the table fits a ${width}px ${colorScheme} viewport without horizontal scrolling`);
        }
        const sheet = await slide.boundingBox();
        assert.ok(sheet && Math.abs(sheet.width / sheet.height - 0.8) < 0.01);
      }
    }
  }, { isMobile: true, hasTouch: true });
});
