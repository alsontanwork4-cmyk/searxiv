import { Hono } from "hono";
import { protectGuestWrite } from "./protection.js";

/** @type {Hono<import("./identity.js").GuestEnv>} */
export const sharingRoutes = new Hono();

sharingRoutes.post("/:arxivId/share", protectGuestWrite("shares", 20), async (c) => {
  const count = await c.env.DB.prepare(`
    INSERT INTO paper_shares (arxiv_id, share_count)
    SELECT arxiv_id, 1 FROM published_decks WHERE arxiv_id = ?
    ON CONFLICT (arxiv_id) DO UPDATE SET share_count = paper_shares.share_count + 1
    RETURNING share_count
  `).bind(c.req.param("arxivId")).first("share_count");
  if (count === null) return c.json({ error: "Published paper not found." }, 404);
  return c.json({ count });
});
