import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import sample from "../../contract/samples/valid-all-slide-types.json" with { type: "json" };
import { startGoogleApp } from "./fixtures/google.js";
import { expect, withBrowserPage } from "./local-app.js";

test("a stored PNG is private until published and leaves reader access on withdrawal", async (t) => {
  const email = "reviewer@example.com";
  const token = "pipeline-test-token";
  const app = await startGoogleApp({ REVIEWER_EMAIL_ALLOWLIST: email, PIPELINE_INGEST_TOKEN: token });
  t.after(() => app.close());
  const { origin } = app;
  const png = readFileSync("web/public/icons/searxiv-192.png");
  const authorization = `Bearer ${token}`;
  const endpoint = origin + "/api/ingest/figures";
  const headers = { authorization, "content-type": "image/png" };
  assert.equal((await fetch(endpoint, { method: "POST", body: png })).status, 401);
  assert.equal((await fetch(endpoint, { method: "POST", body: "<svg/>", headers: { authorization } })).status, 415);
  const corrupt = Uint8Array.from(png);
  corrupt[50] ^= 1;
  for (const body of ["<svg/>", png.subarray(0, 45), corrupt, new Uint8Array(5_000_000)]) {
    const response = await fetch(endpoint, { method: "POST", body, headers });
    assert.equal(response.status, body.length > 4_194_304 ? 413 : 422);
  }
  const uploaded = await fetch(endpoint, { method: "POST", body: png, headers });
  assert.equal(uploaded.status, 201);
  const { image } = await uploaded.json();
  assert.equal(image, `/figures/${createHash("sha256").update(png).digest("hex")}.png`);
  const url = origin + image;
  assert.equal((await fetch(url)).status, 404);
  const arxivId = "2612.04600";
  const deck = { ...sample, arxivId, slides: sample.slides.map((slide) => {
    if (slide.figure) return { ...slide, figure: { ...slide.figure, image, aspectRatio: 1 } };
    return slide.type === "figure" ? { ...slide, image, aspectRatio: 1 } : slide;
  }) };
  const ingested = await fetch(origin + "/api/ingest/decks", {
    method: "POST", headers: { authorization, "content-type": "application/json" },
    body: JSON.stringify({ deck, evidence: [], costUsdMicros: 0 }),
  });
  assert.equal(ingested.status, 201);
  assert.equal((await fetch(url)).status, 404);
  await withBrowserPage(async (page) => {
    const request = page.request;
    const sameOrigin = { origin, "sec-fetch-site": "same-origin" };
    await request.get(origin + "/api/me");
    const start = await request.post(origin + "/auth/google", { headers: sameOrigin, maxRedirects: 0 });
    const callback = app.authorize(start.headers().location, { claims: { email, email_verified: true } });
    assert.equal((await request.get(callback.href, { maxRedirects: 0 })).status(), 303);
    await page.goto(`${origin}/review/${arxivId}/2`);
    await expect(page.locator(`img[src="${image}"]`).first()).toHaveJSProperty("naturalWidth", 192);
    const api = `${origin}/api/review/decks/${arxivId}/2`;
    assert.equal((await request.post(api + "/approve", { headers: sameOrigin })).status(), 200);
    const published = await fetch(url);
    assert.equal(published.status, 200);
    assert.equal(published.headers.get("cache-control"), "private, max-age=3600, immutable");
    assert.deepEqual(new Uint8Array(await published.arrayBuffer()), new Uint8Array(png));

    const offline = await fetch(`${origin}/offline/decks/${arxivId}`);
    assert.equal(offline.headers.get("X-Searxiv-Deck-Figures"), "[]");
    assert.ok((await offline.text()).includes("data:image/png;base64," + png.toString("base64")));
    for (const path of [`/api/og/${arxivId}/1`, `/api/og/${arxivId}/3`, `/api/papers/${arxivId}/download/1`]) {
      const response = await request.get(origin + path);
      assert.equal(response.status(), 200);
      const yellow = await page.evaluate(async (content) => {
        const image = new globalThis.Image();
        image.src = "data:image/png;base64," + content;
        await image.decode();
        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d");
        if (!context) throw new Error("No canvas.");
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
        return data.some((red, i) => i % 4 === 0 && red > 240 && data[i + 1] > 180 && data[i + 2] < 80);
      }, (await response.body()).toString("base64"));
      assert.ok(yellow, `${path} includes the uploaded yellow artwork`);
    }
    // A complete HTML design is rendered to a PNG before ingest, including the closing slide.
    const visualId = "2612.04601";
    const art = { image, aspectRatio: 0.8, alt: "Rate chart", transcript: "Observed rate 74%", source: { type: "illustration", fullSlide: true } };
    const visual = { ...sample, arxivId: visualId, slides: [
      { ...sample.slides[0], figure: art },
      { type: "figure", number: 2, figureReference: "Table A", ...art },
      { ...sample.slides.at(-1), number: 3, figure: art, figureReference: "Discussion", caveat: "Small sample." },
    ] };
    const receipt = await fetch(origin + "/api/ingest/decks", {
      method: "POST", headers: { authorization, "content-type": "application/json" },
      body: JSON.stringify({ deck: visual, evidence: [], costUsdMicros: 0 }),
    });
    assert.equal(receipt.status, 201);
    await page.goto(`${origin}/review/${visualId}/2?slide=3`);
    await expect(page.locator(".designed-slide > img")).toHaveCount(3);
    await expect(page.locator(".designed-slide summary:visible")).toContainText("AI illustration · Discussion");
    await expect(page.getByRole("link", { name: "Read the PDF" })).toBeVisible();
    await expect(page.locator("[data-review-edit]")).toHaveCount(0);
    const visualApi = `${origin}/api/review/decks/${visualId}/2`;
    assert.equal((await request.post(visualApi + "/approve", { headers: sameOrigin })).status(), 200);
    const download = await request.get(`${origin}/api/papers/${visualId}/download/3`);
    assert.equal(download.status(), 200);
    const portrait = await download.body();
    assert.equal(portrait.readUInt32BE(16), 1080);
    assert.equal(portrait.readUInt32BE(20), 1350);
    const snapshot = await (await fetch(`${origin}/offline/decks/${visualId}`)).text();
    assert.equal(snapshot.split("data:image/png;base64," + png.toString("base64")).length, 4);
    assert.equal((await request.post(visualApi + "/unpublish", { headers: sameOrigin, data: { note: "Retire sample." } })).status(), 200);
    assert.equal((await request.post(api + "/unpublish", { headers: sameOrigin, data: { note: "Recheck." } })).status(), 200);
    assert.equal((await fetch(url)).status, 404);
    assert.equal((await request.get(url)).status(), 200);
  });
});
