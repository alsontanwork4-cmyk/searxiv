import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { test } from "node:test";
import { baseUrl, expect, useLocalApp, withBrowserPage } from "./local-app.js";

useLocalApp({ seed: seedSearch });

/** @param {string} directory */
function seedSearch(directory) {
  // Set up publication states that normally require reviewer actions.
  execFileSync(process.execPath, [
    "node_modules/wrangler/bin/wrangler.js", "d1", "execute", "DB", "--config", "web/wrangler.jsonc",
    "--local", "--persist-to", directory, "--command", `
      INSERT INTO papers (arxiv_id, title)
      VALUES ('cs.AI/0612001', 'An Earlier Benchmark'), ('2612.09998', 'Unpublished Experiment');
      INSERT INTO decks (arxiv_id, paper_version, content, state, evidence, cost_usd_micros)
      SELECT 'cs.AI/0612001', 1, json_set(content,
        '$.arxivId', 'cs.AI/0612001', '$.paperVersion', 1, '$.slides[0].date', '2006-12-01',
        '$.slides[0].headline', 'An earlier benchmark', '$.slides[0].originalTitle', 'An Earlier Benchmark',
        '$.slides[0].authors', 'The Example Archive Team'
      ), 'published', '[]', 0
      FROM decks WHERE arxiv_id = '2612.00001' AND paper_version = 2;

      INSERT INTO decks (arxiv_id, paper_version, content, state, evidence, cost_usd_micros)
      SELECT '2612.09998', 1, json_set(content,
        '$.arxivId', '2612.09998', '$.paperVersion', 1, '$.slides[0].originalTitle', 'Unpublished Experiment'
      ), 'in_review', '[]', 0
      FROM decks WHERE arxiv_id = '2612.00001' AND paper_version = 2;

      WITH RECURSIVE serial(n) AS (VALUES (1) UNION ALL SELECT n + 1 FROM serial WHERE n < 25)
      INSERT INTO papers (arxiv_id, title)
      SELECT printf('2612.%05d', n + 4000), 'Benchmark Result ' || n FROM serial;

      INSERT INTO decks (arxiv_id, paper_version, content, state, evidence, cost_usd_micros)
      SELECT paper.arxiv_id, 1, json_set(seed.content,
        '$.arxivId', paper.arxiv_id, '$.paperVersion', 1, '$.slides[0].date', '2006-12-01',
        '$.slides[0].originalTitle', paper.title, '$.slides[0].headline', paper.title,
        '$.slides[0].authors', 'The Example Test Team'
      ), 'published', '[]', 0
      FROM papers AS paper CROSS JOIN decks AS seed
      WHERE paper.arxiv_id BETWEEN '2612.04001' AND '2612.04025'
        AND seed.arxiv_id = '2612.00001' AND seed.paper_version = 2;

      INSERT INTO paper_metadata (arxiv_id, paper_version, primary_topic, abstract)
      SELECT arxiv_id, 1, 'Efficient inference', 'A public benchmark result.' FROM papers
      WHERE arxiv_id BETWEEN '2612.04001' AND '2612.04025';
    `,
  ], {
    env: { ...process.env, WRANGLER_LOG_PATH: join(directory, "fixtures.log"), WRANGLER_SEND_METRICS: "false" },
  });
}

test("the search API finds a published paper by title or author", async () => {
  for (const query of ["selective caching", "research group"]) {
    const response = await fetch(`${baseUrl}/api/search?q=${encodeURIComponent(query)}`);
    assert.equal(response.status, 200, query);
    const { items } = await response.json();
    assert.deepEqual(items.map((/** @type {{ arxivId: string }} */ item) => item.arxivId), ["2612.00001"]);
    assert.match(items[0].html, /Selective Caching for Repeated Requests/);
  }
});

