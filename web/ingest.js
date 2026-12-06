import { Hono } from "hono";
import { bearerAuth } from "hono/bearer-auth";
import { timingSafeEqual } from "hono/utils/buffer";
import { checkDeck } from "./deck_contract.js";

/** @typedef {import("@cloudflare/workers-types").D1Database} D1Database */
/** @typedef {{ Bindings: { DB: D1Database, PIPELINE_INGEST_TOKEN?: string } }} IngestEnv */

/** @type {Hono<IngestEnv>} */
export const ingest = new Hono();

const invalidCredential = { message: { error: "Invalid pipeline credential." } };

/** @type {import("hono").MiddlewareHandler<IngestEnv>} */
const authenticatePipeline = bearerAuth({
  verifyToken: (token, { env }) =>
    !!env.PIPELINE_INGEST_TOKEN && timingSafeEqual(token, env.PIPELINE_INGEST_TOKEN),
  noAuthenticationHeader: invalidCredential,
  invalidAuthenticationHeader: invalidCredential,
  invalidToken: invalidCredential,
});

ingest.use("*", authenticatePipeline);

/** @param {unknown} value @returns {value is Record<string, unknown>} */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** @param {unknown} value */
function isEvidence(value) {
  return Array.isArray(value) && value.every((entry) => {
    if (!isObject(entry) || typeof entry.path !== "string" || !entry.path.startsWith("/")) return false;
    const hasPassage = typeof entry.passage === "string" && entry.passage.trim().length > 0;
    if (entry.status === undefined) return hasPassage;
    if (typeof entry.value !== "string" || !entry.value.trim()) return false;
    return (entry.status === "supported" && hasPassage) ||
      (entry.status === "suspicious" && entry.passage === null);
  });
}

/** @param {unknown} value @returns {value is { primaryTopic: string, abstract: string }} */
function isPaperMetadata(value) {
  return isObject(value) && typeof value.primaryTopic === "string" && !!value.primaryTopic.trim() &&
    typeof value.abstract === "string" && !!value.abstract.trim();
}

/**
 * @typedef {{arxivId: string, paperVersion: number, slides: [{originalTitle: string}]}} SubmissionDeck
 * @typedef {{state: string, evidence: string, costUsdMicros: number}} DeckReceipt
 */

ingest.post("/decks", async (c) => {
  const submission = await c.req.json().catch(() => null);
  if (!isObject(submission)) return c.json({ error: "Expected a JSON submission object." }, 400);

  const { evidence, costUsdMicros, paperMetadata } = submission;
  // Validate the stored JSON representation, including numbers outside JavaScript's finite range.
  const content = JSON.stringify(submission.deck ?? null);
  const deck = JSON.parse(content);
  const { valid, errors } = checkDeck(deck);
  if (!valid) return c.json({ error: "Deck contract failed.", errors }, 422);
  if (!isEvidence(evidence) || typeof costUsdMicros !== "number" ||
      !Number.isSafeInteger(costUsdMicros) || costUsdMicros < 0) {
    return c.json({ error: "Provide evidence passages and a cost in whole USD microdollars." }, 422);
  }
  if (paperMetadata !== undefined && !isPaperMetadata(paperMetadata)) {
    return c.json({ error: "Paper metadata requires a primary topic and an abstract." }, 422);
  }

  const { arxivId, paperVersion, slides: [cover] } = /** @type {SubmissionDeck} */ (deck);
  const { DB } = c.env;
  const metadata = paperMetadata ? [DB.prepare(`
    INSERT INTO paper_metadata (arxiv_id, paper_version, primary_topic, abstract)
    SELECT ?, ?, ?, ? WHERE NOT EXISTS (
      SELECT 1 FROM decks WHERE arxiv_id = ? AND paper_version = ?
    )
  `).bind(arxivId, paperVersion, paperMetadata.primaryTopic.trim(), paperMetadata.abstract.trim(), arxivId, paperVersion)] : [];
  const results = await DB.batch([
    DB.prepare(`
      INSERT INTO papers (arxiv_id, title) VALUES (?, ?)
      ON CONFLICT (arxiv_id) DO NOTHING
    `).bind(arxivId, cover.originalTitle),
    ...metadata,
    DB.prepare(`
      INSERT INTO decks (arxiv_id, paper_version, content, evidence, cost_usd_micros)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT (arxiv_id, paper_version) DO NOTHING
    `).bind(arxivId, paperVersion, content, JSON.stringify(evidence), costUsdMicros),
    DB.prepare(`
      SELECT state, evidence, cost_usd_micros AS costUsdMicros
      FROM decks WHERE arxiv_id = ? AND paper_version = ?
    `).bind(arxivId, paperVersion),
  ]);
  const [inserted, stored] = results.slice(-2);
  const receipt = /** @type {DeckReceipt} */ (stored.results[0]);
  return c.json({ arxivId, paperVersion, ...receipt, evidence: JSON.parse(receipt.evidence) },
    inserted.meta.changes === 1 ? 201 : 200);
});

const runOutcomes = new Set(["succeeded", "failed", "stopped"]);

ingest.post("/runs", async (c) => {
  const report = await c.req.json().catch(() => null);
  if (!isObject(report)) return c.json({ error: "Expected a JSON run report object." }, 400);

  const { runId, outcome, message = null } = report;
  if (typeof runId !== "string" || !runId.trim() ||
      typeof outcome !== "string" || !runOutcomes.has(outcome) ||
      (message !== null && typeof message !== "string")) {
    return c.json({ error: "Provide a run ID, a recognized outcome, and an optional message." }, 422);
  }

  const receipt = await c.env.DB.prepare(`
    INSERT INTO pipeline_runs (run_id, outcome, message) VALUES (?, ?, ?)
    ON CONFLICT (run_id) DO UPDATE SET
      outcome = excluded.outcome, message = excluded.message, reported_at = CURRENT_TIMESTAMP
    RETURNING run_id AS runId, outcome, message
  `).bind(runId, outcome, message).first();

  return c.json(receipt);
});
