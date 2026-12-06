import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { test } from "node:test";
import { baseUrl, expect, expectBrowserState, useLocalApp, withBrowserPage } from "./local-app.js";

useLocalApp({ seed: seedPapers });

const paperPath = "/p/2612.00001";
const title = "Selective Caching for Repeated Requests";
const authors = "The Example Research Group";
const summary = "A selective cache reduces repeated work in a small offline benchmark.";

/** @param {string} directory */
function seedPapers(directory) {
  // These publication states are set by reviewer actions once the review queue exists.
  const fixtures = `WITH fixtures(id, title, state) AS (VALUES
    ('hep-th/9901001', 'A second published paper', 'published'),
    ('2612.00002', 'An unpublished paper', 'unpublished')
  )`;
  execFileSync(process.execPath, [
    "node_modules/wrangler/bin/wrangler.js", "d1", "execute", "DB", "--config", "web/wrangler.jsonc",
    "--local", "--persist-to", directory, "--command", `
      ${fixtures}
      INSERT INTO papers (arxiv_id, title) SELECT id, title FROM fixtures;

      ${fixtures}
      INSERT INTO decks (arxiv_id, paper_version, content, state, evidence, cost_usd_micros)
      SELECT id, 1, json_set(seed.content, '$.arxivId', id, '$.paperVersion', 1,
        '$.slides[0].date', '1999-01-01', '$.slides[0].originalTitle', fixtures.title,
        '$.summary', 'The literal </script> & tag.'),
        fixtures.state, '[]', 0
      FROM fixtures CROSS JOIN decks AS seed
      WHERE seed.arxiv_id = '2612.00001' AND seed.paper_version = 2;
    `,
  ], {
    env: { ...process.env, WRANGLER_LOG_PATH: join(directory, "fixtures.log"), WRANGLER_SEND_METRICS: "false" },
  });
}

test("a paper address renders the title, summary and authors on the server", async () => {
  await withBrowserPage(async (page) => {
    const response = await page.goto(baseUrl + paperPath);
    assert.equal(response?.status(), 200);
    await expect(page).toHaveTitle(`${title} · searxiv`);
    const heading = page.getByRole("heading", { name: title, level: 1 });
    await expect(heading).toBeVisible();
    await expect(heading).toHaveCount(1);
    const summaries = page.getByRole("article", { name: title }).getByText(summary, { exact: true });
    await expect(summaries).toHaveCount(2);
    await expect(summaries.last()).toBeVisible();
    await expect(page.getByText(authors, { exact: true }).first()).toBeVisible();
  }, { javaScriptEnabled: false, viewport: { width: 375, height: 667 } });
});

test("the shared paper stands above links to other published papers", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(baseUrl + paperPath + "/3");
    const shared = page.getByRole("article", { name: title });
    const more = page.getByRole("region", { name: "More papers" });
    await expect(page.getByRole("region", { name: "Shared slide" }))
      .toContainText("You opened a link to slide 3 of this paper.");
    await expect(more).toBeVisible();
    await expectBrowserState(async () => {
      const sharedBounds = await shared.boundingBox();
      const moreBounds = await more.boundingBox();
      assert.ok(sharedBounds && moreBounds && moreBounds.y >= sharedBounds.y + sharedBounds.height);
    });
    await expect.poll(() => more.getByRole("link").allTextContents()).toEqual(["A second published paper"]);

    await more.getByRole("link", { name: "A second published paper" }).click();
    await expect(page).toHaveURL(`${baseUrl}/p/hep-th%2F9901001`);
    await expect(page.getByRole("heading", { name: "A second published paper", level: 1 })).toBeVisible();
  }, { javaScriptEnabled: false, viewport: { width: 375, height: 667 } });
});