test("Explore keeps the submitted search in the address and Back restores it", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/explore`);
    const search = page.getByRole("searchbox", { name: "Search papers" });
    await expect(search).toHaveAttribute("placeholder", "Search titles, authors, or paste an arXiv link");
    const query = "  Selective Caching  ";
    await search.fill(query);
    await search.press("Enter");
    await expect(page).toHaveURL((url) => url.searchParams.get("q") === query);

    await page.reload();
    await expect(search).toHaveValue(query);
    await expect(page.getByText("One deck.", { exact: true })).toBeVisible();
    const cover = page.getByRole("link", { name: "Selective Caching for Repeated Requests" });
    await cover.press("Enter");
    await expect(page).toHaveURL((url) => url.pathname === "/p/2612.00001");

    await page.goBack();
    await expect(page).toHaveURL((url) => url.searchParams.get("q") === query);
    await expect(search).toHaveValue(query);
    await expect(cover).toBeVisible();

    await page.getByRole("link", { name: "Clear search" }).click();
    await expect(page).toHaveURL(`${baseUrl}/explore`);
    await expect(search).toHaveValue("");
    await expect(page.getByText("One deck.", { exact: true })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "An Earlier Benchmark" })).toBeVisible();
  }, { javaScriptEnabled: false, viewport: { width: 320, height: 640 } });
});

test("an arXiv id or link opens the matching published deck directly", async () => {
  const title = "Selective Caching for Repeated Requests";
  const references = [
    { query: "2612.00001", id: "2612.00001", title },
    { query: "https://arxiv.org/abs/2612.00001v1", id: "2612.00001", title },
    {
      query: "https://arxiv.org/pdf/cs.AI/0612001v2.pdf#page=2", id: "cs.AI/0612001",
      title: "An Earlier Benchmark",
    },
  ];
  await withBrowserPage(async (page) => {
    for (const { query, id, title } of references) {
      const response = await fetch(`${baseUrl}/api/search?q=${encodeURIComponent(query)}`);
      assert.equal(response.status, 200, query);
      const { items } = await response.json();
      assert.equal(items.length, 1, query);
      assert.equal(items[0].arxivId, id);

      await page.goto(`${baseUrl}/explore`);
      const search = page.getByRole("searchbox", { name: "Search papers" });
      await search.fill(query);
      await search.press("Enter");
      await expect(page).toHaveURL((url) => url.pathname === `/p/${encodeURIComponent(id)}`);
      await expect(page.getByRole("heading", { name: title, level: 1, exact: true })).toBeVisible();
      await expect(page.getByRole("heading", { name: title, level: 2, exact: true })).toBeVisible();
    }
  }, { javaScriptEnabled: false });
});

test("Explore explains a search miss and suggests what to try", async () => {
  const cases = [
    { query: "unmatched title", message: 'No papers match "unmatched title"' },
    { query: "Unpublished Experiment", message: 'No papers match "Unpublished Experiment"' },
    { query: "2612.09998", message: "No published deck is available for this arXiv paper." },
    { query: "https://arxiv.org/abs/2612.09999", message: "No published deck is available for this arXiv paper." },
  ];
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/explore`);
    for (const { query, message } of cases) {
      const response = await fetch(`${baseUrl}/api/search?q=${encodeURIComponent(query)}`);
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { items: [], nextCursor: null });

      const search = page.getByRole("searchbox", { name: "Search papers" });
      await search.fill(query);
      await search.press("Enter");
      await expect(page).toHaveURL((url) => url.searchParams.get("q") === query);
      const heading = page.getByRole("heading", { name: message, exact: true });
      await expect(heading).toBeVisible();
      await expect(heading).toHaveCSS("font-family", /Besley/);
      await expect(page.getByText("Try fewer words, an author's surname, or an arXiv id such as 1706.03762."))
        .toBeVisible();
      await expect(page.getByRole("list", { name: "Deck covers" }).getByRole("link")).toHaveCount(0);
    }
  }, { javaScriptEnabled: false });
});

test("paging search results keeps the query and topic active", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/explore?q=benchmark`);
    const topics = page.getByRole("navigation", { name: "Explore topics" });
    await topics.getByRole("link", { name: "Efficient inference" }).click();
    await expect(page).toHaveURL((url) => url.searchParams.get("q") === "benchmark"
      && url.searchParams.get("topic") === "Efficient inference");

    const search = page.getByRole("searchbox", { name: "Search papers" });
    await search.fill("benchmark result");
    await search.press("Enter");
    await expect(page).toHaveURL((url) => url.searchParams.get("q") === "benchmark result"
      && url.searchParams.get("topic") === "Efficient inference");

    const covers = page.getByRole("list", { name: "Deck covers" });
    const count = page.getByText("25 decks.", { exact: true });
    await expect(count).toBeVisible();
    await expect(covers.getByRole("link")).toHaveCount(24);
    const lastResult = covers.getByRole("link", { name: "Benchmark Result 1", exact: true });
    await page.keyboard.press("End");
    await lastResult.waitFor();
    await expect(covers.getByRole("link")).toHaveCount(25);
    await expect(count).toBeVisible();
    await expect(covers.getByRole("link", { name: "An earlier benchmark", exact: true })).toHaveCount(0);
    await expect(page.getByText("No more covers.")).toBeVisible();
    await expect(page).toHaveURL((url) => url.searchParams.get("q") === "benchmark result");
  }, { viewport: { width: 375, height: 667 } });
});
