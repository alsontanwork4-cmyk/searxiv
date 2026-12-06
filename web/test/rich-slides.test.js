import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { test } from "node:test";
import sampleDeck from "../../contract/samples/valid-all-slide-types.json" with { type: "json" };
import illustrationDeck from "../../contract/samples/valid-illustration.json" with { type: "json" };
import { baseUrl, expect, expectBrowserState, useLocalApp, withBrowserPage } from "./local-app.js";

const paperPath = "/p/2612.00001";
const richSlidePaperId = "2611.00012";

useLocalApp({ seed: seedRichSlideFixture });

/** @param {string} directory */
function seedRichSlideFixture(directory) {
  const illustration = illustrationDeck.slides.find(({ type }) => type === "figure");
  const runs = Array.from({ length: 10 }, (_, index) => ({ label: `Run ${index + 1}`, direction: "neutral" }));
  const terms = Array.from({ length: 22 }, (_, index) => `x_{${index + 1}}`);
  const content = JSON.stringify({
    ...sampleDeck,
    arxivId: richSlidePaperId,
    slides: sampleDeck.slides.map((slide) => {
      switch (slide.type) {
        case "figure": return { ...illustration, number: 3 };
        case "equation": return { ...slide, latex: `s = ${terms.join(" + ")}` };
        case "results_table": return {
          ...slide,
          columns: [
            { label: "Success rate (%)", direction: "up" },
            { label: "Median latency (ms)", direction: "down" },
            ...runs,
            { label: "Trials", direction: "neutral" },
          ],
          rows: [{ method: "Selective cache", values: [90, 30, ...runs.map(() => 10), 20], proposed: true, delta: 0 }],
        };
        default: return slide;
      }
    }),
  }).replaceAll("'", "''");
  execFileSync(process.execPath, [
    "node_modules/wrangler/bin/wrangler.js", "d1", "execute", "DB", "--config", "web/wrangler.jsonc",
    "--local", "--persist-to", directory, "--command", `
      INSERT INTO papers (arxiv_id, title) VALUES ('${richSlidePaperId}', 'Selective Caching for Repeated Requests');
      INSERT INTO decks (arxiv_id, paper_version, content, state, evidence, cost_usd_micros)
      VALUES ('${richSlidePaperId}', ${sampleDeck.paperVersion}, '${content}', 'published', '[]', 0);
    `,
  ], {
    env: { ...process.env, WRANGLER_LOG_PATH: join(directory, "fixtures.log"), WRANGLER_SEND_METRICS: "false" },
  });
}

/** @param {import('playwright').Page} page @param {number} number @param {string} [path] */
async function openSlide(page, number, path = paperPath) {
  await page.goto(`${baseUrl}${path}`);
  for (let current = 1; current < number; current++) {
    await page.getByRole("button", { name: "Next slide" }).click();
  }
  return page.getByRole("group", { name: `${number} of 8` });
}

test("an equation slide serves a typeset fraction, intuition and symbol legend", async () => {
  const response = await fetch(`${baseUrl}${paperPath}`);
  assert.equal(response.status, 200);
  assert.match(await response.text(), /<mfrac>.*?<mi>f<\/mi>.*?<mi>c<\/mi>.*?<\/mfrac>/,
    "the paper should serve the numerator and denominator as MathML");

  await withBrowserPage(async (page) => {
    const slide = await openSlide(page, 5);
    await expect(slide.getByRole("heading", { name: "Score each result" })).toBeVisible();
    await expect(slide.locator("math mfrac")).toBeVisible();
    await expect(slide.getByText("Frequently reused, smaller results are easier to keep.")).toBeVisible();
    for (const [symbol, meaning] of [
      ["s", "Retention score"], ["f", "Reuse frequency"], ["c", "Storage cost"],
    ]) {
      await expect(slide.getByRole("term").filter({ hasText: symbol })).toBeVisible();
      await expect(slide.getByRole("definition").getByText(meaning)).toBeVisible();
    }
  });
});

test("a results table shows the better direction, the proposed method, deltas and the footnote", async () => {
  await withBrowserPage(async (page) => {
    const slide = await openSlide(page, 6);
    const table = slide.getByRole("table", { name: "Latency on repeated requests" });
    await expect(table).toBeVisible();
    await expect(table.getByRole("columnheader", { name: /Median latency \(ms\).*Lower is better/ })).toBeVisible();

    const baseline = table.getByRole("row", { name: /Keep all/ });
    await expect(baseline.getByRole("cell", { name: "40", exact: true })).toBeVisible();
    await expect(baseline.getByText("Proposed", { exact: true })).toHaveCount(0);

    const proposed = table.getByRole("row", { name: /Selective cache/ });
    await expect(proposed.getByRole("rowheader", { name: "Selective cache Proposed Delta −25%" })).toBeVisible();
    await expect(proposed.getByRole("cell", { name: "30", exact: true })).toBeVisible();
    await expect(proposed.getByText("−25%", { exact: true })).toBeVisible();
    await expect(slide.getByText("Measured on a synthetic replay of repeated requests.")).toBeVisible();
  });
});

