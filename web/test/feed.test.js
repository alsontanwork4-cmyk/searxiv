import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { test } from "node:test";
import sampleDeck from "../../contract/samples/valid-all-slide-types.json" with { type: "json" };
import { baseUrl, expect, observeBeforeResponse, useLocalApp, withBrowserPage } from "./local-app.js";

const pipelineToken = "local-feed-test-token";
useLocalApp({ seed: seedPublishedFeed, vars: { PIPELINE_INGEST_TOKEN: pipelineToken } });

/** @param {string} directory */
function seedPublishedFeed(directory) {
  // Set up states normally reached through reviewer actions.
  const fixtures = `WITH fixtures(id, version, day, state) AS (VALUES
    ('2612.00002', 1, '2026-12-02', 'published'),
    ('2612.00003', 1, '2026-12-02', 'published'),
    ('2612.00004', 1, '2026-12-03', 'published'),
    ('2612.00005', 1, '2026-12-03', 'published'),
    ('2612.00006', 1, '2026-12-04', 'published'),
    ('2612.00007', 1, '2026-11-30', 'published'),
    ('2612.00008', 1, '2026-11-29', 'published'),
    ('2612.00006', 2, '2026-12-05', 'in_review'),
    ('2612.00009', 1, '2026-12-05', 'unpublished')
  )`;
  execFileSync(process.execPath, [
    "node_modules/wrangler/bin/wrangler.js", "d1", "execute", "DB", "--config", "web/wrangler.jsonc",
    "--local", "--persist-to", directory, "--command", `
      ${fixtures}
      INSERT INTO papers (arxiv_id, title) SELECT DISTINCT id, 'Paper ' || id FROM fixtures;

      ${fixtures}
      INSERT INTO decks (arxiv_id, paper_version, content, state, evidence, cost_usd_micros)
      SELECT id, version, json_remove(json_set(
        seed.content, '$.arxivId', id, '$.paperVersion', version, '$.slides[0].date', day,
        '$.slides[0].headline', 'Deck ' || id || ' v' || version,
        '$.slides[0].originalTitle', 'Paper ' || id
      ), '$.slides[7].links.code'), fixtures.state, '[]', 0
      FROM fixtures CROSS JOIN decks AS seed
      WHERE seed.arxiv_id = '2612.00001' AND seed.paper_version = 2;
    `,
  ], {
    env: { ...process.env, WRANGLER_LOG_PATH: join(directory, "fixtures.log"), WRANGLER_SEND_METRICS: "false" },
  });
}

test("a feed card gives readers the deck, its caption and the paper links", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(baseUrl);
    const card = page.getByRole("article", { name: "Selective Caching for Repeated Requests" });
    await expect(card).toBeVisible();
    await expect(card.getByRole("group", { name: "1 of 8" }).getByRole("heading", { name: "Selective Caching for Repeated Requests" })).toBeVisible();
    await expect(card.getByText("The Example Research Group in Efficient inference", { exact: true })).toBeVisible();
    await expect(card.getByText("8 slides, 2 min", { exact: true }).last()).toBeVisible();
    const summary = card.getByText(/^The Example Research Group A selective cache reduces repeated work/);
    const abstract = card.getByText("We compare selective retention with a cache that retains every result.");
    await expect(summary).toHaveCSS("-webkit-line-clamp", "2");
    await card.locator("summary").filter({ hasText: "more" }).press("Enter");
    await expect(summary).toBeVisible();
    await expect(summary).toHaveCSS("-webkit-line-clamp", "none");
    await expect(abstract).toBeVisible();

    await card.getByLabel("More options", { exact: true }).filter({ visible: true }).press("Enter");
    for (const [name, href] of [
      ["Read the PDF", "https://arxiv.org/pdf/2612.00001v2"],
      ["arXiv page", "https://arxiv.org/abs/2612.00001v2"],
      ["Code", "https://example.org/cache/code"],
    ]) {
      const link = card.getByRole("link", { name, exact: true });
      await expect(link, name).toBeVisible();
      await expect(link).toHaveAttribute("href", href);
    }
  }, { javaScriptEnabled: false, viewport: { width: 375, height: 667 } });
});

