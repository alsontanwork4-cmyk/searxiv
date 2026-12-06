import { Hono } from "hono";
import { cache } from "hono/cache";
import { html, raw } from "hono/html";
import { renderCard, selectDeck } from "./catalogue.js";
import { carouselAssets } from "./deck.js";
import { sortOptions, tabOptions } from "./identity.js";
import { page } from "./reader-shell.js";

/** @typedef {import("./identity.js").GuestEnv} FeedEnv */
/** @typedef {FeedEnv["Bindings"]["DB"]} Database */
/** @typedef {{ sortPosition: string, paperDate: string, arxivId: string }} FeedPosition */
/** @typedef {FeedPosition & { sortKey: string | number, savedScores: string | null }} FeedCursor */
/** @typedef {import("./catalogue.js").PublishedCard & FeedPosition & { cursor: string | null }} FeedCard */
/** @typedef {{
 *   tab: keyof typeof tabOptions,
 *   sort: keyof typeof feedSortOptions,
 *   window: keyof typeof windowOptions,
 *   codeOnly: boolean,
 *   hideRead: boolean,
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
    hideRead: query.hideRead === "true",
  };
}

/** @param {FeedSelection} selection */
export function feedQuery({ tab, sort, window, codeOnly, hideRead }) {
  const query = new globalThis.URLSearchParams({ tab });
  if (sort !== "default") query.set("sort", sort);
  if (window !== "all") query.set("window", window);
  if (codeOnly) query.set("codeOnly", "true");
  if (hideRead) query.set("hideRead", "true");
  return query;
}

const allLikes = "(SELECT COUNT(DISTINCT guest_id) FROM feed_likes WHERE arxiv_id = cards.arxivId)";
const recentLikes = `(
  SELECT COUNT(DISTINCT guest_id) FROM feed_likes WHERE arxiv_id = cards.arxivId
  AND liked_at >= datetime('now', '-7 days')
)`;
const recentReaders = `(
  SELECT COUNT(*) FROM reading_progress WHERE arxiv_id = cards.arxivId
  AND last_read_at >= datetime('now', '-7 days')
)`;
// One like weighs as much as a day of recency. Each recently read paper adds two days to its topic.
const dateAndLikes = `COALESCE(unixepoch(paperDate) / 86400, 0) + ${allLikes}`;

