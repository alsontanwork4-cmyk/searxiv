import { Hono } from "hono";
import { protectGuestWrite } from "./protection.js";

/** @typedef {import("./identity.js").GuestEnv} GuestEnv */
/** @typedef {GuestEnv["Bindings"]["DB"]} Database */
/** @typedef {{ arxivId: string, liked: number, count: number }} LikeRow */

/** @type {Hono<GuestEnv>} */
export const reactionRoutes = new Hono();

export const likeCount = "(SELECT COUNT(*) FROM likes WHERE arxiv_id = deck.arxiv_id)";

/** @param {Database} db @param {string} guestId @param {string[]} paperIds */
function selectLikes(db, guestId, paperIds) {
  return db.prepare(`
    SELECT deck.arxiv_id AS arxivId,
           EXISTS (SELECT 1 FROM likes WHERE guest_id = ? AND arxiv_id = deck.arxiv_id) AS liked,
           ${likeCount} AS count
    FROM published_decks AS deck
    WHERE deck.arxiv_id IN (${paperIds.map(() => "?").join(", ")})
  `).bind(guestId, ...paperIds);
}

/** @param {LikeRow} row */
function likeState({ arxivId, liked, count }) {
  return { arxivId, liked: liked === 1, count };
}

reactionRoutes.use("*", async (c, next) => {
  c.header("Cache-Control", "private, no-store");
  await next();
});

reactionRoutes.get("/", async (c) => {
  const paperIds = [...new Set(c.req.queries("paper") ?? [])];
  if (!paperIds.length || paperIds.length > 50) return c.json({ error: "Request 1 to 50 papers." }, 400);
  const { results } = await selectLikes(c.env.DB, c.get("guest").id, paperIds).all();
  return c.json({ items: (/** @type {LikeRow[]} */ (results)).map(likeState) });
});

reactionRoutes.on(["PUT", "DELETE"], "/:arxivId", protectGuestWrite("likes", 20), async (c) => {
  const arxivId = c.req.param("arxivId");
  const guestId = c.get("guest").id;
  const db = c.env.DB;
  const mutation = c.req.method === "PUT" ? db.prepare(`
    INSERT INTO likes (guest_id, arxiv_id)
    SELECT ?, arxiv_id FROM published_decks WHERE arxiv_id = ?
    ON CONFLICT (guest_id, arxiv_id) DO NOTHING
  `) : db.prepare(`
    DELETE FROM likes WHERE guest_id = ? AND arxiv_id = ?
    AND arxiv_id IN (SELECT arxiv_id FROM published_decks)
  `);
  const [, state] = await db.batch([mutation.bind(guestId, arxivId), selectLikes(db, guestId, [arxivId])]);
  const [row] = /** @type {LikeRow[]} */ (state.results);
  if (!row) return c.json({ error: "Paper not found." }, 404);
  return c.json(likeState(row));
});
