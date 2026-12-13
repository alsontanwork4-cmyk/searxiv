import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { test } from "node:test";
import missingLimitations from "../../contract/samples/invalid-missing-limitations.json" with { type: "json" };
import sampleDeck from "../../contract/samples/valid-all-slide-types.json" with { type: "json" };
import { baseUrl, expect, useLocalApp, withBrowserPage } from "./local-app.js";

const paperTitle = "Selective Caching for Repeated Requests";
const pipelineToken = "local-test-pipeline-token";
const hiddenPapers = [
  ["2612.02001", "in_review"],
  ["2612.02002", "rejected"],
  ["2612.02003", "needs_regeneration"],
  ["2612.02004", "unpublished"],
];

useLocalApp({ seed: seedReviewFixtures, vars: { PIPELINE_INGEST_TOKEN: pipelineToken } });

/** @param {string} directory */
function seedReviewFixtures(directory) {
  // Set up states normally reached through reviewer actions, which have their own issue.
  const hiddenRows = hiddenPapers.map(([id, state]) => `('${id}', 1, '${state}', 'Private deck ${state}')`);
  const fixtures = `
    WITH fixtures(arxiv_id, paper_version, state, headline) AS (
      VALUES ${hiddenRows.join(", ")},
        ('2611.02001', 1, 'published', 'Approved version 1'),
        ('2611.02001', 2, 'published', 'Approved version 2'),
        ('2611.02001', 3, 'in_review', 'Private deck version 3')
    )
  `;
  execFileSync(process.execPath, [
    "node_modules/wrangler/bin/wrangler.js", "d1", "execute", "DB", "--config", "web/wrangler.jsonc",
    "--local", "--persist-to", directory, "--command", `
      ${fixtures}
      INSERT INTO papers (arxiv_id, title) SELECT DISTINCT arxiv_id, 'Review fixture' FROM fixtures;

      ${fixtures}
      INSERT INTO decks (arxiv_id, paper_version, content, state, evidence, cost_usd_micros)
      SELECT fixtures.arxiv_id, fixtures.paper_version, json_set(
        seed.content, '$.arxivId', fixtures.arxiv_id, '$.paperVersion', fixtures.paper_version,
        '$.slides[0].headline', fixtures.headline, '$.slides[0].originalTitle', fixtures.headline
      ), fixtures.state, '[{"path":"/slides/0/heroStat/value","passage":"Reviewer evidence passage."}]', 1234
      FROM fixtures CROSS JOIN decks AS seed
      WHERE seed.arxiv_id = '2612.00001' AND seed.paper_version = 2;
    `,
  ], {
    env: { ...process.env, WRANGLER_LOG_PATH: join(directory, "fixtures.log"), WRANGLER_SEND_METRICS: "false" },
  });
}

test("ingest refuses requests without the pipeline credential", async () => {
  for (const path of ["decks", "runs"]) {
    for (const headers of [undefined, { Authorization: "Bearer wrong-token" }]) {
      const response = await fetch(`${baseUrl}/api/ingest/${path}`, { method: "POST", headers });
      assert.equal(response.status, 401);
      assert.equal(response.headers.get("set-cookie"), null);
      assert.deepEqual(await response.json(), { error: "Invalid pipeline credential." });
    }
  }
});

