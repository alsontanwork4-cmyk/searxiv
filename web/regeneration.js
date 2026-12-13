import { Hono } from "hono";

/** @type {Hono<import("./ingest.js").IngestEnv>} */
export const regenerationIngest = new Hono();

regenerationIngest.get("/regenerations", async (c) => {
  c.header("Cache-Control", "private, no-store");
  const { results } = await c.env.DB.prepare(`
    SELECT request_id AS requestId, arxiv_id AS arxivId, paper_version AS paperVersion, note
    FROM pending_regenerations ORDER BY request_id
  `).all();
  return c.json({ requests: results });
});

/** @param {import("./ingest.js").D1Database} db @param {number} requestId
 * @param {import("./ingest.js").SubmissionDeck} deck @param {unknown} evidence
 * @param {number} costUsdMicros @param {string} chargeId
 */
export async function regenerateDeck(db, requestId, deck, evidence, costUsdMicros, chargeId) {
  const { arxivId, paperVersion } = deck;
  const [, updated] = await db.batch([
    db.prepare(`
      INSERT INTO deck_attempts (request_id, content, evidence, cost_usd_micros, charge_id, submitted_at)
      SELECT request_id, content, evidence, cost_usd_micros, charge_id, submitted_at
      FROM pending_regenerations JOIN decks USING (arxiv_id, paper_version)
      WHERE request_id = ?1 AND arxiv_id = ?2 AND paper_version = ?3
      ON CONFLICT (request_id) DO NOTHING
    `).bind(requestId, arxivId, paperVersion),
    db.prepare(`
      UPDATE decks SET content = ?, evidence = ?, cost_usd_micros = ?, charge_id = ?,
        state = 'in_review', submitted_at = current_timestamp
      WHERE changes() = 1 AND arxiv_id = ? AND paper_version = ?
    `).bind(JSON.stringify(deck), JSON.stringify(evidence), costUsdMicros, chargeId, arxivId, paperVersion),
  ]);
  return updated.meta.changes === 1;
}
