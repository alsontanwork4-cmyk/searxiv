import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { test } from "node:test";
import illustrationDeck from "../../contract/samples/valid-illustration.json" with { type: "json" };
import { baseUrl, expect, expectBrowserState, useLocalApp, withBrowserPage } from "./local-app.js";

const paperTitle = "Selective Caching for Repeated Requests";
const paperWithUnknownSlide = "2611.00001";

useLocalApp({ seed: seedUnknownSlideFixture });

/** @param {string} directory */
function seedUnknownSlideFixture(directory) {
  // A future slide type may already be stored in a published deck.
  const unknownSlide = { type: "future_type", number: 2, heading: "Unrecognized slide content" };
  const content = JSON.stringify({
    ...illustrationDeck,
    slides: illustrationDeck.slides.map((slide) => slide.number === 2 ? unknownSlide : slide),
  }).replaceAll(illustrationDeck.arxivId, paperWithUnknownSlide).replaceAll("'", "''");
  execFileSync(process.execPath, [
    "node_modules/wrangler/bin/wrangler.js", "d1", "execute", "DB", "--config", "web/wrangler.jsonc",
    "--local", "--persist-to", directory, "--command", `
      INSERT INTO papers (arxiv_id, title) VALUES ('${paperWithUnknownSlide}', 'Selective Caching for Repeated Requests');
      INSERT INTO decks (arxiv_id, paper_version, content, state, evidence, cost_usd_micros)
      VALUES ('${paperWithUnknownSlide}', ${illustrationDeck.paperVersion}, '${content}', 'published', '[]', 0);
    `,
  ], {
    env: { ...process.env, WRANGLER_LOG_PATH: join(directory, "fixtures.log"), WRANGLER_SEND_METRICS: "false" },
  });
}

/** @param {import("playwright").Page} page */
function sampleCarousel(page) {
  return page.getByRole("region", { name: "Selective Caching for Repeated Requests", exact: true }).filter({
    has: page.getByText("arXiv 2612.00001", { exact: true }),
  });
}

test("the feed and paper show a carousel cover with the paper details and credit", async () => {
  await withBrowserPage(async (page) => {
    for (const path of ["/", "/p/2612.00001"]) {
      await page.goto(`${baseUrl}${path}`);
      const deck = sampleCarousel(page);
      await expect(deck, path).toBeVisible();
      await expect(deck).toHaveAttribute("aria-roledescription", "carousel");
      await expect(deck.getByRole("heading", { name: paperTitle })).toBeVisible();
      await expect(deck.getByText("The Example Research Group, Example Lab · Preprint", { exact: true })).toBeVisible();
      await expect(deck.getByText("Illustration by searxiv. Not a figure from the paper.", { exact: true })).toBeVisible();
      if (path === "/") await deck.getByLabel("More options", { exact: true }).click();
      await expect(deck.getByRole("link", { name: "arXiv:2612.00001" })).toHaveAttribute("href", "https://arxiv.org/abs/2612.00001");
    }
  });
  const response = await fetch(`${baseUrl}/p/2612.00001/text`);
  assert.equal(response.status, 200);
  const text = await response.text();
  for (const field of ["Efficient inference", "25% lower median latency", "2026-12-01"]) {
    assert.ok(text.includes(field), field);
  }
});