test("the feed pages through published papers in newest order and refuses forged cursors", async () => {
  const url = `${baseUrl}/api/feed`;
  const response = await fetch(url);
  assert.equal(response.status, 200);
  const first = await response.json();
  assert.deepEqual(first.items.map((/** @type {{ arxivId: string }} */ item) => item.arxivId), [
    "2612.00006", "2612.00005", "2612.00004", "2612.00003", "2612.00002", "2612.00001",
  ]);
  assert.match(first.items[0].html, /data-carousel="2612\.00006" data-paper-version="1"/);
  assert.doesNotMatch(first.items[0].html, />Code</);
  assert.equal(typeof first.nextCursor, "string");
  assert.ok(first.nextCursor.length > 0);
  assert.ok(!first.nextCursor.includes("2612.00001"));

  const next = await fetch(`${url}?cursor=${encodeURIComponent(first.nextCursor)}`);
  assert.equal(next.status, 200);
  const last = await next.json();
  assert.deepEqual(last.items.map((/** @type {{ arxivId: string }} */ item) => item.arxivId), [
    "2612.00007", "2612.00008",
  ]);
  assert.equal(last.nextCursor, null);

  const changed = (first.nextCursor[0] === "a" ? "b" : "a") + first.nextCursor.slice(1);
  for (const cursor of ["", "2612.00001", changed]) {
    const refused = await fetch(`${url}?cursor=${encodeURIComponent(cursor)}`);
    assert.equal(refused.status, 400);
    assert.match((await refused.json()).error, /cursor/i);
  }
});

test("scrolling loads more working cards and announces the weekday schedule at the end", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(baseUrl);
    await expect(page.getByText("Papers ranked by date, likes, your reading history and papers you hide.")).toBeVisible();
    await expect(page.getByRole("article")).toHaveCount(6);

    const response = await observeBeforeResponse(page, /\/api\/feed\/personal\?/, async () => {
      await page.keyboard.press("End");
      await expect(page.getByRole("status").getByText("Loading more papers…")).toBeVisible();
    });
    assert.equal(response.status(), 200);
    const last = page.getByRole("article", { name: "Paper 2612.00008" });
    await last.waitFor();
    await expect(page.getByRole("article")).toHaveCount(8);
    await expect(page.getByRole("status").getByText("New papers are added on weekdays after review.")).toBeVisible();

    await last.getByRole("button", { name: "Next slide" }).click();
    await expect(last.getByText("Slide 2 of 8", { exact: true })).toBeVisible();
    await expect(page.getByRole("article", { name: "Paper 2612.00006" })
      .getByText("Slide 1 of 8", { exact: true })).toBeVisible();
  }, { viewport: { width: 375, height: 667 } });
});

test("a figure on a card loaded by scrolling opens and closes with the keyboard", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(baseUrl);
    await page.keyboard.press("End");
    const card = page.getByRole("article", { name: "Paper 2612.00008" });
    const next = card.getByRole("button", { name: "Next slide" });
    await next.click();
    await next.press("ArrowRight");

    const figure = card.getByRole("figure");
    const zoom = figure.getByRole("button", { name: "Zoom figure" });
    await zoom.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Figure 1 enlarged" });
    await expect(dialog.getByRole("img", { name: "Figure 1" })).toBeVisible();
    await page.keyboard.press("ArrowRight");
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    await zoom.and(page.locator(":focus")).waitFor();
    await expect(card.getByText("Slide 3 of 8", { exact: true })).toBeVisible();
    await expect(page.getByRole("article", { name: "Paper 2612.00006" })
      .getByText("Slide 1 of 8", { exact: true })).toBeVisible();
  }, { viewport: { width: 375, height: 667 } });
});

test("the feed preserves loaded cards after a network failure and lets the reader retry", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(baseUrl);
    await page.context().setOffline(true);
    await page.keyboard.press("End");
    await page.getByRole("status").getByText("Could not load more papers.").waitFor();
    await expect(page.getByRole("article")).toHaveCount(6);

    await page.context().setOffline(false);
    await page.getByRole("button", { name: "Retry" }).press("Enter");
    await page.getByRole("article", { name: "Paper 2612.00008" }).waitFor();
    await expect(page.getByRole("article")).toHaveCount(8);
    await expect(page.getByRole("button", { name: "Retry" })).toHaveCount(0);
  }, { viewport: { width: 375, height: 667 } });
});

