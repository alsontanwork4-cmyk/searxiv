import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import sample from "../../contract/samples/valid-all-slide-types.json" with { type: "json" };
import { startGoogleApp } from "./fixtures/google.js";
import { expect, expectBrowserState, visitorUserAgent, withBrowserPage } from "./local-app.js";

const paper = "2612.00001";
/** @type {Awaited<ReturnType<typeof startGoogleApp>>} */
let app;
const reviewerEmail = "reviewer@example.invalid";
const pipelineToken = "review-fixture-token";
const ownerSecret = "owner-usage-design-fixture";
const reviewId = "2612.06101";
const reviewTitle = "Checking a Selective Cache";
const reviewPassage = "Median latency dropped by 25% in the replay workload.";
const reviewEvidence = [
  { path: "/slides/0/heroStat/value", value: "25%", status: "supported", passage: reviewPassage },
  { path: "/slides/5/rows/0/values/0", value: 40, passage: "Across 140 requests, the baseline latency was 40 ms." },
];
before(async () => {
  app = await startGoogleApp({ REVIEWER_EMAIL_ALLOWLIST: reviewerEmail, PIPELINE_INGEST_TOKEN: pipelineToken,
    OWNER_ACCESS_SECRET: ownerSecret });
});
after(async () => { await app?.close(); });

test("guest sign-in uses the themed sheet and Not now returns focus to Save", async () => {
  await withBrowserPage(async (page) => {
    for (const colorScheme of /** @type {const} */ (["light", "dark"])) {
      await page.emulateMedia({ colorScheme });
      await page.goto(`${app.origin}/p/${paper}`);
      const save = page.getByRole("button", { name: "Save paper", exact: true });
      await save.click();
      const sheet = page.getByRole("dialog", { name: "Sign in to save" });
      await expect(sheet).toHaveCSS("background-color", colorScheme === "light" ? "rgb(255, 255, 255)" : "rgb(31, 34, 39)");
      const title = sheet.getByRole("heading");
      await expect(title).toHaveCSS("font-family", /^Besley,/);
      await expect(title).toHaveCSS("font-size", "21px");
      const proceed = sheet.getByRole("button", { name: "Continue with Google" });
      await expect(proceed).toHaveCSS("background-color", colorScheme === "light" ? "rgb(20, 22, 26)" : "rgb(242, 243, 245)");
      const dismiss = sheet.getByRole("button", { name: "Not now" });
      await expect(dismiss).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await expectBrowserState(async () => {
        const [bounds, primary, secondary] = await Promise.all([sheet.boundingBox(), proceed.boundingBox(), dismiss.boundingBox()]);
        assert.ok(bounds && primary && secondary);
        assert.equal(bounds.y + bounds.height, 844);
        assert.deepEqual([primary.width, primary.height, secondary.width, secondary.height], [350, 44, 350, 44]);
      });
      await dismiss.click();
      await expect(sheet).toBeHidden();
      await expect(save).toBeFocused();
    }
  }, { viewport: { width: 390, height: 844 } });
});

