import assert from "node:assert/strict";
import { execFileSync, fork } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { chromium } from "playwright";
import missingLimitations from "../../contract/samples/invalid-missing-limitations.json" with { type: "json" };
import sampleDeck from "../../contract/samples/valid-all-slide-types.json" with { type: "json" };

const headline = "Cache less and still reuse work";
const pipelineToken = "local-test-pipeline-token";
const hiddenPapers = [
  ["2612.02001", "in_review"],
  ["2612.02002", "rejected"],
  ["2612.02003", "needs_regeneration"],
  ["2612.02004", "unpublished"],
];
/** @type {string} */
let baseUrl;
/** @type {string} */
let stateDirectory;
/** @type {import("node:child_process").ChildProcess | undefined} */
let worker;

before(async () => {
  stateDirectory = await mkdtemp(join(tmpdir(), "searxiv-test-"));
  execFileSync(process.execPath, ["web/seed-local.js", stateDirectory]);
  seedReviewFixtures(stateDirectory);
  const envFile = join(stateDirectory, "test.env");
  await writeFile(envFile, `PIPELINE_INGEST_TOKEN=${pipelineToken}\n`);
  const child = fork("node_modules/wrangler/bin/wrangler.js", [
    "dev", "--config", "web/wrangler.jsonc", "--local",
    "--env-file", envFile,
    "--ip", "127.0.0.1", "--port", "0", "--inspector-port", "0", "--persist-to", stateDirectory,
  ], {
    env: {
      ...process.env,
      WRANGLER_REGISTRY_PATH: join(stateDirectory, "registry"),
      WRANGLER_LOG_PATH: join(stateDirectory, "wrangler.log"),
      WRANGLER_HIDE_BANNER: "true",
      WRANGLER_SEND_METRICS: "false",
    },
    stdio: ["ignore", "pipe", "pipe", "ipc"],
  });
  worker = child;

  baseUrl = await new Promise((resolve, reject) => {
    let output = "";
    const startupTimeout = setTimeout(() => {
      reject(new Error(`Wrangler did not start:\n${output}`));
    }, 20_000);

    child.once("error", (error) => {
      clearTimeout(startupTimeout);
      reject(error);
    });
    child.once("exit", (code) => {
      clearTimeout(startupTimeout);
      reject(new Error(`Wrangler exited (${code}):\n${output}`));
    });
    child.stderr?.on("data", (chunk) => { output += chunk; });
    child.stdout?.on("data", (chunk) => { output += chunk; });
    child.on("message", (message) => {
      if (typeof message !== "string") return;
      const { event, port } = JSON.parse(message);
      if (event !== "DEV_SERVER_READY") return;
      clearTimeout(startupTimeout);
      resolve(`http://127.0.0.1:${port}`);
    });
  });
});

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

after(async () => {
  if (worker?.pid && worker.exitCode === null && worker.signalCode === null) {
    const exited = once(worker, "exit");
    worker.kill();
    await exited;
  }
  if (stateDirectory) await rm(stateDirectory, { recursive: true, force: true });
});

test("the feed serves the seeded deck headline in HTML", async () => {
  const response = await fetch(baseUrl);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/);
  assert.ok((await response.text()).includes(headline));
});

test("a paper address serves its deck in HTML or gives 404 for an unknown paper", async () => {
  const response = await fetch(`${baseUrl}/p/2612.00001`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/);
  const paperPage = await response.text();
  assert.ok(paperPage.includes("Selective Caching for Repeated Requests"));
  assert.ok(paperPage.includes(headline));

  const missingPaper = await fetch(`${baseUrl}/p/2612.99999`, { redirect: "manual" });
  assert.equal(missingPaper.status, 404);
});

test("a reader can return from a not-found page to the feed and open a paper", async () => {
  // Restricted macOS shells can run headless Chromium without its Mach port rendezvous service.
  const args = process.platform === "darwin" ? ["--single-process", "--in-process-gpu"] : [];
  const browser = await chromium.launch({ args });
  try {
    const page = await browser.newPage({ javaScriptEnabled: false, viewport: { width: 375, height: 667 } });
    const response = await page.goto(`${baseUrl}/p/2612.02001`);
    assert.equal(response?.status(), 404);
    assert.equal(page.url(), `${baseUrl}/p/2612.02001`);
    assert.ok(await page.getByRole("heading", { name: "Page not found" }).isVisible());

    await page.getByRole("link", { name: "Back to the feed" }).click();
    assert.equal(page.url(), `${baseUrl}/`);
    assert.ok(await page.getByRole("heading", { name: headline }).isVisible());

    await page.getByRole("link", { name: headline }).click();
    assert.equal(page.url(), `${baseUrl}/p/2612.00001`);
    assert.ok(await page.getByRole("heading", { name: headline, level: 1 }).isVisible());
  } finally {
    await browser.close();
  }
});

test("successful and not-found pages carry the security headers", async () => {
  for (const path of ["/", "/p/2612.00001", "/p/2612.99999", "/missing-address"]) {
    const { headers } = await fetch(`${baseUrl}${path}`);
    const csp = headers.get("content-security-policy") ?? "";
    assert.match(csp, /(?:^|; )default-src 'self'(?:;|$)/, path);
    assert.match(csp, /(?:^|; )frame-ancestors 'none'(?:;|$)/, path);
    assert.equal(headers.get("x-content-type-options"), "nosniff", path);
    assert.equal(headers.get("x-frame-options"), "DENY", path);
    assert.equal(headers.get("referrer-policy"), "no-referrer", path);
    assert.match(headers.get("strict-transport-security") ?? "", /^max-age=[1-9]\d*/, path);
    assert.match(headers.get("permissions-policy") ?? "", /camera=\(\)/, path);
  }
});

test("ingest refuses requests without the pipeline credential", async () => {
  for (const path of ["decks", "runs"]) {
    for (const headers of [undefined, { Authorization: "Bearer wrong-token" }]) {
      const response = await fetch(`${baseUrl}/api/ingest/${path}`, { method: "POST", headers });
      assert.equal(response.status, 401);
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
    errors: [{ path: "/slides", message: "A deck must include a limitations slide." }],
  });

  const deck = { ...sampleDeck, arxivId: "2612.01002" };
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
  assert.ok(feedPage.includes(headline));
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