test("figure slides display their image, caption and paper or illustration credit", async () => {
  await withBrowserPage(async (page) => {
    const paperSlide = await openSlide(page, 3);
    const figure = paperSlide.getByRole("figure");
    const paperImage = figure.getByRole("img", { name: "Figure 1" });
    await expect(paperImage).toBeVisible();
    await paperImage.evaluate((image) => (/** @type {HTMLImageElement} */ (image)).decode());
    for (const text of [
      "The cache is checked before the model runs.", "From the paper", "CC BY 4.0",
      "Example Research Group, Selective Caching for Repeated Requests",
    ]) {
      await expect(figure.getByText(text, { exact: true }), text).toBeVisible();
    }

    const illustrationSlide = await openSlide(page, 3, `/p/${richSlidePaperId}`);
    const illustration = illustrationSlide.getByRole("figure");
    const illustrationImage = illustration.getByRole("img", { name: "Request flow" });
    await expect(illustrationImage).toBeVisible();
    await illustrationImage.evaluate((image) => (/** @type {HTMLImageElement} */ (image)).decode());
    await expect(illustration.getByText("Illustration", { exact: true })).toBeVisible();
    await expect(illustration.getByText("Drawn by searxiv. Not a figure from the paper.", { exact: true })).toBeVisible();
    await expect(illustration.getByText("Licence")).toHaveCount(0);
  });
});

test("a guest can enlarge and close the figure with the mouse, keyboard or touch", async () => {
  for (const input of ["mouse", "keyboard", "touch"]) {
    const phone = input === "touch"
      ? { hasTouch: true, isMobile: true, viewport: { width: 375, height: 667 } }
      : undefined;
    await withBrowserPage(async (page) => {
      const slide = await openSlide(page, 3);
      const image = slide.getByRole("img", { name: "Figure 1" });
      await expect(image).toBeVisible();
      const thumbnail = await image.boundingBox();
      assert.ok(thumbnail, input);
      const zoom = slide.getByRole("button", { name: "Zoom figure" });
      await expect(zoom, input).toBeVisible();
      if (input === "mouse") await zoom.click();
      if (input === "keyboard") await zoom.press("Enter");
      if (input === "touch") await zoom.tap();

      const dialog = page.getByRole("dialog", { name: "Figure 1 enlarged" });
      await expectBrowserState(async () => {
        const enlarged = await dialog.getByRole("img", { name: "Figure 1" }).boundingBox();
        assert.ok(enlarged && enlarged.width > thumbnail.width * 1.3, input);
      });
      const close = dialog.getByRole("button", { name: "Close figure" });
      if (input === "mouse") await close.click();
      if (input === "keyboard") {
        await page.keyboard.press("ArrowRight");
        await expect(dialog).toBeVisible();
        await page.keyboard.press("Escape");
      }
      if (input === "touch") await close.tap();

      await dialog.waitFor({ state: "hidden" });
      await zoom.and(page.locator(":focus")).waitFor();
      await expect(slide, input).toBeVisible();
    }, phone);
  }
});

test("at phone width, wide equations and tables scroll inside their slide frame", async () => {
  await withBrowserPage(async (page) => {
    const path = `/p/${richSlidePaperId}`;
    const equationSlide = await openSlide(page, 5, path);
    await checkPhoneFrame(equationSlide);
    const equation = equationSlide.getByRole("region", { name: "Equation" });
    await expect(equation.locator("math")).toBeVisible();
    await equation.press("ArrowRight");
    await expect.poll(() => equation.evaluate((region) => region.scrollLeft)).toBeGreaterThan(0);
    await expect(equationSlide).toBeVisible();

    const resultsSlide = await openSlide(page, 6, path);
    await checkPhoneFrame(resultsSlide);
    const table = resultsSlide.getByRole("table");
    for (const name of [/Success rate \(%\).*Higher is better/, /Trials.*No preferred direction/]) {
      await expect(table.getByRole("columnheader", { name })).toBeVisible();
    }
    await expect(table.getByRole("rowheader", { name: /Delta 0/ }).getByText("0", { exact: true })).toBeVisible();

    const results = resultsSlide.getByRole("region", { name: "Results table" });
    await results.scrollIntoViewIfNeeded();
    const bounds = await results.boundingBox();
    assert.ok(bounds);
    const y = Math.round(bounds.y + bounds.height / 2);
    const right = Math.round(bounds.x + bounds.width - 20);
    const touch = await page.context().newCDPSession(page);
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: right, y }] });
    for (const offset of [40, 90, 160]) {
      await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: right - offset, y }] });
    }
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect.poll(() => results.evaluate((region) => region.scrollLeft)).toBeGreaterThan(0);
    await expect(resultsSlide).toBeVisible();
  }, { hasTouch: true, isMobile: true, viewport: { width: 320, height: 640 } });
});

/** @param {import('playwright').Locator} slide */
async function checkPhoneFrame(slide) {
  await expectBrowserState(async () => {
    const frame = await slide.boundingBox();
    assert.ok(frame && frame.width <= 320);
    assert.ok(Math.abs(frame.width / frame.height - 0.8) < 0.01);
    assert.ok(await slide.evaluate((panel) => panel.scrollWidth === panel.clientWidth),
      "wide content should not need to scroll the entire slide sideways");
    assert.ok(await slide.page().evaluate(() => document.documentElement.scrollWidth === document.documentElement.clientWidth),
      "the page should fit the phone viewport");
  });
}