test("Share describes the two download formats and shows the guest sign-in requirement", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${app.origin}/p/${paper}/4`);
    await page.getByRole("button", { name: "Share", exact: true }).click();
    const sheet = page.getByRole("dialog", { name: "Share" });
    await expect(sheet.getByText("Slide 4 of 8. Links open on this slide.")).toBeVisible();
    const slide = sheet.getByRole("button", { name: "Download this slide", exact: true });
    const deck = sheet.getByRole("button", { name: "Download the whole deck", exact: true });
    await expect(slide.getByText("1080 × 1350 PNG, sized for social feeds")).toHaveCSS("font-size", "13px");
    await expect(deck.getByText("8 PNGs in a ZIP")).toBeVisible();
    for (const row of [slide, deck]) {
      await expect(row.getByText("Sign in first")).toHaveCSS("font-size", "12px");
      await expect(row).toHaveCSS("min-block-size", "56px");
    }
    const [response] = await Promise.all([
      page.waitForResponse(`${app.origin}/api/papers/${paper}/download/4`),
      slide.click(),
    ]);
    assert.equal(response.status(), 401);
    await expect(page.getByRole("dialog", { name: "Sign in to download" })).toBeVisible();
  }, { viewport: { width: 390, height: 844 }, colorScheme: "dark" });
});

test("the Reading List and named collections preview the figures of their own saved decks", async () => {
  await withBrowserPage(async (page) => {
    await app.followGoogleInBrowser(page, "collection-mosaic");
    await page.goto(`${app.origin}/settings`);
    await page.getByRole("button", { name: "Continue with Google" }).click();
    await expect(page.getByText("Signed in with Google.", { exact: true })).toBeVisible();
    const headers = { origin: app.origin, "sec-fetch-site": "same-origin", "user-agent": visitorUserAgent };
    const collections = `${app.origin}/api/library/collections`;
    const created = await page.request.post(collections, { headers, data: { name: "Cache designs" } });
    assert.equal(created.status(), 201);
    const { id } = await created.json();
    assert.equal((await page.request.put(`${collections}/${id}/papers/${paper}`, { headers })).status(), 204);
    assert.equal((await page.request.put(`${app.origin}/api/library/saves/${paper}`, { headers })).status(), 204);

    await page.goto(`${app.origin}/library?tab=collections`);
    const panel = page.getByRole("tabpanel", { name: "Collections" });
    const named = panel.getByRole("link", { name: "Cache designs" });
    const readingList = panel.getByRole("link", { name: "Reading List" });
    const figure = "A request checks the cache before it returns a result";
    for (const tile of [named, readingList]) {
      await expect(tile.getByRole("img", { name: figure })).toBeVisible();
      await expect(tile.getByText("1 paper", { exact: true })).toBeVisible();
    }
    await expect(panel.getByRole("button", { name: "New collection" })).toHaveCSS("border-top-style", "dashed");
    await named.click();
    await expect(panel.getByRole("link", { name: "Selective Caching for Repeated Requests" })).toBeVisible();
    await panel.getByRole("button", { name: /^Remove / }).click();
    await expect(panel.getByText("No papers in this collection yet.")).toBeVisible();
    await panel.getByRole("link", { name: "All collections" }).click();
    await expect(named.getByRole("img", { name: figure })).toHaveCount(0);
    await expect(readingList.getByRole("img", { name: figure })).toBeVisible();
  }, { colorScheme: "dark", userAgent: visitorUserAgent, viewport: { width: 1440, height: 900 } });
});

test("the finished session shows the weekly saved list with the paper title and topic mark", async () => {
  await withBrowserPage(async (page) => {
    await app.followGoogleInBrowser(page, "weekly-saved-reader");
    await page.goto(`${app.origin}/settings`);
    await page.getByRole("button", { name: "Continue with Google" }).click();
    await expect(page.getByText("Signed in with Google.", { exact: true })).toBeVisible();
    const headers = { origin: app.origin, "sec-fetch-site": "same-origin", "user-agent": visitorUserAgent };
    assert.equal((await page.request.put(`${app.origin}/api/library/saves/${paper}`, { headers })).status(), 204);
    assert.equal((await page.request.post(`${app.origin}/api/telemetry/reading/${paper}`, {
      headers, data: { paperVersion: 2, slide: 8 },
    })).status(), 204);

    await page.goto(`${app.origin}/?session=2026-12-01`);
    const ranking = page.getByRole("region", { name: "Most saved this week" });
    await page.getByRole("link", { name: "Read this week's most saved" }).click();
    await expect(page.getByRole("heading", { name: "Most saved this week" })).toBeFocused();
    const ranked = ranking.getByRole("link").first();
    const title = ranked.getByText("Selective Caching for Repeated Requests");
    await expect(title).toHaveCSS("font-family", /^Besley,/);
    await expect(title).toHaveCSS("font-size", "16px");
    await expect(ranked.getByRole("img", { name: "Efficient inference" })).toHaveCSS("background-color", "rgb(205, 224, 74)");
    await expect(ranked.getByText("The Example Research Group · 8 slides, 2 min")).toBeVisible();
    await ranked.click();
    await expect(page).toHaveURL(`${app.origin}/p/${paper}`);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${app.origin}/library?tab=collections`);
    await expect(page.getByRole("complementary").getByRole("region", { name: "Most saved this week" })
      .getByRole("link", { name: /Selective Caching for Repeated Requests/ })).toHaveAttribute("href", `/p/${paper}`);
    await page.goto(`${app.origin}/?session=2026-12-01&board=${paper}`);
    await expect(page.getByRole("complementary").getByRole("region", { name: "Most saved this week" })
      .getByText("Efficient inference, 8 slides")).toBeVisible();
  }, { colorScheme: "dark", userAgent: visitorUserAgent, viewport: { width: 390, height: 844 } });
});