test("named arrow buttons move one slide at a time and update reading progress", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/`);
    const deck = sampleCarousel(page);
    const previous = deck.getByRole("button", { name: "Previous slide" });
    const next = deck.getByRole("button", { name: "Next slide" });
    const progress = deck.getByRole("progressbar", { name: "Deck progress" });
    await expect(previous).toBeVisible();
    await expect(previous).toBeDisabled();
    await expect(deck.getByText("Slide 1 of 8", { exact: true })).toBeVisible();
    await expect(progress).toHaveAttribute("value", "1");
    await expect(progress).toHaveAttribute("max", "8");

    await next.click();
    await expect(deck.getByRole("group", { name: "2 of 8" })).toBeVisible();
    await expect(deck.getByRole("heading", { name: paperTitle })).toHaveCount(0);
    await expect(deck.getByText("Slide 2 of 8", { exact: true })).toBeVisible();
    await expect(progress).toHaveAttribute("value", "2");
    await previous.click();
    await expect(deck.getByRole("heading", { name: paperTitle })).toBeVisible();

    for (let step = 1; step < 8; step++) await next.click();
    await expect(next).toBeDisabled();
    await expect(deck.getByText("Slide 8 of 8", { exact: true })).toBeVisible();
    await expect(progress).toHaveAttribute("value", "8");
  });
});

test("a reader can navigate both ways with the left and right arrow keys", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/p/2612.00001`);
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("group", { name: "2 of 8" })).toBeVisible();

    const next = page.getByRole("button", { name: "Next slide" });
    await next.press("ArrowLeft");
    await expect(sampleCarousel(page).getByRole("heading", { name: paperTitle })).toBeVisible();
    await expect(next.and(page.locator('[aria-label="Next slide"]'))).toBeFocused();
  });
});

test("a slide keeps its 4:5 frame and text proportions as the viewport narrows", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/p/2612.00001`);
    const slide = page.getByRole("group", { name: "1 of 8" });
    const title = slide.getByRole("heading", { name: paperTitle });
    await expect(slide).toBeVisible();
    const desktop = await slide.boundingBox();
    assert.ok(desktop);
    const desktopText = await title.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    assert.ok(Math.abs(desktop.width / desktop.height - 0.8) < 0.01);

    await page.setViewportSize({ width: 320, height: 640 });
    await expectBrowserState(async () => {
      const phone = await slide.boundingBox();
      const phoneText = await title.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
      assert.ok(phone && phone.width < desktop.width && phone.width <= 320);
      assert.ok(Math.abs(phone.width / phone.height - 0.8) < 0.01);
      assert.ok(phoneText < desktopText);
      assert.ok(Math.abs(phoneText / phone.width - desktopText / desktop.width) < 0.001);
    });
  });
});

test("a reader can swipe in both directions on a phone", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/p/2612.00001`);
    const touch = await page.context().newCDPSession(page);
    const slide = page.getByRole("group", { name: "1 of 8" });
    await slide.scrollIntoViewIfNeeded();
    const frame = await slide.boundingBox();
    assert.ok(frame);
    const y = Math.round(frame.y + frame.height / 2);

    /** @param {number} start @param {number} end */
    async function swipe(start, end) {
      await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: start, y }] });
      await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: (start + end) / 2, y }] });
      await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: end, y }] });
      await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    }

    await swipe(285, 85);
    await expect(page.getByRole("group", { name: "2 of 8" })).toBeVisible();
    await swipe(85, 285);
    await expect(page.getByRole("group", { name: "1 of 8" })).toBeVisible();
  }, { hasTouch: true, isMobile: true, viewport: { width: 375, height: 667 } });
});

test("slide changes respect the reader's reduced-motion preference", async () => {
  await withBrowserPage(async (page) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`${baseUrl}/p/2612.00001`);
    await page.keyboard.press("ArrowRight");
    const second = page.getByRole("group", { name: "2 of 8" });
    await expect(second).toBeVisible();
    await expect.poll(() => second.evaluate((slide) => getComputedStyle(slide).animationName)).toBe("none");
    await expect.poll(() => second.evaluate((slide) => slide.getAnimations({ subtree: true }).length)).toBe(0);

    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.keyboard.press("ArrowRight");
    const third = page.getByRole("group", { name: "3 of 8" });
    await expect(third).toBeVisible();
    await expect.poll(() => third.evaluate((slide) => getComputedStyle(slide).animationName)).not.toBe("none");
  });
});

/** @param {import('playwright').Page} page @param {number} number */
async function openSlide(page, number) {
  await page.goto(`${baseUrl}/p/2612.00001`);
  for (let current = 1; current < number; current++) {
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("group", { name: `${current + 1} of 8` })).toBeVisible();
  }
  return page.getByRole("group", { name: `${number} of 8` });
}