test("a slide address opens on that slide and the carousel continues from it", async () => {
  const address = baseUrl + paperPath + "/6";
  for (const javaScriptEnabled of [false, true]) {
    await withBrowserPage(async (page) => {
      const response = await page.goto(address);
      assert.equal(response?.status(), 200);
      await expect(page).toHaveURL(address);
      await expect(page.getByRole("heading", { name: "Latency on repeated requests" })).toBeVisible();
      await expect(page.getByText("Slide 6 of 8", { exact: true })).toBeVisible();
      await expect(page.getByRole("progressbar", { name: "Deck progress" })).toHaveAttribute("value", "6");

      if (javaScriptEnabled) {
        await page.getByRole("button", { name: "Previous slide" }).click();
        await expect(page.getByRole("heading", { name: "Score each result" })).toBeVisible();
        await page.getByRole("button", { name: "Next slide" }).click();
        await expect(page.getByRole("heading", { name: "Latency on repeated requests" })).toBeVisible();
      }
    }, { javaScriptEnabled, viewport: { width: 375, height: 667 } });
  }
});

test("paper and slide responses describe the same paper in structured metadata", async () => {
  for (const path of [paperPath, paperPath + "/6", "/p/hep-th%2F9901001"]) {
    const response = await fetch(baseUrl + path);
    assert.equal(response.status, 200);
    const document = await response.text();
    const data = document.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1];
    assert.ok(data, path);
    const article = JSON.parse(data);
    const legacy = path.includes("hep-th");
    const canonical = baseUrl + (legacy ? "/p/hep-th%2F9901001" : paperPath);
    assert.equal(article["@context"], "https://schema.org");
    assert.equal(article["@type"], "ScholarlyArticle");
    assert.equal(article.url, canonical);
    assert.ok(document.includes(`<link rel="canonical" href="${canonical}">`));
    assert.equal(article.headline, legacy ? "A second published paper" : title);
    assert.equal(article.author, authors);
    assert.equal(article.description, legacy ? "The literal </script> & tag." : summary);
    assert.equal(article.datePublished, legacy ? "1999-01-01" : "2026-12-01");
  }
});

test("a reader or crawler can open a plain text rendition of all slides", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(baseUrl + paperPath + "/6");
    const alternate = page.locator('head link[rel="alternate"][type="text/plain"]');
    await expect(alternate).toHaveAttribute("href", paperPath + "/text");
    await page.getByRole("link", { name: "Read deck as plain text" }).click();
    await expect(page).toHaveURL(baseUrl + paperPath + "/text");
    const textResponse = await fetch(page.url());
    assert.equal(textResponse.status, 200);
    assert.match(textResponse.headers.get("content-type") ?? "", /^text\/plain\b/);
    const body = await textResponse.text();
    assert.ok(body.startsWith(title + "\n"));
    for (const line of [authors, summary, "https://arxiv.org/abs/2612.00001v2"]) {
      assert.ok(body.includes(line), line);
    }
    assert.deepEqual([...body.matchAll(/^Slide ([1-8])$/gm)].map((match) => match[1]),
      ["1", "2", "3", "4", "5", "6", "7", "8"]);
    for (const line of [
      "25% lower median latency",
      "Keep every result until the cache is full.",
      "The cache is checked before the model runs.",
      "CC BY 4.0",
      "Check for a matching request.",
      "s = \\frac{f}{c}",
      "Storage cost",
      "Median latency (ms)",
      "Selective cache (proposed) | 30 | −25%",
      "Past frequency can stop predicting reuse.",
      "Selective retention helps when requests repeat.",
    ]) {
      assert.ok(body.includes(line), line);
    }
  }, { javaScriptEnabled: false, viewport: { width: 375, height: 667 } });
});

test("unknown or unpublished papers and invalid slide addresses return the not-found page", async () => {
  const paths = [
    ...["/p/2612.99999", "/p/2612.00002"].flatMap((path) =>
      [path, path + "/6", path + "/text"]),
    ...["0", "9", "6.5", "6%0A"].map((slide) => paperPath + "/" + slide),
  ];
  for (const path of paths) {
    const response = await fetch(baseUrl + path, { redirect: "manual" });
    assert.equal(response.status, 404, path);
    assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/, path);
    const document = await response.text();
    assert.match(document, /<h1[^>]*>There is no deck at this address<\/h1>/, path);
    assert.match(document, /<a[^>]* href="\/">Go to the feed<\/a>/, path);
    assert.ok(document.includes(`Nothing is published at ${path}.`), path);
    assert.ok(!document.includes("An unpublished paper"), path);
  }
});