/** @param {import("playwright").Page} page */
async function signInReviewer(page) {
  const headers = { origin: app.origin, "sec-fetch-site": "same-origin" };
  assert.equal((await page.request.get(`${app.origin}/api/me`)).status(), 200);
  const start = await page.request.post(`${app.origin}/auth/google`, { headers, maxRedirects: 0 });
  assert.equal(start.status(), 303);
  const callback = app.authorize(start.headers().location, {
    claims: { sub: "review-design", email: reviewerEmail, email_verified: true },
  });
  assert.equal((await page.request.get(callback.href, { maxRedirects: 0 })).status(), 303);
}

async function submitReviewDeck() {
  const deck = { ...sample, arxivId: reviewId,
    slides: [{ ...sample.slides[0], originalTitle: reviewTitle }, ...sample.slides.slice(1)] };
  const response = await fetch(`${app.origin}/api/ingest/decks`, {
    method: "POST", headers: { authorization: `Bearer ${pipelineToken}`, "content-type": "application/json" },
    body: JSON.stringify({
      deck, evidence: reviewEvidence, costUsdMicros: 440_000,
      paperMetadata: { primaryTopic: "Efficient inference", abstract: "A study of cache behavior on repeated requests." },
    }),
  });
  assert.ok([200, 201].includes(response.status), await response.text());
}

test("the review queue shows automatic checks, slide totals and cost in the private table frame", async () => {
  await submitReviewDeck();
  await withBrowserPage(async (page) => {
    await signInReviewer(page);
    await page.goto(`${app.origin}/review`);
    const heading = page.getByRole("heading", { name: "Review queue" });
    await expect(heading).toHaveCSS("font-family", /^Besley,/);
    await expect(heading).toHaveCSS("font-size", "34px");
    const queue = page.getByRole("table", { name: "Decks awaiting approval" });
    const checks = queue.getByRole("columnheader", { name: "Automatic checks" });
    await expect(checks).toHaveCSS("border-bottom-color", "rgb(20, 22, 26)");
    await expect(checks).toHaveCSS("font-size", "12.5px");
    const row = queue.getByRole("row").filter({ hasText: reviewTitle });
    await expect(row.getByText("All 2 numbers found")).toHaveCSS("color", "rgb(23, 122, 78)");
    await expect(row.getByText("$0.44", { exact: true })).toHaveCSS("font-family", /^"JetBrains Mono",/);
    await row.getByRole("link", { name: reviewTitle }).click();
    await expect(page).toHaveURL(`${app.origin}/review/${reviewId}/2`);
  }, { viewport: { width: 1440, height: 900 }, colorScheme: "light" });
});

