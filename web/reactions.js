import { Hono } from "hono";
import { likeCount, selectPublishedTopics } from "./catalogue.js";
import { protectGuestWrite } from "./protection.js";
import { countUsageWrite } from "./usage-figures.js";

/** @typedef {import("./identity.js").GuestEnv} GuestEnv */
/** @typedef {GuestEnv["Bindings"]["DB"]} Database */
/** @typedef {{ arxivId: string, liked: number, count: number }} LikeRow */

/** @type {Hono<GuestEnv>} */
export const reactionRoutes = new Hono();

/** @type {Hono<GuestEnv>} */
export const hideRoutes = new Hono();
export const protectHideWrite = protectGuestWrite("hides", 20);

/** @typedef {"followed" | "muted"} TopicState */
/** @typedef {{ topic: string, state: TopicState | null }} TopicChoice */

/** @param {Database} db @param {string} guestId */
export async function topicChoices(db, guestId) {
  const { results } = await db.prepare(`
    WITH topics AS (
      ${selectPublishedTopics}
      UNION SELECT topic FROM topic_preferences WHERE guest_id = ?
    )
    SELECT topics.topic, preference.state FROM topics
    LEFT JOIN topic_preferences AS preference ON preference.topic = topics.topic AND preference.guest_id = ?
    ORDER BY topics.topic COLLATE NOCASE, topics.topic
  `).bind(guestId, guestId).all();
  return /** @type {TopicChoice[]} */ (results);
}

/** @param {Database} db @param {string} guestId @param {string} topic @param {TopicState | "clear"} state */
export function setTopicChoice(db, guestId, topic, state) {
  return state === "clear"
    ? db.prepare("DELETE FROM topic_preferences WHERE guest_id = ? AND topic = ?").bind(guestId, topic).run()
    : db.prepare(`
        INSERT INTO topic_preferences (guest_id, topic, state)
        SELECT ?, topic, ? FROM (${selectPublishedTopics}) WHERE topic = ?
        ON CONFLICT (guest_id, topic) DO UPDATE SET state = excluded.state
      `).bind(guestId, state, topic).run();
}

/** @param {Database} db @param {string} guestId @param {string} arxivId @param {boolean} hidden */
export async function setPaperHidden(db, guestId, arxivId, hidden) {
  if (!hidden) {
    await db.prepare("DELETE FROM paper_hides WHERE guest_id = ? AND arxiv_id = ?").bind(guestId, arxivId).run();
    return true;
  }
  const result = await db.prepare(`
    INSERT INTO paper_hides (guest_id, arxiv_id)
    SELECT ?, arxiv_id FROM published_decks WHERE arxiv_id = ?
    ON CONFLICT (guest_id, arxiv_id) DO UPDATE SET arxiv_id = excluded.arxiv_id
    RETURNING arxiv_id
  `).bind(guestId, arxivId).first();
  return result !== null;
}

/** @param {Database} db @param {string} guestId @param {string} arxivId */
export function hiddenPaper(db, guestId, arxivId) {
  return db.prepare("SELECT arxiv_id FROM paper_hides WHERE guest_id = ? AND arxiv_id = ?")
    .bind(guestId, arxivId).first("arxiv_id");
}

hideRoutes.on(["PUT", "DELETE"], "/:arxivId", protectHideWrite, async (c) => {
  const arxivId = c.req.param("arxivId");
  const hidden = c.req.method === "PUT";
  const saved = await setPaperHidden(c.env.DB, c.get("guest").id, arxivId, hidden);
  if (!saved) return c.json({ error: "Paper not found." }, 404);
  return c.json({ arxivId, hidden });
});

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
  const results = await db.batch([
    mutation.bind(guestId, arxivId),
    ...(c.req.method === "PUT" ? [countUsageWrite(db, "likes")] : []),
    selectLikes(db, guestId, [arxivId]),
  ]);
  const [state] = results.slice(-1);
  const [row] = /** @type {LikeRow[]} */ (state.results);
  if (!row) return c.json({ error: "Paper not found." }, 404);
  return c.json(likeState(row));
});
