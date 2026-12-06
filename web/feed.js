import { Hono } from "hono";
import { cache } from "hono/cache";
import { html, raw } from "hono/html";
import { renderCard, selectDeck } from "./catalogue.js";
import { carouselAssets } from "./deck.js";
import { sortOptions, tabOptions } from "./identity.js";
import { page } from "./reader-shell.js";

/** @typedef {import("./catalogue.js").CatalogueEnv} FeedEnv */
/** @typedef {FeedEnv["Bindings"]["DB"]} Database */
/** @typedef {{ sortPosition: string, paperDate: string, arxivId: string }} FeedPosition */
/** @typedef {import("./catalogue.js").PublishedCard & FeedPosition & { cursor: string | null }} FeedCard */
/** @typedef {{
 *   tab: keyof typeof tabOptions,
 *   sort: keyof typeof feedSortOptions,
 *   window: keyof typeof windowOptions,
 *   codeOnly: boolean,
 * }} FeedSelection */

const pageSize = 6;
const weekdaySchedule = "New papers are added on weekdays after review.";
const tabs = /** @type {[FeedSelection["tab"], string][]} */ (Object.entries(tabOptions));
const feedSortOptions = { default: "Tab order", ...sortOptions };
const windowOptions = { today: "Today", "7d": "7 days", "30d": "30 days", all: "All time" };
const daysBeforeToday = { today: 0, "7d": 6, "30d": 29 };
const feedOrderBy = "sortKey, paperDate DESC, arxivId DESC";

/** @param {Record<string, string>} query @returns {FeedSelection} */
export function feedSelection(query) {
  return {
    tab: Object.hasOwn(tabOptions, query.tab) ? /** @type {FeedSelection["tab"]} */ (query.tab) : "for-you",
    sort: Object.hasOwn(feedSortOptions, query.sort) ? /** @type {FeedSelection["sort"]} */ (query.sort) : "default",
    window: Object.hasOwn(windowOptions, query.window) ? /** @type {FeedSelection["window"]} */ (query.window) : "all",
    codeOnly: query.codeOnly === "true",
  };
}

/** @param {FeedSelection} selection */
export function feedQuery({ tab, sort, window, codeOnly }) {
  const query = new globalThis.URLSearchParams({ tab });
  if (sort !== "default") query.set("sort", sort);
  if (window !== "all") query.set("window", window);
  if (codeOnly) query.set("codeOnly", "true");
  return query;
}

const allLikes = "(SELECT COUNT(*) FROM paper_likes WHERE paper_likes.arxiv_id = cards.arxivId)";
const recentLikes = `(
  SELECT COUNT(*) FROM paper_likes WHERE paper_likes.arxiv_id = cards.arxivId
  AND created_at >= datetime('now', '-7 days')
)`;

const feedOrders = {
  "for-you": {
    // Each like adds the same weight as one day of recency.
    key: `-(COALESCE(unixepoch(paperDate) / 86400, 0) + ${allLikes})`,
    description: "Papers ranked by date and likes.",
  },
  trending: { key: `-${recentLikes}`, description: "Papers ranked by likes from the past 7 days." },
  topics: { key: "lower(COALESCE(primaryTopic, 'AI'))", description: "Papers grouped by topic." },
  newest: { key: "0", description: "Newest papers first." },
  shortest: { key: "json_extract(content, '$.readTimeSeconds')", description: "Shortest decks first." },
  longest: { key: "-json_extract(content, '$.readTimeSeconds')", description: "Longest decks first." },
};

/** @param {FeedSelection} selection */
function feedOrder({ tab, sort }) {
  if (sort !== "default") return feedOrders[sort];
  return feedOrders[tab === "fresh" ? "newest" : tab];
}

