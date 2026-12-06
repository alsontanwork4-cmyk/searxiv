import { Hono } from "hono";
import { cache } from "hono/cache";
import { html, raw } from "hono/html";
import { renderCard, selectDeck } from "./catalogue.js";
import { carouselAssets } from "./deck.js";
import { page } from "./reader-shell.js";

/** @typedef {import("./catalogue.js").CatalogueEnv} FeedEnv */
/** @typedef {FeedEnv["Bindings"]["DB"]} Database */
/** @typedef {{ paperDate: string, arxivId: string }} FeedPosition */
/** @typedef {import("./catalogue.js").PublishedCard & FeedPosition & { cursor: string | null }} FeedCard */

const pageSize = 6;
const weekdaySchedule = "New papers are added on weekdays after review.";

/** @param {Database} db @param {FeedPosition} [position] */
async function readFeed(db, position) {
  const rows = db.prepare(`
    WITH cards AS (${selectDeck})
    SELECT cards.*, cursor.token AS cursor FROM cards
    LEFT JOIN feed_cursors AS cursor ON cursor.paper_date = paperDate AND cursor.arxiv_id = arxivId
    ${position ? "WHERE (paperDate, arxivId) < (?, ?)" : ""}
    ORDER BY paperDate DESC, arxivId DESC LIMIT ?
  `);
  const { results } = await rows.bind(
    ...(position ? [position.paperDate, position.arxivId] : []), pageSize + 1,
  ).all();
  const cards = /** @type {FeedCard[]} */ (results).slice(0, pageSize);
  const last = cards[pageSize - 1];
  const nextCursor = results.length > pageSize ? last.cursor ?? await cursorAfter(db, last) : null;
  return {
    items: cards.map((card) => ({ arxivId: card.arxivId, html: renderCard(card).toString() })),
    nextCursor,
  };
}

/** @param {Database} db @param {FeedPosition} position */
function cursorAfter(db, { paperDate, arxivId }) {
  return db.prepare(`
    INSERT INTO feed_cursors (paper_date, arxiv_id, token) VALUES (?, ?, ?)
    ON CONFLICT (paper_date, arxiv_id) DO UPDATE SET token = feed_cursors.token
    RETURNING token
  `).bind(paperDate, arxivId, globalThis.crypto.randomUUID()).first("token");
}

/** @type {Hono<FeedEnv>} */
export const publicFeedRoutes = new Hono();

publicFeedRoutes.use("/", cache({
  cacheName: "searxiv-feed-v1",
  cacheControl: "public, max-age=0, s-maxage=30",
  keyGenerator: (c) => {
    const cursor = c.req.query("cursor");
    return cursor === undefined ? "/api/feed" : `/api/feed?cursor=${encodeURIComponent(cursor)}`;
  },
}));

publicFeedRoutes.get("/", async (c) => {
  const cursor = c.req.query("cursor");
  if (cursor === undefined) return c.json(await readFeed(c.env.DB));

  const position = await c.env.DB.prepare(`
    SELECT paper_date AS paperDate, arxiv_id AS arxivId FROM feed_cursors WHERE token = ?
  `).bind(cursor).first();
  if (!position) return c.json({ error: "Invalid feed cursor." }, 400, { "Cache-Control": "no-store" });
  return c.json(await readFeed(c.env.DB, /** @type {FeedPosition} */ (position)));
});

/** @type {Hono<FeedEnv>} */
export const feedRoutes = new Hono();

feedRoutes.get("/", async (c) => {
  const { items, nextCursor } = await readFeed(c.env.DB);
  return page(c, "Feed", html`
    <h1>Feed</h1>
    <p>${items.length ? "Showing published decks, newest papers first." : "No decks have been published yet."}</p>
    <div class="feed-cards" data-feed-cards>${items.map((item) => raw(item.html))}</div>
    <footer id="feed-end" data-feed-cursor="${nextCursor ?? ""}" data-feed-end="${weekdaySchedule}">
      <p role="status" tabindex="-1">${nextCursor ? "Scroll for more papers." : weekdaySchedule}</p>
      ${nextCursor ? html`<button type="button" hidden>Retry</button>` : ""}
    </footer>
  `, { head: html`
    ${carouselAssets}
    <link rel="stylesheet" href="/feed.css">
    ${nextCursor ? html`<script type="module" src="/feed.js"></script>` : ""}
  ` });
});
