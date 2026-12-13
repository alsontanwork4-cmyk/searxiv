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
  const { arxivId, paperVersion, reserveUsdMicros, dailyLimitUsdMicros, requestId = null,
    billing = "metered", model = null, effort = null } =
    (await c.req.json().catch(() => null)) ?? {};
  const subscription = billing === "subscription";
  if (typeof arxivId !== "string" || !paperId.test(arxivId) || !positiveInteger(paperVersion) ||
      (requestId !== null && !positiveInteger(requestId)) ||
      (model !== null && (typeof model !== "string" || !model.trim() || model.length > 128)) ||
      (effort !== null && (typeof effort !== "string" || effort.length > 32)) ||
      (subscription ? !model || reserveUsdMicros != null || dailyLimitUsdMicros != null :
        billing !== "metered" || !positiveInteger(reserveUsdMicros) || !positiveInteger(dailyLimitUsdMicros))) {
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
    INSERT INTO pipeline_charges (id, arxiv_id, paper_version, cost_usd_micros, daily_limit_usd_micros, request_id, model, effort)
    SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8
    WHERE (?6 IS NULL OR (
      EXISTS (SELECT 1 FROM pending_regenerations WHERE request_id = ?6 AND arxiv_id = ?2 AND paper_version = ?3)
      AND (SELECT count(*) FROM pipeline_charges WHERE request_id = ?6) < 2
    )) AND (?5 IS NULL OR ?4 <= ?5
      - (SELECT coalesce(sum(cost_usd_micros), 0) FROM pipeline_charges WHERE created_at >= date('now'))
      - (SELECT coalesce(sum(cost_usd_micros), 0) FROM deck_attempts WHERE charge_id IS NULL AND submitted_at >= date('now'))
      - (SELECT coalesce(sum(cost_usd_micros), 0) FROM decks WHERE charge_id IS NULL AND submitted_at >= date('now')))
  `).bind(chargeId, arxivId, paperVersion, subscription ? 0 : reserveUsdMicros,
    subscription ? null : dailyLimitUsdMicros, requestId, model, effort).run();
  return result.meta.changes ? c.json({ chargeId }, 201) : c.json({ stopped: true });
});

charges.post("/charges/settle", async (c) => {
  const { chargeId, costUsdMicros, inputTokens = null, outputTokens = null } = (await c.req.json().catch(() => null)) ?? {};
  if (typeof chargeId !== "string" || !(costUsdMicros === 0 || positiveInteger(costUsdMicros)) ||
      [inputTokens, outputTokens].some((n) => n !== null && n !== 0 && !positiveInteger(n))) {
    return c.json({ error: "Expected a charge ID and whole USD microdollars." }, 422);
  }
  const result = await c.env.DB.prepare(`
    UPDATE pipeline_charges SET cost_usd_micros = ?1, settled = 1, input_tokens = ?2, output_tokens = ?3
    WHERE id = ?4 AND settled = 0 AND (daily_limit_usd_micros IS NOT NULL OR ?1 = 0)
  `).bind(costUsdMicros, inputTokens, outputTokens, chargeId).run();
  return result.meta.changes ? c.json({ chargeId }) : c.json({ error: "No open charge." }, 409);
});
