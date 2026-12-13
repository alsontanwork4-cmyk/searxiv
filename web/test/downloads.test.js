import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { startGoogleApp } from "./fixtures/google.js";
import { expect, withBrowserPage } from "./local-app.js";

/** @type {Awaited<ReturnType<typeof startGoogleApp>>} */
let app;
before(async () => { app = await startGoogleApp({}, seedLongFigure); });
after(async () => { await app?.close(); });

const paper = "/p/2612.00001";
const downloads = "/api/papers/2612.00001/download";

/** @param {string} directory */
function seedLongFigure(directory) {
  const svg = readFileSync("web/public/figures/2612.00001/requests.svg", "base64");
  const caption = "The cache is checked before the model runs. Keep the results for repeated requests. ".repeat(22);
  // Reviewer actions are under development. Seed a second published deck for the export tests.
  execFileSync(process.execPath, [
    "node_modules/wrangler/bin/wrangler.js", "d1", "execute", "DB", "--config", "web/wrangler.jsonc",
    "--local", "--persist-to", directory, "--command", `
      INSERT INTO papers (arxiv_id, title) VALUES ('cs/0612001', 'A paper with a long figure caption');
      INSERT INTO decks (arxiv_id, paper_version, content, state, evidence, cost_usd_micros)
      SELECT 'cs/0612001', 2, json_set(content, '$.arxivId', 'cs/0612001',
        '$.slides[5].columns', json('[{"label":"Accuracy (%)","direction":"up"}]'),
        '$.slides[5].rows', json('[{"method":"A","values":[0],"proposed":false},{"method":"B","values":["75.0"],"proposed":true}]'),
        '$.slides[2].caption', '${caption}', '$.slides[2].image', 'data:image/svg+xml;base64,${svg}',
        '$.slides[2].source', json('{"type":"illustration"}')),
        'published', '[]', 0 FROM published_decks WHERE arxiv_id = '2612.00001';
    `,
  ], { env: { ...process.env, WRANGLER_LOG_PATH: join(directory, "figure.log"), WRANGLER_SEND_METRICS: "false" } });
}

/** @param {import("playwright").Page} page */
async function signIn(page) {
  await page.request.get(app.origin + "/api/me");
  const start = await page.request.post(app.origin + "/auth/google", {
    headers: { "sec-fetch-site": "same-origin", origin: app.origin },
    maxRedirects: 0,
  });
  assert.equal(start.status(), 303);
  const callback = app.authorize(start.headers().location);
  const complete = await page.request.get(callback.href, { maxRedirects: 0 });
  assert.equal(complete.status(), 303);
}

test("both download actions prompt a guest to sign in with Google", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(app.origin + paper + "/3");
    await expect(page.getByRole("group", { name: "3 of 8", exact: true })).toBeVisible();
    const share = page.getByRole("button", { name: "Share", exact: true });
    for (const action of ["Download this slide", "Download the whole deck"]) {
      await share.click();
      await page.getByRole("dialog", { name: "Share" }).getByRole("button", { name: action, exact: true }).click();
      const prompt = page.getByRole("dialog", { name: "Sign in to download" });
      await expect(prompt.getByRole("button", { name: "Continue with Google" })).toBeVisible();
      await prompt.getByRole("button", { name: "Close" }).click();
      await expect(share).toBeFocused();
    }

    for (const path of [downloads + "/3", downloads]) {
      const response = await page.request.get(app.origin + path);
      assert.equal(response.status(), 401);
      assert.match(response.headers()["cache-control"], /private, no-store/);
    }
  }, { viewport: { width: 390, height: 844 } });
});

test("an account downloads the current slide as a 1080 × 1350 PNG", async () => {
  await withBrowserPage(async (page) => {
    await signIn(page);
    const image = await page.request.get(app.origin + downloads + "/2");
    assert.equal(image.status(), 200);
    assert.equal(image.headers()["content-type"], "image/png");
    assert.match(image.headers()["cache-control"], /private, no-store/);
    const png = await image.body();
    assert.equal(png.subarray(1, 4).toString(), "PNG");
    assert.equal(png.readUInt32BE(16), 1080);
    assert.equal(png.readUInt32BE(20), 1350);

    await page.goto(app.origin + paper);
    await page.getByRole("button", { name: "Next slide" }).click();
    await expect(page.getByRole("group", { name: "2 of 8", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Share", exact: true }).click();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download this slide", exact: true }).click(),
    ]);
    assert.equal(download.suggestedFilename(), "searxiv-2612.00001-slide-02.png");
    const file = await download.path();
    assert.ok(file);
    assert.deepEqual(await readFile(file), png);
  });
});

