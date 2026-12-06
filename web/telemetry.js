import { Hono } from "hono";
import { protectGuestWrite } from "./protection.js";
import { countFirstFinish, recordUsage } from "./usage-figures.js";

/** @typedef {import("./identity.js").GuestEnv} GuestEnv */

/** @type {Hono<GuestEnv>} */
export const telemetryRoutes = new Hono();

telemetryRoutes.post("/:arxivId", protectGuestWrite("reading", 120), async (c) => {
  const contentType = c.req.header("Content-Type")?.split(";")[0].trim().toLowerCase();
  if (contentType !== "application/json") return c.json({ error: "Expected JSON." }, 415);
  const { paperVersion, slide } = (await c.req.json().catch(() => null)) ?? {};
  if (!Number.isSafeInteger(paperVersion) || paperVersion < 1) return c.json({ error: "Invalid paper version." }, 400);
  if (!Number.isSafeInteger(slide) || slide < 1) return c.json({ error: "Invalid slide." }, 400);

  const db = c.env.DB;
  const arxivId = c.req.param("arxivId");
  const guestId = c.get("guest").id;
  const progress = db.prepare(`
    INSERT INTO reading_progress (guest_id, arxiv_id, furthest_slide, finished, last_seen_at, last_read_at)
    SELECT ?1, arxiv_id, ?4, ?4 = json_array_length(content, '$.slides'),
           strftime('%Y-%m-%d %H:%M:%f', 'now'),
           CASE WHEN ?4 > 1 THEN strftime('%Y-%m-%d %H:%M:%f', 'now') END
    FROM decks WHERE arxiv_id = ?2 AND paper_version = ?3 AND state = 'published'
    AND arxiv_id IN (SELECT arxiv_id FROM published_decks)
    AND ?4 <= json_array_length(content, '$.slides')
    ON CONFLICT (guest_id, arxiv_id) DO UPDATE SET
      furthest_slide = max(reading_progress.furthest_slide, excluded.furthest_slide),
      finished = max(reading_progress.finished, excluded.finished),
      last_seen_at = excluded.last_seen_at,
      last_read_at = coalesce(excluded.last_read_at, reading_progress.last_read_at)
  `).bind(guestId, arxivId, paperVersion, slide);
  const [, recorded] = await db.batch([countFirstFinish(db, guestId, arxivId, paperVersion, slide), progress]);
  if (recorded.meta.changes === 0) return c.json({ error: "Published slide not found." }, 404);
  await recordUsage(db, guestId, arxivId);
  return c.body(null, 204);
});
