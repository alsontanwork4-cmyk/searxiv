import { Hono } from "hono";
import schema from "../contract/deck.schema.json" with { type: "json" };

/** @type {Hono<import("./ingest.js").IngestEnv>} */
export const charges = new Hono();
const paperId = new RegExp(schema.properties.arxivId.pattern);

/** @param {unknown} value */
function positiveInteger(value) {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

charges.post("/charges", async (c) => {
  const { arxivId, paperVersion, reserveUsdMicros, dailyLimitUsdMicros, requestId = null } =
    (await c.req.json().catch(() => null)) ?? {};
  if (typeof arxivId !== "string" || !paperId.test(arxivId) || !positiveInteger(paperVersion) ||
      (requestId !== null && !positiveInteger(requestId)) ||
      !positiveInteger(reserveUsdMicros) || !positiveInteger(dailyLimitUsdMicros)) {
    return c.json({ error: "Expected a paper version and positive whole USD microdollars." }, 422);
  }
  const db = c.env.DB;
  if (requestId !== null) {
    // A broken generation must not bill the same reviewer request every weekday.
    const restored = await db.prepare(`
      UPDATE decks SET state = 'in_review'
      WHERE arxiv_id = ?1 AND paper_version = ?2 AND EXISTS (
        SELECT 1 FROM pending_regenerations WHERE request_id = ?3 AND arxiv_id = ?1 AND paper_version = ?2
      ) AND (SELECT count(*) FROM pipeline_charges WHERE request_id = ?3) >= 2
    `).bind(arxivId, paperVersion, requestId).run();
    if (restored.meta.changes) return c.json({ exhausted: true });
  }
  const chargeId = globalThis.crypto.randomUUID();
  // One conditional insert keeps overlapping jobs inside the same UTC day's budget.
  const result = await db.prepare(`
    INSERT INTO pipeline_charges (id, arxiv_id, paper_version, cost_usd_micros, daily_limit_usd_micros, request_id)
    SELECT ?1, ?2, ?3, ?4, ?5, ?6
    WHERE (?6 IS NULL OR (
      EXISTS (SELECT 1 FROM pending_regenerations WHERE request_id = ?6 AND arxiv_id = ?2 AND paper_version = ?3)
      AND (SELECT count(*) FROM pipeline_charges WHERE request_id = ?6) < 2
    )) AND ?4 <= ?5
      - (SELECT coalesce(sum(cost_usd_micros), 0) FROM pipeline_charges WHERE created_at >= date('now'))
      - (SELECT coalesce(sum(cost_usd_micros), 0) FROM deck_attempts WHERE charge_id IS NULL AND submitted_at >= date('now'))
      - (SELECT coalesce(sum(cost_usd_micros), 0) FROM decks WHERE charge_id IS NULL AND submitted_at >= date('now'))
  `).bind(chargeId, arxivId, paperVersion, reserveUsdMicros, dailyLimitUsdMicros, requestId).run();
  return result.meta.changes ? c.json({ chargeId }, 201) : c.json({ stopped: true });
});

charges.post("/charges/settle", async (c) => {
  const { chargeId, costUsdMicros } = (await c.req.json().catch(() => null)) ?? {};
  if (typeof chargeId !== "string" || !(costUsdMicros === 0 || positiveInteger(costUsdMicros))) {
    return c.json({ error: "Expected a charge ID and whole USD microdollars." }, 422);
  }
  const result = await c.env.DB.prepare(`
    UPDATE pipeline_charges SET cost_usd_micros = ?, settled = 1 WHERE id = ? AND settled = 0
  `).bind(costUsdMicros, chargeId).run();
  return result.meta.changes ? c.json({ chargeId }) : c.json({ error: "No open charge." }, 409);
});