/** @param {string} path @param {unknown} body */
function postToIngest(path, body) {
  return fetch(`${baseUrl}/api/ingest/${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${pipelineToken}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

test("the weekday check requires an authenticated, successful report for today", async () => {
  const url = `${baseUrl}/api/ingest/runs/today`;
  assert.equal((await fetch(url)).status, 401);
  const check = async () => (await fetch(url, { headers: { Authorization: `Bearer ${pipelineToken}` } })).json();
  const runId = `weekday:${new Date().toISOString().slice(0, 10)}:test`;
  await postToIngest("runs", { runId: "weekday:2000-01-01:test", outcome: "succeeded" });
  await postToIngest("runs", { runId, outcome: "failed" });
  assert.deepEqual(await check(), { succeeded: false });
  await postToIngest("runs", { runId, outcome: "succeeded" });
  assert.deepEqual(await check(), { succeeded: true });
});

test("ingest queues a valid deck with its evidence and cost", async () => {
  const deck = { ...sampleDeck, arxivId: "2612.01001" };
  const evidence = [{
    path: "/slides/0/heroStat/value",
    passage: "Median latency fell by 25% on repeated requests.",
  }];
  const response = await postToIngest("decks", { deck, evidence, costUsdMicros: 83_000, state: "published" });
  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), {
    arxivId: "2612.01001", paperVersion: 2, state: "in_review", evidence, costUsdMicros: 83_000,
  });

  const paper = await fetch(`${baseUrl}/p/2612.01001`);
  assert.equal(paper.status, 404);
  const feed = await fetch(baseUrl);
  assert.ok(!(await feed.text()).includes("2612.01001"));
});

test("ingest explains a contract failure and leaves the paper version free to submit", async () => {
  const invalidDeck = { ...missingLimitations, arxivId: "2612.01002", paperVersion: 2 };
  const refused = await postToIngest("decks", { deck: invalidDeck, evidence: [], costUsdMicros: 0 });
  assert.equal(refused.status, 422);
  assert.deepEqual(await refused.json(), {
    error: "Deck contract failed.",
    errors: [{ path: "/slides", message: "A deck must include a limitations slide or a caveat in the outro." }],
  });

  const deck = {
    ...invalidDeck,
    slides: invalidDeck.slides.map((slide) => slide.type === "outro" ? { ...slide, caveat: "Small sample." } : slide),
  };
  const corrected = await postToIngest("decks", { deck, evidence: [], costUsdMicros: 0 });
  assert.equal(corrected.status, 201);
});

test("ingest refuses a deck whose numeric claim cannot be stored as JSON", async () => {
  const deck = { ...sampleDeck, arxivId: "2612.01005" };
  const body = JSON.stringify({ deck, evidence: [], costUsdMicros: 0 }).replace('"25%"', "1e400");
  const refused = await fetch(`${baseUrl}/api/ingest/decks`, {
    method: "POST",
    headers: { Authorization: `Bearer ${pipelineToken}`, "Content-Type": "application/json" },
    body,
  });
  assert.equal(refused.status, 422);
  /** @type {{ errors: { path: string }[] }} */
  const { errors } = await refused.json();
  assert.ok(errors.some(({ path }) => path === "/slides/0/heroStat/value"));

  const corrected = await postToIngest("decks", { deck, evidence: [], costUsdMicros: 0 });
  assert.equal(corrected.status, 201);
});

test("concurrent submissions and retries keep one deck per paper version", async () => {
  const deck = { ...sampleDeck, arxivId: "2612.01003" };
  const submission = { deck, evidence: [], costUsdMicros: 55_000 };
  const responses = await Promise.all([
    postToIngest("decks", submission),
    postToIngest("decks", submission),
  ]);
  assert.deepEqual(responses.map(({ status }) => status).sort(), [200, 201]);
  const receipt = {
    arxivId: "2612.01003", paperVersion: 2, state: "in_review", evidence: [], costUsdMicros: 55_000,
  };
  for (const response of responses) assert.deepEqual(await response.json(), receipt);

  const retry = await postToIngest("decks", { ...submission, costUsdMicros: 88_000 });
  assert.equal(retry.status, 200);
  assert.deepEqual(await retry.json(), receipt);

  const next = await postToIngest("decks", { ...submission, deck: { ...deck, paperVersion: 3 } });
  assert.equal(next.status, 201);
  assert.deepEqual(await next.json(), { ...receipt, paperVersion: 3 });
});

test("the pipeline can report a run that failed or stopped early", async () => {
  for (const report of [
    { runId: "listing-run-1", outcome: "failed", message: "The listing was unavailable." },
    { runId: "listing-run-2", outcome: "stopped", message: "The spending limit was reached." },
  ]) {
    const response = await postToIngest("runs", report);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), report);
  }

  const invalid = await postToIngest("runs", { runId: "listing-run-3", outcome: "unknown" });
  assert.equal(invalid.status, 422);
});

test("the Python pipeline submits a recorded deck and reports its run over HTTP", () => {
  const output = execFileSync("uv", ["run", "--offline", "--locked", "--no-sync", "python", "-c", `
import json
import sys
from pathlib import Path

from pipeline.ingest import IngestClient

deck = json.loads(Path("contract/samples/valid-all-slide-types.json").read_text())
deck["arxivId"] = "2612.01004"
evidence = [{"path": "/slides/0/heroStat/value", "passage": "The benchmark recorded a 25% drop."}]
client = IngestClient(sys.argv[1], sys.argv[2])
receipt = client.submit_deck(deck, evidence, cost_usd_micros=34_000)
run = client.report_run("recorded-run", "succeeded")
print(json.dumps([receipt, run]))
`, baseUrl, pipelineToken], { encoding: "utf8" });

  assert.deepEqual(JSON.parse(output), [
    {
      arxivId: "2612.01004", paperVersion: 2, state: "in_review", costUsdMicros: 34_000,
      evidence: [{ path: "/slides/0/heroStat/value", passage: "The benchmark recorded a 25% drop." }],
    },
    { runId: "recorded-run", outcome: "succeeded", message: null },
  ]);
});

test("reader responses use the latest published deck and exclude all private states", async () => {
  const feed = await fetch(baseUrl);
  assert.equal(feed.status, 200);
  const feedPage = await feed.text();
  assert.ok(feedPage.includes(paperTitle));
  assert.ok(!feedPage.includes("Private deck"));

  const published = await fetch(`${baseUrl}/p/2611.02001`);
  assert.equal(published.status, 200);
  const publishedPage = await published.text();
  assert.ok(publishedPage.includes("Approved version 2"));
  assert.ok(!publishedPage.includes("Private deck"));
  assert.ok(!publishedPage.includes("Reviewer evidence passage."));

  for (const [id] of hiddenPapers) {
    for (const path of [`/p/${id}`, `/api/papers/${id}`, `/api/og/${id}/1`]) {
      const response = await fetch(`${baseUrl}${path}`);
      assert.equal(response.status, 404, path);
      assert.ok(!(await response.text()).includes("Private deck"), path);
    }
    for (const path of ["/api/feed", "/explore", "/api/explore", `/api/search?q=${id}`]) {
      const response = await fetch(`${baseUrl}${path}`);
      assert.ok([200, 404].includes(response.status), path);
      const body = await response.text();
      assert.ok(!body.includes("Private deck") && !body.includes(id), path);
    }
  }
});

test("a reader can return from a private paper's not-found page to the feed and open a published paper", async () => {
  await withBrowserPage(async (page) => {
    const response = await page.goto(`${baseUrl}/p/2612.02001`);
    assert.equal(response?.status(), 404);
    await expect(page).toHaveURL(`${baseUrl}/p/2612.02001`);
    await expect(page.getByRole("heading", { name: "There is no deck at this address" })).toBeVisible();

    await page.getByRole("link", { name: "Go to the feed" }).click();
    await expect(page).toHaveURL(`${baseUrl}/`);
    await expect(page.getByRole("group", { name: "1 of 8" }).getByRole("heading", { name: paperTitle })).toBeVisible();

    await page.getByRole("link", { name: paperTitle }).click();
    await expect(page).toHaveURL(`${baseUrl}/p/2612.00001`);
    await page.getByRole("heading", { name: "Selective Caching for Repeated Requests", level: 1 })
      .waitFor({ state: "visible" });
  }, { javaScriptEnabled: false, viewport: { width: 375, height: 667 } });
});
