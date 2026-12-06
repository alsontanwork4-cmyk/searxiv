import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { test } from "node:test";
import illustrationDeck from "../../contract/samples/valid-illustration.json" with { type: "json" };
import { baseUrl, useLocalApp, withBrowserPage } from "./local-app.js";

const headline = "Cache less and still reuse work";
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
  return page.getByRole("region", { name: "Selective Caching for Repeated Requests" }).filter({
    has: page.getByRole("link", { name: "arXiv:2612.00001", exact: true }),
  });
}

test("the feed and paper show a carousel cover with the paper details and credit", async () => {
  await withBrowserPage(async (page) => {
    for (const path of ["/", "/p/2612.00001"]) {
      await page.goto(`${baseUrl}${path}`);
      const deck = sampleCarousel(page);
      assert.ok(await deck.isVisible(), path);
      assert.equal(await deck.getAttribute("aria-roledescription"), "carousel");
      assert.ok(await deck.getByRole("heading", { name: headline }).isVisible());
      for (const field of [
        "Efficient inference", "25%", "lower median latency", "Selective Caching for Repeated Requests",
        "The Example Research Group", "2026-12-01", "Example Lab", "Preprint",
      ]) {
        assert.ok(await deck.getByText(field, { exact: true }).first().isVisible(), field);
      }
      assert.equal(await deck.getByRole("link", { name: "arXiv:2612.00001" }).getAttribute("href"),
        "https://arxiv.org/abs/2612.00001");
    }
  });
});

test("named arrow buttons move one slide at a time and update reading progress", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/`);
    const deck = sampleCarousel(page);
    const previous = deck.getByRole("button", { name: "Previous slide" });
    const next = deck.getByRole("button", { name: "Next slide" });
    const progress = deck.getByRole("progressbar", { name: "Deck progress" });
    assert.ok(await previous.isVisible());
    assert.ok(await previous.isDisabled());
    assert.ok(await deck.getByText("Slide 1 of 8", { exact: true }).isVisible());
    assert.equal(await progress.getAttribute("value"), "1");
    assert.equal(await progress.getAttribute("max"), "8");

    await next.click();
    assert.ok(await deck.getByRole("group", { name: "2 of 8" }).isVisible());
    assert.equal(await deck.getByRole("heading", { name: headline }).count(), 0);
    assert.ok(await deck.getByText("Slide 2 of 8", { exact: true }).isVisible());
    assert.equal(await progress.getAttribute("value"), "2");
    await previous.click();
    assert.ok(await deck.getByRole("heading", { name: headline }).isVisible());

    for (let step = 1; step < 8; step++) await next.click();
    assert.ok(await next.isDisabled());
    assert.ok(await deck.getByText("Slide 8 of 8", { exact: true }).isVisible());
    assert.equal(await progress.getAttribute("value"), "8");
  });
});

test("a reader can navigate both ways with the left and right arrow keys", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/p/2612.00001`);
    await page.keyboard.press("ArrowRight");
    assert.ok(await page.getByRole("group", { name: "2 of 8" }).isVisible());

    const next = page.getByRole("button", { name: "Next slide" });
    await next.press("ArrowLeft");
    assert.ok(await page.getByRole("heading", { name: headline }).isVisible());
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Next slide");
  });
});