test("an account downloads the full deck in one ZIP with an ordered PNG per slide", async () => {
  await withBrowserPage(async (page) => {
    await signIn(page);
    const archive = await page.request.get(app.origin + downloads);
    assert.equal(archive.status(), 200);
    assert.equal(archive.headers()["content-type"], "application/zip");
    assert.match(archive.headers()["cache-control"], /private, no-store/);

    await page.goto(app.origin + paper + "/3");
    await expect(page.getByRole("group", { name: "3 of 8", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Share", exact: true }).click();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download the whole deck", exact: true }).click(),
    ]);
    assert.equal(download.suggestedFilename(), "searxiv-2612.00001.zip");
    const file = await download.path();
    assert.ok(file);
    const slides = JSON.parse(execFileSync("uv", ["run", "--locked", "--no-sync", "python", "-c", `
import hashlib, io, json, struct, sys, zipfile
from PIL import Image

with zipfile.ZipFile(sys.argv[1]) as deck:
    assert deck.testzip() is None
    slides = []
    footer = None
    for name in deck.namelist():
        png = deck.read(name)
        assert png.startswith(b"\\x89PNG\\r\\n\\x1a\\n")
        image = Image.open(io.BytesIO(png)).convert("L")
        authors = image.crop((65, 1210, 1020, 1245)).tobytes()
        source = image.crop((65, 1245, 1020, 1282)).tobytes()
        assert min(authors) < 120 and min(source) < 120
        if footer is None:
            footer = (authors, source)
        assert (authors, source) == footer
        slides.append([name, *struct.unpack(">II", png[16:24]), hashlib.sha256(png).hexdigest()])
    print(json.dumps(slides))
`, file], { encoding: "utf8" }));
    assert.deepEqual(slides.map((/** @type {unknown[]} */ slide) => slide.slice(0, 3)), [
      ["searxiv-2612.00001-slide-01.png", 1080, 1350],
      ["searxiv-2612.00001-slide-02.png", 1080, 1350],
      ["searxiv-2612.00001-slide-03.png", 1080, 1350],
      ["searxiv-2612.00001-slide-04.png", 1080, 1350],
      ["searxiv-2612.00001-slide-05.png", 1080, 1350],
      ["searxiv-2612.00001-slide-06.png", 1080, 1350],
      ["searxiv-2612.00001-slide-07.png", 1080, 1350],
      ["searxiv-2612.00001-slide-08.png", 1080, 1350],
    ]);
    assert.equal(new Set(slides.map((/** @type {unknown[]} */ slide) => slide[3])).size, 8);
  });
});

/** @param {import("playwright").Page} page @param {number} slide */
async function downloadImage(page, slide) {
  const response = await page.request.get(app.origin + downloads + "/" + slide);
  assert.equal(response.status(), 200);
  return "data:image/png;base64," + (await response.body()).toString("base64");
}

test("a single metric draws zero-based bars with exact labels on phones and in the PNG", async () => {
  await withBrowserPage(async (page) => {
    await signIn(page);
    await page.goto(app.origin + "/p/cs%2F0612001/6");
    const chart = page.getByRole("figure").filter({ hasText: "Accuracy (%)" });
    await expect(chart.getByText("75.0", { exact: true })).toBeVisible();
    await expect(chart.locator("rect").first()).toHaveAttribute("width", "0%");
    await expect(chart.locator("rect").last()).toHaveAttribute("width", "75%");
    const image = await page.request.get(app.origin + "/api/papers/cs%2F0612001/download/6");
    assert.equal(image.status(), 200);
    const width = execFileSync("uv", ["run", "--locked", "--no-sync", "python", "-c", `
import sys
from PIL import Image
image = Image.open(sys.stdin.buffer).convert("RGB")
print(image.get_flattened_data().count((36, 71, 214)) // 30)
`], { input: await image.body() });
    assert.ok(Math.abs(Number(width) - 705) < 3);
  }, { viewport: { width: 360, height: 800 } });
});

test("the downloaded figure includes the same artwork as the slide and space for its credit", async () => {
  await withBrowserPage(async (page) => {
    await signIn(page);
    await page.goto(app.origin + paper + "/3");
    const figure = page.getByRole("group", { name: "3 of 8", exact: true }).getByRole("figure");
    await expect(figure.getByRole("img", { name: "Figure 1" })).toHaveJSProperty("naturalWidth", 600);
    await expect(figure.getByText("Example Research Group, Selective Caching for Repeated Requests", { exact: true })).toBeVisible();
    const png = await downloadImage(page, 3);
    const stats = await page.evaluate(async (source) => {
      const image = new globalThis.Image();
      image.src = source;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Could not open a canvas.");
      ctx.drawImage(image, 0, 0);
      const { data } = ctx.getImageData(0, 0, image.width, image.height);
      let fill = 0;
      let lastFigureRow = 0;
      const inkRows = new Set();
      for (let i = 0; i < data.length; i += 4) {
        const row = Math.floor(i / 4 / image.width);
        // The published artwork has four boxes filled with #f2f2f2.
        if (data[i] === 242 && data[i + 1] === 242 && data[i + 2] === 242) {
          fill += 1;
          lastFigureRow = row;
        }
        if (data[i] < 110 && data[i + 1] < 110 && data[i + 2] < 110) inkRows.add(row);
      }
      return { fill, belowFigure: [...inkRows].filter((row) => row > lastFigureRow && row < 1160).length };
    }, png);
    assert.ok(stats.fill > 10_000, "The PNG contains the published figure");
    assert.ok(stats.belowFigure > 35, "The caption and attribution are printed under the artwork");
  });
});

