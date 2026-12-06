import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { test } from "node:test";
import sample from "../../contract/samples/valid-all-slide-types.json" with { type: "json" };
import { baseUrl, expect, useLocalApp, withBrowserPage } from "./local-app.js";

const densePaperId = "2612.00052";
const densePaperTitle = "Selective Caching for Changing Workloads";
const denseSlides = [
  {
    type: "contrast", number: 2, heading: "Every new request used to take another slot in the cache",
    before: { label: "Keep everything", text: "Requests take up space whether they are used again or only appear once. As the cache fills, older results get evicted." },
    after: { label: "Selective caching", text: "Each result gets a score based on how often it is used and how much space it takes. The cache keeps the most useful results." },
    takeaway: "Median latency falls from 40 ms to 30 ms on the repeated request benchmark.",
  },
  {
    type: "steps", number: 4, heading: "Look up the request, then score the result",
    steps: [
      { title: "Look up the request", body: "Check for a matching request before running the model again." },
      { title: "Run the model on a cache miss", body: "Compute a fresh result when the request is new or its previous result has been evicted." },
      { title: "Update the score", body: "Estimate which requests will come back and compare the estimated reuse with the space a result needs." },
      { title: "Keep the most useful results", body: "Retain the entries with the highest scores when the cache fills." },
    ],
  },
  {
    type: "limitations", number: 7, heading: "Past frequency cannot always predict a changing workload",
    caveats: [
      { title: "Reuse patterns change", detail: "Scores based on old requests can lag behind abrupt shifts in which requests are repeated." },
      { title: "Scores trade space against frequency", detail: "A large result might still be useful when keeping it saves more time than several smaller ones." },
      { title: "The benchmark is a replay", detail: "The offline results come from a fixed series of requests, with no live traffic during the measurement." },
    ],
    bestUsedWhen: "you see enough repeated requests to measure reuse and have limited space for holding results.",
  },
  {
    type: "outro", number: 8,
    takeaways: [
      "A cache can save work without keeping the result of every request.",
      "A reuse score gives popular results space even when the cache is close to full.",
      "Measure how often requests repeat before adopting the method for a new workload.",
    ],
    links: {
      pdf: `https://arxiv.org/pdf/${densePaperId}v2`,
      arxiv: `https://arxiv.org/abs/${densePaperId}v2`,
      code: "https://example.org/cache/code",
    },
    bibtex: "@misc{selective-cache,\n  title={Selective Caching for Changing Workloads},\n  year={2026}\n}",
  },
];

useLocalApp({ seed: seedDenseDeck });

/** @param {string} directory */
function seedDenseDeck(directory) {
  const slides = sample.slides.map((slide) => denseSlides.find((dense) => dense.number === slide.number)
    ?? (slide.type === "cover" ? { ...slide, originalTitle: densePaperTitle } : slide));
  const content = JSON.stringify({ ...sample, arxivId: densePaperId, slides }).replaceAll("'", "''");
  execFileSync(process.execPath, [
    "node_modules/wrangler/bin/wrangler.js", "d1", "execute", "DB", "--config", "web/wrangler.jsonc",
    "--local", "--persist-to", directory, "--command", `
      INSERT INTO papers (arxiv_id, title) VALUES ('${densePaperId}', '${densePaperTitle}');
      INSERT INTO decks (arxiv_id, paper_version, content, state, evidence, cost_usd_micros)
      VALUES ('${densePaperId}', ${sample.paperVersion}, '${content}', 'published', '[]', 0);
    `,
  ], {
    env: { ...process.env, WRANGLER_LOG_PATH: join(directory, "text-slides-fixtures.log"), WRANGLER_SEND_METRICS: "false" },
  });
}

/** @param {import('playwright').Page} page @param {number} number */
async function openSlide(page, number) {
  const response = await page.goto(`${baseUrl}/p/2612.00001/${number}`);
  assert.equal(response?.status(), 200);
  const sheet = page.getByRole("group", { name: `${number} of 8`, exact: true });
  await expect(sheet).toBeVisible();
  return sheet;
}

test("the contrast slide reads as before and after on a plain sheet", async () => {
  await withBrowserPage(async (page) => {
    const sheet = await openSlide(page, 2);
    const heading = sheet.getByRole("heading", { name: "What gets kept?" });
    await expect(heading).toHaveCSS("font-size", "33px");
    await expect(heading).toHaveCSS("font-family", /^Besley,/);
    const before = sheet.getByRole("group").filter({ hasText: "Keep every result until the cache is full." });
    const after = sheet.getByRole("group").filter({ hasText: "Keep results that are most likely to be reused." });
    await expect(before).toHaveCSS("border-top-style", "dashed");
    await expect(before).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(after).toHaveCSS("border-top-style", "solid");
    await expect(after).toHaveCSS("border-top-color", "rgb(20, 22, 26)");
    await expect(after).toHaveCSS("background-color", "color(srgb 0.0784314 0.0862745 0.101961 / 0.04)");
    const takeaway = sheet.getByText("Repeated requests benefit most.", { exact: true });
    await expect(takeaway).toHaveCSS("color", "rgb(20, 22, 26)");
    await expect(takeaway).toHaveCSS("font-style", "italic");
    await expect(sheet.getByText("Before and after", { exact: true })).toBeVisible();
  }, { colorScheme: "light" });
});