test("a slide keeps its 4:5 frame and text proportions as the viewport narrows", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/p/2612.00001`);
    const slide = page.getByRole("group", { name: "1 of 8" });
    const title = slide.getByRole("heading", { name: headline });
    const desktop = await slide.boundingBox();
    const desktopText = await title.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));

    await page.setViewportSize({ width: 320, height: 640 });
    const phone = await slide.boundingBox();
    const phoneText = await title.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));

    assert.ok(desktop && phone);
    assert.ok(phone.width < desktop.width && phone.width <= 320);
    for (const frame of [desktop, phone]) assert.ok(Math.abs(frame.width / frame.height - 0.8) < 0.01);
    assert.ok(phoneText < desktopText);
    assert.ok(Math.abs(phoneText / phone.width - desktopText / desktop.width) < 0.001);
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
    assert.ok(await page.getByRole("group", { name: "2 of 8" }).isVisible());
    await swipe(85, 285);
    assert.ok(await page.getByRole("group", { name: "1 of 8" }).isVisible());
  }, { hasTouch: true, isMobile: true, viewport: { width: 375, height: 667 } });
});

test("slide changes respect the reader's reduced-motion preference", async () => {
  await withBrowserPage(async (page) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`${baseUrl}/p/2612.00001`);
    await page.keyboard.press("ArrowRight");
    const second = page.getByRole("group", { name: "2 of 8" });
    assert.ok(await second.isVisible());
    assert.equal(await second.evaluate((slide) => slide.getAnimations({ subtree: true }).length), 0);

    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.keyboard.press("ArrowRight");
    const third = page.getByRole("group", { name: "3 of 8" });
    assert.ok(await third.isVisible());
    assert.notEqual(await third.evaluate((slide) => getComputedStyle(slide).animationName), "none");
  });
});

/** @param {import('playwright').Page} page @param {number} number */
async function openSlide(page, number) {
  await page.goto(`${baseUrl}/p/2612.00001`);
  for (let current = 1; current < number; current++) await page.keyboard.press("ArrowRight");
  return page.getByRole("group", { name: `${number} of 8` });
}

test("the before-and-after slide shows both sides and the takeaway", async () => {
  await withBrowserPage(async (page) => {
    const slide = await openSlide(page, 2);
    assert.ok(await slide.getByRole("heading", { name: "What gets kept?" }).isVisible());
    for (const field of [
      "Before", "Keep every result until the cache is full.", "After",
      "Keep results that are most likely to be reused.", "Repeated requests benefit most.",
    ]) {
      assert.ok(await slide.getByText(field, { exact: true }).isVisible(), field);
    }
  });
});

test("the steps slide shows the title and body of each step in order", async () => {
  await withBrowserPage(async (page) => {
    const slide = await openSlide(page, 4);
    assert.ok(await slide.getByRole("heading", { name: "How selective caching works" }).isVisible());
    const steps = slide.getByRole("listitem");
    assert.equal(await steps.count(), 3);
    for (const [index, [title, body]] of [
      ["Look up", "Check for a matching request."],
      ["Compute", "Run the model when the request is new."],
      ["Keep", "Retain results with the highest scores."],
    ].entries()) {
      assert.ok(await steps.nth(index).getByRole("heading", { name: title }).isVisible());
      assert.ok(await steps.nth(index).getByText(body, { exact: true }).isVisible());
    }
  });
});

test("the limitations slide shows the caveat and when the method works best", async () => {
  await withBrowserPage(async (page) => {
    const slide = await openSlide(page, 7);
    assert.ok(await slide.getByRole("heading", { name: "Where it might fail" }).isVisible());
    assert.ok(await slide.getByRole("heading", { name: "Changing workloads" }).isVisible());
    assert.ok(await slide.getByText("Past frequency can stop predicting reuse.", { exact: true }).isVisible());
    assert.ok(await slide.getByText("Requests repeat over time.", { exact: true }).isVisible());
  });
});

const bibtex = "@misc{selective-cache, title={Selective Caching for Repeated Requests}, year={2026}}";

test("the outro shows takeaways, the BibTeX entry and each provided link", async () => {
  await withBrowserPage(async (page) => {
    const slide = await openSlide(page, 8);
    assert.ok(await slide.getByText("Selective retention helps when requests repeat.", { exact: true }).isVisible());
    assert.ok(await slide.getByText(bibtex, { exact: true }).isVisible());
    for (const [name, href] of [
      ["Read the PDF", "https://arxiv.org/pdf/2612.00001v2"],
      ["arXiv page", "https://arxiv.org/abs/2612.00001v2"],
      ["Code", "https://example.org/cache/code"],
      ["Project", "https://example.org/cache"],
      ["Model", "https://example.org/cache/model"],
    ]) {
      const link = slide.getByRole("link", { name, exact: true });
      assert.ok(await link.isVisible(), name);
      assert.equal(await link.getAttribute("href"), href);
    }
  });
});

test("a reader can copy the BibTeX entry from the outro", async () => {
  await withBrowserPage(async (page) => {
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: baseUrl });
    const slide = await openSlide(page, 8);
    const copy = slide.getByRole("button", { name: "Copy BibTeX" });
    assert.ok(await copy.isVisible());
    await copy.click();
    await slide.getByRole("status").getByText("BibTeX copied.").waitFor();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), bibtex);
  });
});

test("an unknown slide type has a readable fallback and the deck continues to the outro", async () => {
  await withBrowserPage(async (page) => {
    const response = await page.goto(`${baseUrl}/p/${paperWithUnknownSlide}`);
    assert.equal(response?.status(), 200);
    await page.keyboard.press("ArrowRight");
    const fallback = page.getByRole("group", { name: "2 of 4" });
    assert.ok(await fallback.getByRole("heading", { name: "Slide unavailable" }).isVisible());
    assert.equal(await fallback.getByText("Unrecognized slide content").count(), 0);

    await page.keyboard.press("ArrowRight");
    assert.ok(await page.getByRole("heading", { name: "Where it might fail" }).isVisible());
    await page.keyboard.press("ArrowRight");
    const outro = page.getByRole("group", { name: "4 of 4" });
    assert.ok(await outro.getByRole("link", { name: "Read the PDF" }).isVisible());
    assert.equal(await outro.getByRole("link", { name: "Code", exact: true }).count(), 0);
  });
});
