import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { test } from "node:test";
import { baseUrl, expect, useLocalApp, visitorUserAgent, visitorWriteHeaders, withBrowserPage } from "./local-app.js";

useLocalApp({ seed: seedPapers });

const samplePaper = "2612.00001";
const paperPath = `/p/${samplePaper}`;
const paperTitle = "Selective Caching for Repeated Requests";
const firstPaper = "hep-th/9901001";
const secondPaper = "2612.00002";
const unpublishedPaper = "2612.00003";

/** @param {string} directory */
function seedPapers(directory) {
  const fixtures = `WITH fixtures(id, title, state) AS (VALUES
    ('${firstPaper}', 'A published paper', 'published'),
    ('${secondPaper}', 'Another published paper', 'published'),
    ('${unpublishedPaper}', 'An unpublished paper', 'unpublished')
  )`;
  execFileSync(process.execPath, [
    "node_modules/wrangler/bin/wrangler.js", "d1", "execute", "DB", "--config", "web/wrangler.jsonc",
    "--local", "--persist-to", directory, "--command", `
      ${fixtures}
      INSERT INTO papers (arxiv_id, title) SELECT id, title FROM fixtures;

      ${fixtures}
      INSERT INTO decks (arxiv_id, paper_version, content, state, evidence, cost_usd_micros)
      SELECT id, paper_version, json_set(seed.content, '$.arxivId', id, '$.slides[0].originalTitle', fixtures.title),
        fixtures.state, '[]', 0
      FROM fixtures CROSS JOIN decks AS seed WHERE seed.arxiv_id = '${samplePaper}';
    `,
  ], { env: { ...process.env, WRANGLER_LOG_PATH: join(directory, "fixtures.log"), WRANGLER_SEND_METRICS: "false" } });
}

/** @param {string} arxivId */
function shareEndpoint(arxivId) {
  return `${baseUrl}/api/papers/${encodeURIComponent(arxivId)}/share`;
}

test("the Share sheet copies the current slide from a Feed card and the link previews that slide", async () => {
  await withBrowserPage(async (page) => {
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: baseUrl });
    await page.goto(`${baseUrl}/?tab=fresh`);
    const card = page.getByRole("article", { name: paperTitle });
    await card.getByRole("button", { name: "Next slide" }).click();
    await expect(card.getByText("Slide 2 of 8", { exact: true })).toBeVisible();

    const share = card.getByRole("button", { name: "Share", exact: true });
    await share.click();
    const sheet = page.getByRole("dialog", { name: "Share" });
    await expect(sheet.getByText("Slide 2 of 8. Links open on this slide.")).toBeVisible();
    await expect(sheet.getByRole("heading")).toHaveCSS("font-size", "21px");
    const copy = sheet.getByRole("button", { name: "Copy link to this slide" });
    await expect(copy).toHaveCSS("min-height", "56px");
    await expect(copy).toHaveCSS("padding-inline-start", "10px");
    await expect(copy.locator("svg")).toHaveCSS("width", "20px");
    const [recorded] = await Promise.all([page.waitForResponse(shareEndpoint(samplePaper)), copy.click()]);
    await expect(card.getByRole("status").getByText("Slide link copied.")).toBeVisible();
    assert.equal(recorded.request().method(), "POST");
    assert.equal(recorded.status(), 200);
    const address = `${baseUrl}${paperPath}/2`;
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(address);

    await page.goto(await page.evaluate(() => navigator.clipboard.readText()));
    await expect(page.getByRole("heading", { name: paperTitle, level: 1 })).toBeVisible();
    await expect(page.getByText("Slide 2 of 8", { exact: true })).toBeVisible();
    await expect(page.locator('head meta[property="og:image:alt"]')).toHaveAttribute("content", "What gets kept?");
    const metadata = page.locator('head meta[property="og:image"]');
    await expect(metadata).toHaveAttribute("content", /^http:\/\/[^/]+\/api\/og\/2612\.00001\/2\?v=/);
    const image = await metadata.getAttribute("content");
    assert.ok(image);
    assert.equal(new globalThis.URL(image).origin, baseUrl);

    const preview = await fetch(image);
    assert.equal(preview.status, 200);
    assert.equal(preview.headers.get("content-type"), "image/png");
    await preview.arrayBuffer();
  }, { userAgent: visitorUserAgent });
});

test("the device share sheet receives the current slide and only completed shares are counted", async () => {
  await withBrowserPage(async (page) => {
    /** @type {ShareData[]} */
    const shares = [];
    let canceled = false;
    await page.exposeFunction("offerShareSheet", (/** @type {ShareData} */ data) => {
      shares.push(data);
      return !canceled;
    });
    // Headless Chromium has no OS share sheet. Replace only that platform boundary.
    await page.addInitScript(() => {
      const device = /** @type {typeof globalThis & { offerShareSheet(data: ShareData): Promise<boolean> }} */ (globalThis);
      Object.defineProperty(navigator, "share", {
        value: async (/** @type {ShareData} */ data) => {
          if (!navigator.userActivation.isActive) throw new Error("Sharing needs a user gesture.");
          if (!await device.offerShareSheet(data)) throw new globalThis.DOMException("Canceled", "AbortError");
        },
      });
    });

    /** @type {string[]} */
    const recordedMethods = [];
    const endpoint = shareEndpoint(samplePaper);
    page.on("request", (request) => {
      if (request.url() === endpoint) recordedMethods.push(request.method());
    });

    const address = `${baseUrl}${paperPath}/6`;
    await page.goto(address);
    await expect(page.getByText("Slide 6 of 8", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Share", exact: true }).tap();
    const share = page.getByRole("dialog", { name: "Share" }).getByRole("button", { name: "Share to an app" });
    const [recorded] = await Promise.all([page.waitForResponse(endpoint), share.tap()]);
    await expect(page.getByRole("status").getByText("Slide shared.")).toBeVisible();
    assert.equal(recorded.status(), 200);
    assert.deepEqual(shares, [{ title: paperTitle, url: address }]);

    canceled = true;
    await share.tap();
    await expect(page.getByRole("status").getByText("Sharing canceled.")).toBeVisible();
    assert.deepEqual(recordedMethods, ["POST"]);
  }, { userAgent: visitorUserAgent, hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
});

test("concurrent shares add to one published paper's count and leave other papers' counts separate", async () => {
  const profile = await fetch(`${baseUrl}/api/me`);
  const [cookie] = profile.headers.getSetCookie();
  assert.ok(cookie);
  const headers = visitorWriteHeaders(cookie.split(";")[0]);
  const recordShare = (/** @type {string} */ paper, writeHeaders = headers) =>
    fetch(shareEndpoint(paper), { method: "POST", headers: writeHeaders });

  const counts = [];
  for (const response of await Promise.all([recordShare(firstPaper), recordShare(firstPaper)])) {
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    counts.push((await response.json()).count);
  }
  assert.deepEqual(counts.sort(), [1, 2]);
  assert.deepEqual(await (await recordShare(secondPaper)).json(), { count: 1 });
  assert.equal((await recordShare(unpublishedPaper)).status, 404);
  assert.equal((await recordShare(firstPaper, { ...headers, "sec-fetch-site": "cross-site" })).status, 403);
  assert.deepEqual(await (await recordShare(firstPaper)).json(), { count: 3 });
});