test("the steps slide uses small ink numerals beside the ordered steps", async () => {
  await withBrowserPage(async (page) => {
    const sheet = await openSlide(page, 4);
    const heading = sheet.getByRole("heading", { name: "How selective caching works" });
    const steps = sheet.getByRole("listitem");
    await expect(steps).toHaveCount(3);
    for (let index = 0; index < 3; index++) {
      const numeral = steps.nth(index).getByText(String(index + 1), { exact: true });
      await expect(numeral).toHaveCSS("font-size", "28px");
      await expect(numeral).toHaveCSS("font-family", /^Besley,/);
      await expect(numeral).toHaveCSS("color", "rgb(20, 22, 26)");
    }
    await expect(heading).toHaveCSS("font-size", "33px");
    await expect(steps.first().getByRole("heading")).toHaveCSS("font-size", "17.5px");
    await expect(sheet.getByText("How it works", { exact: true })).toBeVisible();
  }, { colorScheme: "light" });
});

test("the limitations slide closes with a single ruled sentence beneath the caveats", async () => {
  await withBrowserPage(async (page) => {
    const sheet = await openSlide(page, 7);
    const caveat = sheet.getByRole("listitem").filter({ hasText: "Changing workloads" });
    await expect(caveat).toHaveCSS("border-top-style", "solid");
    await expect(caveat).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect.poll(() => caveat.evaluate((item) => getComputedStyle(item, "::before").backgroundColor)).toBe("rgb(20, 22, 26)");
    const closing = sheet.getByText(/^Best used when Requests repeat over time\.$/);
    await expect(closing).toHaveCSS("border-top-style", "solid");
    await expect(closing).toHaveCSS("border-top-color", "rgb(20, 22, 26)");
    await expect(closing).toHaveCSS("font-family", /^Besley,/);
    await expect(closing).toHaveCSS("font-size", "17px");
    await expect(closing.getByRole("strong")).toHaveCount(0);
    const foot = sheet.getByText("The catch", { exact: true });
    await expect(foot).toBeVisible();
    const [sentence, footer] = await Promise.all([closing.boundingBox(), foot.boundingBox()]);
    assert.ok(sentence && footer && Math.abs(footer.y - (sentence.y + sentence.height) - 14) <= 1);
  }, { colorScheme: "light" });
});

test("the outro keeps its citation and offers quiet paper links and slide sharing", async () => {
  await withBrowserPage(async (page) => {
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: baseUrl });
    const sheet = await openSlide(page, 8);
    await expect(sheet.getByRole("heading", { name: "Why it matters" })).toBeVisible();
    const takeaway = sheet.getByText("Selective retention helps when requests repeat.", { exact: true });
    await expect(takeaway).toHaveCSS("font-family", /^Besley,/);
    const pdf = sheet.getByRole("link", { name: "Read the PDF" });
    await expect(pdf).toHaveCSS("background-color", "rgb(20, 22, 26)");
    await expect(pdf).toHaveCSS("color", "rgb(255, 255, 255)");
    const copy = sheet.getByRole("button", { name: "Copy BibTeX" });
    const share = sheet.getByRole("button", { name: "Share deck" });
    for (const control of [sheet.getByRole("link", { name: "arXiv page" }), copy, share]) {
      await expect(control).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await expect(control).toHaveCSS("border-top-color", "rgb(20, 22, 26)");
      await expect(control).toHaveCSS("border-radius", "6px");
    }
    for (const control of [pdf, copy, share]) {
      await expect(control).toBeVisible();
      const bounds = await control.boundingBox();
      assert.ok(bounds && bounds.width >= 44 && bounds.height >= 44);
    }
    const bibtex = "@misc{selective-cache, title={Selective Caching for Repeated Requests}, year={2026}}";
    await expect(sheet.getByText(bibtex, { exact: true })).toHaveCSS("font-family", /^"JetBrains Mono",/);
    const citation = sheet.getByRole("region", { name: "BibTeX citation" });
    await citation.press("ArrowRight");
    await expect.poll(() => citation.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
    await expect(citation).toHaveCSS("outline-width", "2px");
    await copy.click();
    await expect(sheet.getByRole("status")).toHaveText("BibTeX copied.");
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(bibtex);
    await share.click();
    const dialog = page.getByRole("dialog", { name: "Share" });
    await expect(dialog.getByText("Slide 8 of 8. Links open on this slide.")).toBeVisible();
    await dialog.getByRole("button", { name: "Copy link to this slide" }).click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(`${baseUrl}/p/2612.00001/8`);
  }, { viewport: { width: 390, height: 844 }, colorScheme: "light" });
});