test("the reviewer can move between plain slide thumbnails and highlight the selected source passage", async () => {
  await submitReviewDeck();
  await withBrowserPage(async (page) => {
    await signInReviewer(page);
    for (const colorScheme of /** @type {const} */ (["light", "dark"])) {
      await page.emulateMedia({ colorScheme });
      await page.goto(`${app.origin}/review/${reviewId}/2`);
      const preview = page.getByRole("region", { name: "Deck preview" });
      const slides = preview.getByRole("navigation", { name: "Slides" });
      const cover = slides.getByRole("link", { name: "Slide 1", exact: true });
      await expect(cover).toHaveAttribute("aria-current", "step");
      await expect(cover).toHaveCSS("background-color", colorScheme === "light" ? "rgb(255, 255, 255)" : "rgb(31, 34, 39)");
      await expectBrowserState(async () => {
        const box = await cover.boundingBox();
        assert.ok(box && box.width >= 44 && box.height >= 44);
        assert.equal(box.width / box.height, 4 / 5);
      });

      const source = page.getByRole("region", { name: "Paper source" });
      const marked = source.locator("mark");
      await expect(source.getByText(reviewPassage)).toBeVisible();
      await expect(marked).toHaveText("25%");
      await expect(marked).toHaveCSS("background-color", "rgb(255, 210, 31)");
      await expect(marked).toHaveCSS("color", "rgb(20, 22, 26)");

      await slides.getByRole("link", { name: "Slide 6", exact: true }).click();
      const results = preview.getByRole("group", { name: "6 of 8" });
      await expect(results).toBeVisible();
      const resultsTitle = results.getByRole("heading", { name: "Latency on repeated requests" });
      await expect(resultsTitle).toHaveCSS("font-family", /^Besley,/);
      await expectBrowserState(async () => {
        const size = await resultsTitle.evaluate((heading) => Number.parseFloat(getComputedStyle(heading).fontSize));
        assert.ok(Math.abs(size - (33 * 358 / 520)) < 0.01, `slide heading size was ${size}px`);
      });
      const evidence = page.getByRole("list", { name: "Number evidence" });
      const number = evidence.getByRole("link", { name: "40", exact: true });
      await number.click();
      await expect(number).toHaveCSS("background-color", "rgb(255, 210, 31)");
      await expect(marked).toHaveText("40");
      await expect(source.getByText("Across 140 requests, the baseline latency was 40 ms.")).toBeVisible();
      await expectBrowserState(async () => {
        assert.match(await marked.evaluate((value) => value.previousSibling?.textContent ?? ""), /latency was $/);
      });
      await preview.getByRole("button", { name: "Next slide" }).click();
      await expect(slides.getByRole("link", { name: "Slide 7", exact: true })).toHaveAttribute("aria-current", "step");
    }
  }, { viewport: { width: 390, height: 844 } });
});

test("the owner opens usage figures in the operations frame with readable tables in both themes", async () => {
  const path = `${app.origin}/owner/usage`;
  assert.equal((await fetch(path)).status, 401);
  await withBrowserPage(async (page) => {
    await page.goto(path);
    await page.getByLabel("Owner access secret").fill(ownerSecret);
    await page.getByRole("button", { name: "Unlock" }).click();
    const title = page.getByRole("heading", { name: "Usage figures" });
    await expect(title).toHaveCSS("font-family", /^Besley,/);
    const usage = page.getByRole("table", { name: "Daily usage (UTC, last 30 days)" });
    const count = usage.getByRole("cell").first();
    for (const [width, height, size, colorScheme, ink] of /** @type {const} */ ([
      [1440, 900, "34px", "light", "rgb(20, 22, 26)"],
      [390, 844, "30px", "dark", "rgb(242, 243, 245)"],
    ])) {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ colorScheme });
      await expect(title).toHaveCSS("font-size", size);
      await expect(usage.getByRole("columnheader", { name: "Visitors" })).toHaveCSS("border-bottom-color", ink);
      await expect(count).toHaveCSS("font-family", /^"JetBrains Mono",/);
      await expect(count).toHaveCSS("font-size", "12.5px");
      await expectBrowserState(async () => {
        const bounds = await title.boundingBox();
        assert.ok(bounds);
        assert.equal(bounds.x, width === 1440 ? 288 : 16);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      });
    }
    await expect(page.getByRole("table", { name: "Most-opened decks (last 30 days)" })).toBeVisible();
  }, { colorScheme: "light" });
});
