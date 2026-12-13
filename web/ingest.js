import { Hono } from "hono";
import { bearerAuth } from "hono/bearer-auth";
import { bodyLimit } from "hono/body-limit";
import { timingSafeEqual } from "hono/utils/buffer";
import { charges } from "./charges.js";
import { checkDeck } from "./deck_contract.js";
import { uploadFigure } from "./figures.js";
import { regenerateDeck, regenerationIngest } from "./regeneration.js";
import { selectionIngest } from "./selection.js";

/** @typedef {import("@cloudflare/workers-types").D1Database} D1Database */
/** @typedef {{ Bindings: { DB: D1Database, PIPELINE_INGEST_TOKEN?: string,
 * PREVIEW_IMAGES: import("@cloudflare/workers-types").R2Bucket } }} IngestEnv */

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
ingest.post("/figures", bodyLimit({ maxSize: 4 * 1024 * 1024 }), uploadFigure);
ingest.route("/", selectionIngest);
ingest.route("/", charges);
ingest.route("/", regenerationIngest);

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

/** @param {unknown} value @returns {value is { primaryTopic: string, abstract: string, licence?: string | null }} */
function isPaperMetadata(value) {
  return isObject(value) && typeof value.primaryTopic === "string" && !!value.primaryTopic.trim() &&
    typeof value.abstract === "string" && !!value.abstract.trim() &&
    (value.licence == null || typeof value.licence === "string");
}

/**
 * @typedef {{arxivId: string, paperVersion: number, slides: [{originalTitle: string}]}} SubmissionDeck
 * @typedef {{state: string, evidence: string, costUsdMicros: number, shelf: string | null}} DeckReceipt
 */

ingest.post("/exists", async (c) => {
  const { arxivId, paperVersion = null } = (await c.req.json().catch(() => null)) ?? {};
  if (typeof arxivId !== "string" || (paperVersion !== null && !Number.isSafeInteger(paperVersion))) {
    return c.json({ error: "Expected a paper ID and optional version." }, 422);
  }
  const stored = await c.env.DB.prepare(`
    SELECT 1 FROM decks WHERE arxiv_id = ?1 AND (?2 IS NULL OR paper_version = ?2)
  `).bind(arxivId, paperVersion).first();
  return c.json({ exists: !!stored });
});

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
  const { chargeId = null, shelf = null } = submission;
  if (shelf !== null && shelf !== "classics") return c.json({ error: "Invalid shelf." }, 422);
  const { requestId } = submission;
  if (requestId !== undefined &&
      (typeof requestId !== "number" || !Number.isSafeInteger(requestId) || typeof chargeId !== "string")) {
    return c.json({ error: "A regeneration needs a request and a settled charge." }, 422);
  }
  if (chargeId !== null) {
    const charge = typeof chargeId === "string" && await DB.prepare(`
      SELECT request_id FROM pipeline_charges WHERE id = ? AND arxiv_id = ? AND paper_version = ?
        AND settled = 1 AND cost_usd_micros = ?
    `).bind(chargeId, arxivId, paperVersion, costUsdMicros).first();
    if (!charge) return c.json({ error: "No matching settled charge." }, 422);
    if (charge.request_id !== (requestId ?? null)) return c.json({ error: "Wrong regeneration request." }, 409);
  }
  if (typeof requestId === "number" && typeof chargeId === "string") {
    const updated = await regenerateDeck(DB, requestId, deck, evidence, costUsdMicros, chargeId);
    if (!updated) return c.json({ error: "Regeneration no longer available." }, 409);
    return c.json({ arxivId, paperVersion, state: "in_review", evidence, costUsdMicros }, 201);
  }
  const metadata = paperMetadata ? [DB.prepare(`
    INSERT INTO paper_metadata (arxiv_id, paper_version, primary_topic, abstract, licence)
    SELECT ?, ?, ?, ?, ? WHERE NOT EXISTS (
      SELECT 1 FROM decks WHERE arxiv_id = ? AND paper_version = ?
    )
  `).bind(arxivId, paperVersion, paperMetadata.primaryTopic.trim(), paperMetadata.abstract.trim(), paperMetadata.licence ?? null, arxivId, paperVersion)] : [];
  const results = await DB.batch([
    DB.prepare(`
      INSERT INTO papers (arxiv_id, title, shelf) VALUES (?, ?, ?)
      ON CONFLICT (arxiv_id) DO NOTHING
    `).bind(arxivId, cover.originalTitle, shelf),
    ...metadata,
    DB.prepare(`
      INSERT INTO decks (arxiv_id, paper_version, content, evidence, cost_usd_micros, charge_id)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT (arxiv_id, paper_version) DO NOTHING
    `).bind(arxivId, paperVersion, content, JSON.stringify(evidence), costUsdMicros, chargeId),
    DB.prepare(`
      SELECT state, evidence, cost_usd_micros AS costUsdMicros,
             (SELECT shelf FROM papers WHERE arxiv_id = decks.arxiv_id) AS shelf
      FROM decks WHERE arxiv_id = ? AND paper_version = ?
    `).bind(arxivId, paperVersion),
  ]);
  const [inserted, stored] = results.slice(-2);
  const { shelf: storedShelf, ...receipt } = /** @type {DeckReceipt} */ (stored.results[0]);
  return c.json({ arxivId, paperVersion, ...receipt, ...(storedShelf && { shelf: storedShelf }), evidence: JSON.parse(receipt.evidence) },
    inserted.meta.changes === 1 ? 201 : 200);
});

const runOutcomes = new Set(["succeeded", "failed", "stopped"]);

ingest.get("/runs/today", async (c) => {
  const success = await c.env.DB.prepare(`
    SELECT 1 FROM pipeline_runs
    WHERE run_id GLOB 'weekday:' || date('now') || ':*' AND outcome = 'succeeded'
  `).first();
  c.header("Cache-Control", "no-store");
  return c.json({ succeeded: !!success });
});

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