test("the equation in the downloaded slide keeps a fraction as stacked math", async () => {
  await withBrowserPage(async (page) => {
    await signIn(page);
    await page.goto(app.origin + paper + "/5");
    const equation = page.getByRole("region", { name: "Equation", exact: true });
    await expect(equation.locator("mfrac")).toBeVisible();
    const png = await downloadImage(page, 5);
    const fraction = await page.evaluate(async (source) => {
      const image = new globalThis.Image();
      image.src = source;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Could not open a canvas.");
      ctx.drawImage(image, 0, 0);
      const { data, width, height } = ctx.getImageData(360, 145, 360, 290);
      const ink = (/** @type {number} */ x, /** @type {number} */ y) => data[4 * (y * width + x)] < 90;
      const hasGlyph = (/** @type {number} */ middle, /** @type {number} */ top) => {
        for (let y = top; y < top + 26; y += 1) {
          for (let x = middle - 8; x <= middle + 8; x += 1) {
            if (ink(x, y)) return true;
          }
        }
        return false;
      };
      for (let y = 34; y < height - 34; y += 1) {
        let start = 0;
        for (let x = 0; x < width; x += 1) {
          if (ink(x, y)) continue;
          const length = x - start;
          const middle = Math.floor((x + start) / 2);
          if (length >= 22 && length <= 100 && hasGlyph(middle, y - 33) && hasGlyph(middle, y + 8)) return true;
          start = x + 1;
        }
      }
      return false;
    }, png);
    assert.ok(fraction, "The PNG shows a fraction bar with glyphs above and below it");
  });
});

test("a downloaded results slide preserves the table and its rows", async () => {
  await withBrowserPage(async (page) => {
    await signIn(page);
    await page.goto(app.origin + paper + "/6");
    const table = page.getByRole("table", { name: "Latency on repeated requests" });
    const proposed = table.getByRole("row", { name: /Selective cache/ });
    await expect(proposed.getByRole("rowheader", { name: "Selective cache Proposed Delta −25%" })).toBeVisible();
    await expect(proposed.getByRole("cell", { name: "30", exact: true })).toBeVisible();
    const png = await downloadImage(page, 6);
    const rules = await page.evaluate(async (source) => {
      const image = new globalThis.Image();
      image.src = source;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Could not open a canvas.");
      ctx.drawImage(image, 0, 0);
      const { data, width, height } = ctx.getImageData(110, 220, 860, 500);
      return Array.from({ length: height }, (_, y) => {
        const row = data.subarray(4 * y * width, 4 * (y + 1) * width);
        return row[0] < 230 && row.every((channel, x) => channel === row[x % 4]);
      }).filter(Boolean).length;
    }, png);
    assert.ok(rules >= 3, "The table header and both results have horizontal rules");
  });
});

test("the export fits a long figure slide and keeps its credits inside the PNG", async () => {
  await withBrowserPage(async (page) => {
    await signIn(page);
    await page.goto(app.origin + "/p/cs%2F0612001/3");
    const figure = page.getByRole("group", { name: "3 of 8", exact: true }).getByRole("figure");
    await expect(figure.getByRole("img", { name: "Figure 1" })).toHaveJSProperty("naturalWidth", 600);
    await expect(figure.getByText("Illustration", { exact: true })).toBeVisible();
    await expect(figure.getByText("Drawn by searxiv. Not a figure from the paper.", { exact: true })).toBeVisible();

    const response = await page.request.get(app.origin + "/api/papers/cs%2F0612001/download/3");
    assert.equal(response.status(), 200);
    assert.equal(response.headers()["content-disposition"], 'attachment; filename="searxiv-cs-0612001-slide-03.png"');
    const png = "data:image/png;base64," + (await response.body()).toString("base64");
    const footer = await page.evaluate(async (source) => {
      const image = new globalThis.Image();
      image.src = source;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Could not open a canvas.");
      ctx.drawImage(image, 0, 0);
      const { data, width, height } = ctx.getImageData(315, 1140, 450, 180);
      const line = Array.from({ length: height }, (_, y) => {
        const row = data.subarray(4 * y * width, 4 * (y + 1) * width);
        return row[0] >= 185 && row[0] < 245 && row.every((channel, x) => channel === row[x % 4]);
      }).indexOf(true);
      const ink = (/** @type {number} */ channel, /** @type {number} */ i) => i % 4 === 0 && channel < 130;
      return line >= 0
        && !data.subarray(4 * (line + 1) * width, 4 * (line + 5) * width).some(ink)
        && data.subarray(4 * (line + 5) * width).some(ink)
        && ctx.getImageData(0, 1330, image.width, 20).data.every((channel) => channel === 255);
    }, png);
    assert.ok(footer, "The footer is legible and the long caption stays inside the frame");
  });
});