test("the before-and-after slide shows both sides and the takeaway", async () => {
  await withBrowserPage(async (page) => {
    const slide = await openSlide(page, 2);
    await expect(slide.getByRole("heading", { name: "What gets kept?" })).toBeVisible();
    for (const field of [
      "Before", "Keep every result until the cache is full.", "After",
      "Keep results that are most likely to be reused.", "Repeated requests benefit most.",
    ]) {
      await expect(slide.getByText(field, { exact: true }), field).toBeVisible();
    }
  });
});

test("the steps slide shows the title and body of each step in order", async () => {
  await withBrowserPage(async (page) => {
    const slide = await openSlide(page, 4);
    await expect(slide.getByRole("heading", { name: "How selective caching works" })).toBeVisible();
    const steps = slide.getByRole("listitem");
    await expect(steps).toHaveCount(3);
    for (const [index, [title, body]] of [
      ["Look up", "Check for a matching request."],
      ["Compute", "Run the model when the request is new."],
      ["Keep", "Retain results with the highest scores."],
    ].entries()) {
      await expect(steps.nth(index).getByRole("heading", { name: title })).toBeVisible();
      await expect(steps.nth(index).getByText(body, { exact: true })).toBeVisible();
    }
  });
});

test("the limitations slide shows the caveat and when the method works best", async () => {
  await withBrowserPage(async (page) => {
    const slide = await openSlide(page, 7);
    await expect(slide.getByRole("heading", { name: "Where it might fail" })).toBeVisible();
    await expect(slide.getByRole("heading", { name: "Changing workloads" })).toBeVisible();
    await expect(slide.getByText("Past frequency can stop predicting reuse.", { exact: true })).toBeVisible();
    await expect(slide.getByText("Requests repeat over time.", { exact: true })).toBeVisible();
  });
});

const bibtex = "@misc{selective-cache, title={Selective Caching for Repeated Requests}, year={2026}}";

test("the outro shows takeaways, the BibTeX entry and each provided link", async () => {
  await withBrowserPage(async (page) => {
    const slide = await openSlide(page, 8);
    await expect(slide.getByText("Selective retention helps when requests repeat.", { exact: true })).toBeVisible();
    await expect(slide.getByText(bibtex, { exact: true })).toBeVisible();
    for (const [name, href] of [
      ["Read the PDF", "https://arxiv.org/pdf/2612.00001v2"],
      ["arXiv page", "https://arxiv.org/abs/2612.00001v2"],
      ["Code", "https://example.org/cache/code"],
      ["Project", "https://example.org/cache"],
      ["Model", "https://example.org/cache/model"],
    ]) {
      const link = slide.getByRole("link", { name, exact: true });
      await expect(link, name).toBeVisible();
      await expect(link).toHaveAttribute("href", href);
    }
  });
});

test("a reader can copy the BibTeX entry from the outro", async () => {
  await withBrowserPage(async (page) => {
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: baseUrl });
    const slide = await openSlide(page, 8);
    const copy = slide.getByRole("button", { name: "Copy BibTeX" });
    await expect(copy).toBeVisible();
    await copy.click();
    await slide.getByRole("status").getByText("BibTeX copied.").waitFor();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(bibtex);
  });
});

test("an unknown slide type has a readable fallback and the deck continues to the outro", async () => {
  await withBrowserPage(async (page) => {
    const response = await page.goto(`${baseUrl}/p/${paperWithUnknownSlide}`);
    assert.equal(response?.status(), 200);
    await page.keyboard.press("ArrowRight");
    const fallback = page.getByRole("group", { name: "2 of 4" });
    await expect(fallback.getByRole("heading", { name: "Slide unavailable" })).toBeVisible();
    await expect(fallback.getByText("Unrecognized slide content")).toHaveCount(0);

    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("heading", { name: "Where it might fail" })).toBeVisible();
    await page.keyboard.press("ArrowRight");
    const outro = page.getByRole("group", { name: "4 of 4" });
    await expect(outro.getByRole("link", { name: "Read the PDF" })).toBeVisible();
    await expect(outro.getByRole("link", { name: "Code", exact: true })).toHaveCount(0);
  });
});