/** @param {FeedSelection} selection */
function rankedFeed(selection) {
  const { key } = feedOrder(selection);
  const dateOffset = selection.window === "all" ? null : `-${daysBeforeToday[selection.window]} days`;
  const filters = [];
  if (dateOffset !== null) filters.push("paperDate BETWEEN date('now', ?) AND date('now')");
  if (selection.codeOnly) filters.push("json_extract(content, '$.slides[#-1].links.code') IS NOT NULL");
  const sql = `
    WITH cards AS (${selectDeck}),
    ranked AS (
      SELECT cards.*, ${key} AS sortKey FROM cards
      ${filters.length ? `WHERE ${filters.join(" AND ")}` : ""}
    )
  `;
  return { sql, bindings: dateOffset === null ? [] : [dateOffset] };
}

/**
 * @param {Database} db
 * @param {FeedSelection} selection
 * @param {string | null} arxivId
 * @returns {Promise<(import("./catalogue.js").PublishedCard & { nextArxivId: string | null }) | null>}
 */
export function readFeedPaper(db, selection, arxivId) {
  const { sql, bindings } = rankedFeed(selection);
  return db.prepare(`
    ${sql},
    ordered AS (
      SELECT arxivId, paperDate, sortKey,
        LEAD(arxivId) OVER (ORDER BY ${feedOrderBy}) AS nextArxivId
      FROM ranked
    ),
    chosen AS (
      SELECT arxivId, nextArxivId FROM ordered
      WHERE (? IS NULL OR arxivId = ?)
      ORDER BY ${feedOrderBy} LIMIT 1
    )
    SELECT cards.*, chosen.nextArxivId FROM cards
    LEFT JOIN chosen USING (arxivId)
    WHERE cards.arxivId = COALESCE(?, chosen.arxivId)
  `).bind(...bindings, arxivId, arxivId, arxivId).first();
}

/** @param {Database} db @param {FeedSelection} selection @param {FeedPosition} [position] */
async function readFeed(db, selection, position) {
  const selectionKey = feedQuery(selection).toString();
  const { sql, bindings } = rankedFeed(selection);
  const rows = db.prepare(`
    ${sql},
    page AS (
      SELECT ranked.*, json_quote(sortKey) AS sortPosition FROM ranked
      ${position ? "WHERE sortKey > ? OR (sortKey = ? AND (paperDate, arxivId) < (?, ?))" : ""}
      ORDER BY ${feedOrderBy} LIMIT ?
    )
    SELECT page.*, cursor.token AS cursor FROM page
    LEFT JOIN feed_cursors AS cursor
      ON cursor.selection = ? AND cursor.sort_position = sortPosition
      AND cursor.paper_date = paperDate AND cursor.arxiv_id = arxivId
    ORDER BY ${feedOrderBy}
  `);
  const sortKey = position ? JSON.parse(position.sortPosition) : null;
  const { results } = await rows.bind(
    ...bindings,
    ...(position ? [sortKey, sortKey, position.paperDate, position.arxivId] : []), pageSize + 1, selectionKey,
  ).all();
  const cards = /** @type {FeedCard[]} */ (results).slice(0, pageSize);
  const last = cards[pageSize - 1];
  const nextCursor = results.length > pageSize ? last.cursor ?? await cursorAfter(db, selectionKey, last) : null;
  return {
    items: cards.map((card) => {
      const query = new globalThis.URLSearchParams(selectionKey);
      query.set("id", card.arxivId);
      return { arxivId: card.arxivId, html: renderCard(card, `/flow?${query}`).toString() };
    }),
    nextCursor,
  };
}

/** @param {Database} db @param {string} selection @param {FeedPosition} position */
function cursorAfter(db, selection, { sortPosition, paperDate, arxivId }) {
  return db.prepare(`
    INSERT INTO feed_cursors (selection, sort_position, paper_date, arxiv_id, token) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (selection, sort_position, paper_date, arxiv_id) DO UPDATE SET token = feed_cursors.token
    RETURNING token
  `).bind(selection, sortPosition, paperDate, arxivId, globalThis.crypto.randomUUID()).first("token");
}

/** @type {Hono<FeedEnv>} */
export const publicFeedRoutes = new Hono();