test("all four text slides share the cover frame and fit at reading widths in both themes", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(baseUrl);
    const deck = page.getByRole("region", { name: densePaperTitle, exact: true });
    const next = deck.getByRole("button", { name: "Next slide" });
    const cover = deck.getByRole("group", { name: "1 of 8", exact: true });
    await expect(cover.getByText("1/8", { exact: true })).toBeVisible();
    const coverHeader = await headerPosition(cover);

    for (let number = 2; number <= 8; number++) {
      await next.click();
      const sheet = deck.getByRole("group", { name: `${number} of 8`, exact: true });
      await expect(sheet).toBeVisible();
      const slide = denseSlides.find((candidate) => candidate.number === number);
      if (!slide) continue;
      await expect(sheet.getByText(`${number}/8`, { exact: true })).toHaveCSS("font-family", /^"JetBrains Mono",/);
      assert.deepEqual(await headerPosition(sheet), coverHeader);
      const bodyText = slide.before?.text ?? slide.steps?.[0].body ?? slide.caveats?.[0].detail ?? slide.takeaways?.[0] ?? "";
      const body = sheet.getByText(bodyText, { exact: true });
      const foot = sheet.getByText(`arXiv ${densePaperId}`, { exact: true });
      for (const [colorScheme, ground, ink, idle] of /** @type {const} */ ([
        ["light", "rgb(255, 255, 255)", "rgb(20, 22, 26)", "color(srgb 0.0784314 0.0862745 0.101961 / 0.2)"],
        ["dark", "rgb(31, 34, 39)", "rgb(242, 243, 245)", "color(srgb 0.94902 0.952941 0.960784 / 0.2)"],
      ])) {
        await page.emulateMedia({ colorScheme });
        await expect(sheet).toHaveCSS("background-color", ground);
        await expect(body).toHaveCSS("color", ink);
        assert.ok(contrast(ink, ground) >= 4.5);
        assert.deepEqual(await progressSegments(sheet), Array.from({ length: 8 }, (_, index) => ({
          top: 11, height: 3, color: index < number ? ink : idle,
        })));
        for (const width of [360, 390, 520]) {
          await page.setViewportSize({ width, height: 844 });
          await expect(sheet).toHaveCSS("width", `${width}px`);
          await expect(sheet).toHaveCSS("height", `${width * 1.25}px`);
          await expect(foot).toHaveCSS("font-size", "12px");
          await expect.poll(() => body.evaluate((element) => parseFloat(getComputedStyle(element).fontSize))).toBeGreaterThanOrEqual(13);
          if (number === 8 && width === 390) {
            await expect(sheet.getByRole("link", { name: "Read the PDF" })).toHaveCSS("font-size", "13.15px");
          }
          const overflowing = await sheet.evaluate(async (element) => {
            await document.fonts.ready;
            return [element, ...element.querySelectorAll("*")].filter((descendant) => {
              const { overflowY } = getComputedStyle(descendant);
              const inlineOverflow = descendant.tagName !== "PRE" && descendant.scrollWidth > descendant.clientWidth;
              return overflowY === "auto" && (descendant.scrollHeight > descendant.clientHeight || inlineOverflow);
            }).map((descendant) => descendant.tagName);
          });
          assert.deepEqual(overflowing, [], `slide ${number} at ${width}px in ${colorScheme}`);
        }
        await page.setViewportSize({ width: 1440, height: 900 });
        await expect(sheet).toHaveCSS("width", "520px");
      }
    }
  }, { colorScheme: "light", reducedMotion: "reduce" });
});

/** @param {import("playwright").Locator} sheet */
async function headerPosition(sheet) {
  const [frame, wordmark] = await Promise.all([
    sheet.boundingBox(), sheet.getByText("searxiv", { exact: true }).boundingBox(),
  ]);
  assert.ok(frame && wordmark);
  return { x: wordmark.x - frame.x, y: wordmark.y - frame.y };
}

/** @param {import("playwright").Locator} sheet */
async function progressSegments(sheet) {
  return sheet.evaluate((element) => {
    const { top } = element.getBoundingClientRect();
    return [...element.querySelectorAll("span")].flatMap((part) => {
      const bounds = part.getBoundingClientRect();
      const offset = bounds.top - top;
      return bounds.height > 0 && offset >= 0 && offset < 16
        ? [{ top: offset, height: bounds.height, color: getComputedStyle(part).backgroundColor }]
        : [];
    });
  });
}

/** @param {string} foreground @param {string} background */
function contrast(foreground, background) {
  const luminance = (/** @type {string} */ rgb) => {
    const [red, green, blue] = (rgb.match(/\d+/g) ?? []).map((channel) => {
      const value = Number(channel) / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  };
  const [light, dark] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}