test("the anonymous feed is cacheable across readers and cookie-bearing visits are private", async () => {
  const profileUrl = `${baseUrl}/api/me`;
  const identities = [];
  /** @type {{ id: string, displayName: string }[]} */
  const profiles = [];
  for (let guest = 0; guest < 2; guest++) {
    const response = await fetch(profileUrl);
    const [cookie] = response.headers.getSetCookie();
    assert.ok(cookie);
    const headers = { cookie: cookie.split(";")[0] };
    identities.push(headers);
    const profile = await fetch(profileUrl, { headers });
    assert.match(profile.headers.get("cache-control") ?? "", /\bprivate, no-store\b/);
    assert.deepEqual(profile.headers.getSetCookie(), []);
    profiles.push(await profile.json());
  }
  assert.notEqual(profiles[0].id, profiles[1].id);

  const feeds = [];
  const cursors = [];
  for (const headers of [undefined, ...identities]) {
    const response = await fetch(`${baseUrl}/api/feed`, { headers });
    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control") ?? "", headers
      ? /\bprivate, no-store\b/ : /^public, max-age=0, must-revalidate$/);
    assert.deepEqual(response.headers.getSetCookie(), []);
    assert.match(response.headers.get("vary") ?? "", /\bcookie\b/i);
    const content = await response.text();
    for (const { id, displayName } of profiles) {
      assert.ok(!content.includes(id) && !content.includes(displayName));
    }
    const { items, nextCursor } = /** @type {{ items: { arxivId: string }[], nextCursor: string }} */ (JSON.parse(content));
    feeds.push(items.map(({ arxivId }) => arxivId));
    assert.ok(nextCursor);
    cursors.push(nextCursor);
  }
  assert.deepEqual(feeds, [feeds[0], feeds[0], feeds[0]]);
  assert.equal(new Set(cursors).size, 3);
  const otherGuestPage = await fetch(`${baseUrl}/api/feed?cursor=${cursors[1]}`, { headers: identities[1] });
  assert.equal(otherGuestPage.status, 400);
});

test("the pipeline can submit paper metadata without changing the published card", async () => {
  const deck = { ...sampleDeck, paperVersion: 3 };
  const submit = (/** @type {unknown} */ body) => fetch(`${baseUrl}/api/ingest/decks`, {
    method: "POST",
    headers: { Authorization: `Bearer ${pipelineToken}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const invalid = await submit({ deck, evidence: [], costUsdMicros: 0, paperMetadata: { abstract: " " } });
  assert.equal(invalid.status, 422);

  const receipt = execFileSync("uv", ["run", "--offline", "--locked", "--no-sync", "python", "-c", `
import json
import sys

from pipeline.ingest import IngestClient

client = IngestClient(sys.argv[1], sys.argv[2])
receipt = client.submit_deck(
    json.loads(sys.argv[3]), [], cost_usd_micros=0,
    paper_metadata={"primaryTopic": "Private topic", "abstract": "Private abstract."},
)
print(json.dumps(receipt))
`, baseUrl, pipelineToken, JSON.stringify(deck)], { encoding: "utf8" });
  assert.deepEqual(JSON.parse(receipt), {
    arxivId: "2612.00001", paperVersion: 3, state: "in_review", evidence: [], costUsdMicros: 0,
  });

  const retry = await submit({
    deck: sampleDeck, evidence: [], costUsdMicros: 0,
    paperMetadata: { primaryTopic: "Replacement topic", abstract: "Replacement abstract." },
  });
  assert.equal(retry.status, 200);
  const feed = await (await fetch(baseUrl)).text();
  assert.match(feed, /We compare selective retention with a cache that retains every result\./);
  assert.doesNotMatch(feed, /Private (topic|abstract)|Replacement (topic|abstract)/);
});