publicFeedRoutes.use("/", cache({
  cacheName: "searxiv-feed-v2",
  cacheControl: "public, max-age=0, s-maxage=30",
  keyGenerator: (c) => {
    const query = feedQuery(feedSelection(c.req.query()));
    const cursor = c.req.query("cursor");
    if (cursor !== undefined) query.set("cursor", cursor);
    return `/api/feed?${query}`;
  },
}));

publicFeedRoutes.get("/", async (c) => {
  const selection = feedSelection(c.req.query());
  const cursor = c.req.query("cursor");
  if (cursor === undefined) return c.json(await readFeed(c.env.DB, selection));

  const position = await c.env.DB.prepare(`
    SELECT sort_position AS sortPosition, paper_date AS paperDate, arxiv_id AS arxivId
    FROM feed_cursors WHERE token = ? AND selection = ?
  `).bind(cursor, feedQuery(selection).toString()).first();
  if (!position) return c.json({ error: "Invalid feed cursor." }, 400, { "Cache-Control": "no-store" });
  return c.json(await readFeed(c.env.DB, selection, /** @type {FeedPosition} */ (position)));
});

/** @type {Hono<FeedEnv>} */
export const feedRoutes = new Hono();

/** @param {string} name @param {string} label @param {Record<string, string>} options @param {string} selected */
function feedSelect(name, label, options, selected) {
  return html`
    <label>${label}
      <select name="${name}">
        ${Object.entries(options).map(([value, option]) => html`
          <option value="${value}" ${value === selected ? "selected" : ""}>${option}</option>
        `)}
      </select>
    </label>
  `;
}

feedRoutes.get("/", async (c) => {
  const selection = feedSelection(c.req.query());
  const { items, nextCursor } = await readFeed(c.env.DB, selection);
  const emptyMessage = selection.codeOnly || selection.window !== "all"
    ? "No papers match these filters." : "No decks have been published yet.";
  const results = html`
    <form class="feed-controls" action="/" method="get" autocomplete="off">
      <input type="hidden" name="tab" value="${selection.tab}">
      ${feedSelect("sort", "Sort by", feedSortOptions, selection.sort)}
      ${feedSelect("window", "Time window", windowOptions, selection.window)}
      <label>
        <input type="checkbox" name="codeOnly" value="true" ${selection.codeOnly ? "checked" : ""}>
        Papers with code only
      </label>
      <button type="submit">Apply</button>
    </form>
    <p>${items.length ? feedOrder(selection).description : emptyMessage}</p>
    <div class="feed-cards" data-feed-cards>${items.map((item) => raw(item.html))}</div>
    <footer id="feed-end" data-feed-cursor="${nextCursor ?? ""}" data-feed-end="${weekdaySchedule}">
      <p role="status" tabindex="-1">${nextCursor ? "Scroll for more papers." : weekdaySchedule}</p>
      ${nextCursor ? html`<button type="button" hidden>Retry</button>` : ""}
    </footer>
  `;
  return page(c, "Feed", html`
    <h1>Feed</h1>
    <div class="feed-tabs" role="tablist" aria-label="Feed">
      ${tabs.map(([tab, label]) => html`
        <a id="feed-tab-${tab}" role="tab" href="/?${feedQuery({ ...selection, tab })}#feed-tab-${tab}"
          aria-controls="feed-panel-${tab}" aria-selected="${tab === selection.tab ? "true" : "false"}"
          tabindex="${tab === selection.tab ? 0 : -1}">${label}</a>
      `)}
    </div>
    ${tabs.map(([tab]) => html`
      <section id="feed-panel-${tab}" role="tabpanel" aria-labelledby="feed-tab-${tab}"
        ${tab === selection.tab ? raw('tabindex="0"') : "hidden"}>
        ${tab === selection.tab ? results : ""}
      </section>
    `)}
  `, { head: html`
    ${carouselAssets}
    <link rel="stylesheet" href="/feed.css">
    <script type="module" src="/feed.js"></script>
  ` });
});