const feedOrders = {
  "for-you": {
    key: `-(${dateAndLikes})`,
    description: "Papers ranked by date, likes and your reading history.",
  },
  trending: {
    key: `-(${recentReaders} + ${recentLikes})`,
    description: "Papers ranked by readers and likes from the past 7 days.",
  },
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
function usesReadingOrder({ tab, sort }) {
  return tab === "for-you" && sort === "default";
}

/** @param {FeedSelection} selection @param {string | null} guestId */
function cursorSelection(selection, guestId) {
  const query = feedQuery(selection).toString();
  return guestId ? `${guestId}:${query}` : query;
}

/**
 * @param {FeedSelection} selection
 * @param {string | null} guestId
 * @param {string | null} savedScores
 * @param {string | null} [currentPaper]
 */
function rankedFeed(selection, guestId, savedScores, currentPaper = null) {
  const useReadingOrder = guestId && usesReadingOrder(selection);
  const key = useReadingOrder
    ? `-(${dateAndLikes} + 2 * COALESCE(affinity.value, 0))`
    : feedOrder(selection).key;
  const dateOffset = selection.window === "all" ? null : `-${daysBeforeToday[selection.window]} days`;
  const filters = [];
  if (dateOffset !== null) filters.push("paperDate BETWEEN date('now', ?) AND date('now')");
  if (selection.codeOnly) filters.push("json_extract(content, '$.slides[#-1].links.code') IS NOT NULL");
  const hideRead = selection.hideRead && guestId;
  // Flow needs the current paper's position even after it has entered reading history.
  if (hideRead) filters.push(`(cards.arxivId IS ? OR NOT EXISTS (
    SELECT 1 FROM reading_progress WHERE guest_id = ? AND arxiv_id = cards.arxivId
    AND last_read_at IS NOT NULL
  ))`);
  const sql = `
    WITH cards AS (${selectDeck}),
    feed_likes AS (
      SELECT guest_id, arxiv_id, liked_at FROM likes
      UNION ALL
      SELECT guest_id, arxiv_id, created_at FROM paper_likes
    ),
    reader_topics AS (
      SELECT metadata.primary_topic, COUNT(*) AS reads
      FROM reading_progress AS progress
      JOIN published_decks AS deck ON deck.arxiv_id = progress.arxiv_id
      JOIN paper_metadata AS metadata
        ON metadata.arxiv_id = deck.arxiv_id AND metadata.paper_version = deck.paper_version
      WHERE progress.guest_id = ? AND progress.last_read_at >= datetime('now', '-30 days')
      GROUP BY metadata.primary_topic
    ),
    topic_scores AS (
      SELECT COALESCE(?, (SELECT json_group_object(primary_topic, reads) FROM reader_topics)) AS scores
    ),
    ranked AS (
      SELECT cards.*, ${key} AS sortKey ${useReadingOrder ? ", topic_scores.scores" : ""} FROM cards
      ${useReadingOrder ? `CROSS JOIN topic_scores
      LEFT JOIN json_each(topic_scores.scores) AS affinity ON affinity.key = cards.primaryTopic` : ""}
      ${filters.length ? `WHERE ${filters.join(" AND ")}` : ""}
    )
  `;
  const bindings = [
    useReadingOrder ? guestId : null, savedScores,
    ...(dateOffset === null ? [] : [dateOffset]),
    ...(hideRead ? [currentPaper, guestId] : []),
  ];
  return { sql, bindings, useReadingOrder };
}

/**
 * @param {Database} db
 * @param {FeedSelection} selection
 * @param {string} guestId
 * @param {string | null} arxivId
 * @param {string | undefined} cursor
 */
export async function readFeedPaper(db, selection, guestId, arxivId, cursor) {
  const position = cursor && usesReadingOrder(selection)
    ? await findFeedCursor(db, cursorSelection(selection, guestId), cursor) : null;
  const { sql, bindings } = rankedFeed(selection, guestId, position?.savedScores ?? null, arxivId);
  /** @type {(import("./catalogue.js").PublishedCard & { previousArxivId: string | null, nextArxivId: string | null }) | null} */
  const paper = await db.prepare(`
    ${sql},
    ordered AS (
      SELECT arxivId, paperDate, sortKey,
        LAG(arxivId) OVER (ORDER BY ${feedOrderBy}) AS previousArxivId,
        LEAD(arxivId) OVER (ORDER BY ${feedOrderBy}) AS nextArxivId
      FROM ranked
    ),
    chosen AS (
      SELECT arxivId, previousArxivId, nextArxivId FROM ordered
      WHERE (? IS NULL OR arxivId = ?)
      ORDER BY ${feedOrderBy} LIMIT 1
    )
    SELECT cards.*, chosen.previousArxivId, chosen.nextArxivId FROM cards
    LEFT JOIN chosen USING (arxivId)
    WHERE cards.arxivId = COALESCE(?, chosen.arxivId)
  `).bind(...bindings, arxivId, arxivId, arxivId).first();
  return { paper, cursor: position ? cursor : undefined };
}

/** @param {Database} db @param {FeedSelection} selection @param {string | null} guestId
 * @param {FeedCursor} [position] */
async function readFeed(db, selection, guestId, position) {
  const selectionKey = cursorSelection(selection, guestId);
  const { sql, bindings, useReadingOrder } = rankedFeed(selection, guestId, position?.savedScores ?? null);
  const rows = db.prepare(`
    ${sql},
    page AS (
      SELECT ranked.*, ${useReadingOrder ? "json_array(sortKey, json(scores))" : "json_quote(sortKey)"} AS sortPosition
      FROM ranked
      ${position ? "WHERE sortKey > ? OR (sortKey = ? AND (paperDate, arxivId) < (?, ?))" : ""}
      ORDER BY ${feedOrderBy} LIMIT ?
    )
    SELECT page.*, cursor.token AS cursor FROM page
    LEFT JOIN feed_cursors AS cursor
      ON cursor.selection = ? AND cursor.sort_position = sortPosition
      AND cursor.paper_date = paperDate AND cursor.arxiv_id = arxivId
    ORDER BY ${feedOrderBy}
  `);
  const { results } = await rows.bind(
    ...bindings,
    ...(position ? [position.sortKey, position.sortKey, position.paperDate, position.arxivId] : []),
    pageSize + 1, selectionKey,
  ).all();
  const cards = /** @type {FeedCard[]} */ (results).slice(0, pageSize);
  const last = cards.at(-1);
  const hasNextPage = results.length > pageSize;
  // For you links use the same topic scores as paging, even on the last page.
  const cursor = last && (hasNextPage || useReadingOrder)
    ? last.cursor ?? await cursorAfter(db, selectionKey, last) : null;
  return {
    items: cards.map((card) => {
      const query = feedQuery(selection);
      query.set("id", card.arxivId);
      if (useReadingOrder && cursor) query.set("cursor", cursor);
      return { arxivId: card.arxivId, html: renderCard(card, `/flow?${query}`).toString() };
    }),
    nextCursor: hasNextPage ? cursor : null,
  };
}

/** @param {Database} db @param {string} selection @param {FeedPosition} position @returns {Promise<string | null>} */
function cursorAfter(db, selection, { sortPosition, paperDate, arxivId }) {
  return db.prepare(`
    INSERT INTO feed_cursors (selection, sort_position, paper_date, arxiv_id, token) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (selection, sort_position, paper_date, arxiv_id) DO UPDATE SET token = feed_cursors.token
    RETURNING token
  `).bind(selection, sortPosition, paperDate, arxivId, globalThis.crypto.randomUUID()).first("token");
}

/** @param {Database} db @param {string} selection @param {string} token @returns {Promise<FeedCursor | null>} */
async function findFeedCursor(db, selection, token) {
  /** @type {FeedPosition | null} */
  const position = await db.prepare(`
    SELECT sort_position AS sortPosition, paper_date AS paperDate, arxiv_id AS arxivId
    FROM feed_cursors WHERE token = ? AND selection = ?
  `).bind(token, selection).first();
  if (!position) return null;

  const cursorKey = JSON.parse(position.sortPosition);
  const [sortKey, scores] = Array.isArray(cursorKey) ? cursorKey : [cursorKey, null];
  return { ...position, sortKey, savedScores: scores === null ? null : JSON.stringify(scores) };
}

/** @type {Hono<FeedEnv>} */
export const publicFeedRoutes = new Hono();

publicFeedRoutes.use("/", cache({
  cacheName: "searxiv-feed-v3",
  cacheControl: "public, max-age=0, s-maxage=30",
  keyGenerator: (c) => {
    const query = feedQuery({ ...feedSelection(c.req.query()), hideRead: false });
    const cursor = c.req.query("cursor");
    if (cursor !== undefined) query.set("cursor", cursor);
    return `/api/feed?${query}`;
  },
}));

/** @param {import("hono").Context<FeedEnv>} c @param {FeedSelection} selection @param {string | null} guestId */
async function feedPage(c, selection, guestId) {
  const cursor = c.req.query("cursor");
  if (cursor === undefined) return c.json(await readFeed(c.env.DB, selection, guestId));

  const position = await findFeedCursor(c.env.DB, cursorSelection(selection, guestId), cursor);
  if (!position) return c.json({ error: "Invalid feed cursor." }, 400, {
    "Cache-Control": guestId ? "private, no-store" : "no-store",
  });
  return c.json(await readFeed(c.env.DB, selection, guestId, position));
}

publicFeedRoutes.get("/", (c) => feedPage(c, { ...feedSelection(c.req.query()), hideRead: false }, null));

/** @type {Hono<FeedEnv>} */
export const feedRoutes = new Hono();

feedRoutes.get("/api/feed/personal", (c) => {
  c.header("Cache-Control", "private, no-store");
  return feedPage(c, feedSelection(c.req.query()), c.get("guest").id);
});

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
  const guestId = selection.hideRead || usesReadingOrder(selection) ? c.get("guest").id : null;
  const { items, nextCursor } = await readFeed(c.env.DB, selection, guestId);
  const emptyMessage = selection.codeOnly || selection.hideRead || selection.window !== "all"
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
      <label>
        <input type="checkbox" name="hideRead" value="true" ${selection.hideRead ? "checked" : ""}>
        Hide read papers
      </label>
      <button type="submit">Apply</button>
    </form>
    <p>${items.length ? feedOrder(selection).description : emptyMessage}</p>
    <div class="feed-cards" data-feed-cards>${items.map((item) => raw(item.html))}</div>
    <footer id="feed-end" data-feed-cursor="${nextCursor ?? ""}" data-feed-end="${weekdaySchedule}"
      data-feed-endpoint="${guestId ? "/api/feed/personal" : "/api/feed"}">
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
