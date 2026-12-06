import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { test } from "node:test";
import { baseUrl, expect, useLocalApp, withBrowserPage } from "./local-app.js";

const restartLocalApp = useLocalApp();

/** @param {string} document */
function previewAddress(document) {
  const image = document.match(/<meta property="og:image" content="([^"]+)">/)?.[1];
  assert.ok(image, "The paper page has a preview image");
  return image;
}

/** @param {string} directory @param {string} command */
function setDeckFixture(directory, command) {
  // Reviewer actions have their own issue. Set up those states between Worker runs.
  execFileSync(process.execPath, [
    "node_modules/wrangler/bin/wrangler.js", "d1", "execute", "DB", "--config", "web/wrangler.jsonc",
    "--local", "--persist-to", directory, "--command", command,
  ], {
    env: { ...process.env, WRANGLER_LOG_PATH: join(directory, "preview-fixtures.log"), WRANGLER_SEND_METRICS: "false" },
  });
}

test("paper and slide links name their own preview images in Open Graph metadata", async () => {
  for (const [path, number, title] of [
    ["/p/2612.00001", 1, "Cache less and still reuse work"],
    ["/p/2612.00001/6", 6, "Latency on repeated requests"],
  ]) {
    const response = await fetch(baseUrl + path);
    assert.equal(response.status, 200);
    const document = await response.text();
    const address = new globalThis.URL(previewAddress(document));
    assert.equal(address.origin, baseUrl);
    assert.equal(address.pathname, `/api/og/2612.00001/${number}`);
    assert.ok(document.includes(`<meta property="og:url" content="${baseUrl + path}">`));
    assert.ok(document.includes(`<meta property="og:title" content="${title}">`));
    assert.ok(document.includes(`<meta property="og:image:alt" content="${title}">`));
  }
});

test("a crawler can open distinct PNG previews for the cover and a slide", async () => {
  await withBrowserPage(async (page) => {
    const images = [];
    for (const path of ["/p/2612.00001", "/p/2612.00001/6"]) {
      await page.goto(baseUrl + path);
      const metadata = page.locator('head meta[property="og:image"]');
      await expect(metadata).toHaveAttribute("content", /^http:\/\//);
      const image = await metadata.getAttribute("content");
      assert.ok(image);

      const response = await page.goto(image);
      assert.equal(response?.status(), 200);
      assert.equal(await response?.headerValue("content-type"), "image/png");
      const preview = page.getByRole("img");
      await expect(preview).toBeVisible();
      await expect(preview).toHaveJSProperty("naturalWidth", 1200);
      await expect(preview).toHaveJSProperty("naturalHeight", 630);
      images.push(await response?.body());
    }
    assert.notDeepEqual(images[0], images[1]);
  });
});

test("a figure slide preview includes the published figure", async () => {
  await withBrowserPage(async (page) => {
    const response = await page.goto(baseUrl + "/api/og/2612.00001/3");
    assert.equal(response?.status(), 200);
    const figure = page.getByRole("img");
    await expect(figure).toHaveJSProperty("naturalWidth", 1200);
    // The sample figure uses #f2f2f2 boxes with #222 labels and #333 outlines.
    const pixels = await figure.evaluate((element) => {
      if (!(element instanceof globalThis.HTMLImageElement)) throw new Error("Expected a PNG preview.");
      const canvas = document.createElement("canvas");
      canvas.width = element.naturalWidth;
      canvas.height = element.naturalHeight;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Could not open a canvas.");
      context.drawImage(element, 0, 0);
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
      let fill = 0;
      let labels = 0;
      for (let row = 0; row < canvas.height; row += 1) {
        let rowFill = 0;
        let rowLabels = 0;
        for (let col = 0; col < canvas.width; col += 1) {
          const index = (row * canvas.width + col) * 4;
          if (data[index] !== data[index + 1] || data[index] !== data[index + 2]) continue;
          if (data[index] === 242) rowFill += 1;
          if (data[index] >= 34 && data[index] < 51) rowLabels += 1;
        }
        fill += rowFill;
        if (rowFill > 70) labels += rowLabels;
      }
      return { fill, labels };
    });
    assert.ok(pixels.fill > 5_000, "The preview includes the figure's four boxes");
    assert.ok(pixels.labels > 20, `The preview includes the labels inside the boxes (found ${pixels.labels} pixels)`);
  });
});

test("concurrent requests render one preview and later requests use storage across restarts", async () => {
  const path = "/api/og/2612.00001/4";
  const responses = await Promise.all(Array.from({ length: 4 }, () => fetch(baseUrl + path)));
  assert.deepEqual(responses.map(({ status }) => status), [200, 200, 200, 200]);
  assert.deepEqual(responses.map((response) => response.headers.get("cache-status")).sort(), [
    "searxiv; fwd=uri-miss; stored", "searxiv; hit", "searxiv; hit", "searxiv; hit",
  ]);
  const images = await Promise.all(responses.map((response) => response.arrayBuffer()));
  for (const image of images) assert.deepEqual(image, images[0]);

  await restartLocalApp(undefined);
  const stored = await fetch(baseUrl + path);
  assert.equal(stored.status, 200);
  assert.equal(stored.headers.get("cache-status"), "searxiv; hit");
  assert.deepEqual(await stored.arrayBuffer(), images[0]);
});

test("editing a published deck replaces its preview and changes the advertised image URL", async () => {
  const paper = baseUrl + "/p/2612.00001";
  const oldUrl = previewAddress(await (await fetch(paper)).text());
  const original = await fetch(oldUrl);
  assert.equal(original.status, 200);
  const oldImage = await original.arrayBuffer();

  await restartLocalApp((directory) => setDeckFixture(directory, `
    UPDATE decks SET content = json_set(content, '$.slides[0].headline', 'A corrected caching result')
    WHERE arxiv_id = '2612.00001' AND paper_version = 2;
  `));

  const newUrl = previewAddress(await (await fetch(paper)).text());
  assert.notEqual(newUrl, oldUrl);
  const changed = await fetch(newUrl);
  assert.equal(changed.status, 200);
  assert.equal(changed.headers.get("cache-status"), "searxiv; fwd=stale; stored");
  const newImage = await changed.arrayBuffer();
  assert.notDeepEqual(newImage, oldImage);

  const reopened = await fetch(oldUrl);
  assert.equal(reopened.status, 200);
  assert.equal(reopened.headers.get("cache-status"), "searxiv; hit");
  assert.deepEqual(await reopened.arrayBuffer(), newImage);
});

test("a preview URL stops working as soon as its deck is unpublished, even after a cache hit", async () => {
  const pagePath = "/p/2612.00001";
  const preview = previewAddress(await (await fetch(baseUrl + pagePath)).text());
  const first = await fetch(preview);
  assert.equal(first.status, 200);
  await first.arrayBuffer();
  const published = await fetch(preview);
  assert.equal(published.status, 200);
  assert.equal(published.headers.get("cache-status"), "searxiv; hit");
  await published.arrayBuffer();

  await restartLocalApp((directory) => setDeckFixture(directory, `
    UPDATE decks SET state = 'unpublished' WHERE arxiv_id = '2612.00001';
  `));

  const hidden = await fetch(preview);
  assert.equal(hidden.status, 404);
  assert.equal(hidden.headers.get("cache-status"), null);
  assert.match(hidden.headers.get("cache-control") ?? "", /no-store/);
  const paper = await fetch(baseUrl + pagePath);
  assert.equal(paper.status, 404);
  assert.doesNotMatch(await paper.text(), /property="og:image"/);
});
