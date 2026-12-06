import { Hono } from "hono";
import { cache } from "hono/cache";
import { csrf } from "hono/csrf";
import { html, raw } from "hono/html";
import { renderCard, selectDeck } from "./catalogue.js";
import { carouselAssets } from "./deck.js";
import { findGuest, sortOptions, tabOptions } from "./identity.js";
import { hiddenPaper, setPaperHidden, setTopicChoice, topicChoices } from "./reactions.js";
import { page } from "./reader-shell.js";

/** @typedef {import("./identity.js").GuestEnv} FeedEnv */
/** @typedef {FeedEnv["Bindings"]["DB"]} Database */
/** @typedef {{ sortPosition: string, paperDate: string, arxivId: string }} FeedPosition */
/** @typedef {import("./catalogue.js").PublishedCard & FeedPosition & { cursor: string | null }} FeedCard */
/** @typedef {{
 *   tab: keyof typeof tabOptions,
 *   sort: keyof typeof sortOptions,
 *   window: keyof typeof windowOptions,
 *   codeOnly: boolean,
 * }} FeedSelection */

const pageSize = 6;
const weekdaySchedule = "New papers are added on weekdays after review.";
const tabs = /** @type {[FeedSelection["tab"], string][]} */ (Object.entries(tabOptions));
const windowOptions = { today: "Today", "7d": "7 days", "30d": "30 days", all: "All time" };
const daysBeforeToday = { today: 0, "7d": 6, "30d": 29 };

/**
 * @param {Record<string, string>} query
 * @param {import("./identity.js").Preferences | null} [preferences]
 * @returns {FeedSelection}
 */
function feedSelection(query, preferences) {
  const tab = query.tab ?? preferences?.defaultTab ?? "for-you";
  const sort = query.sort ?? preferences?.defaultSort ?? "default";
  return {
    tab: Object.hasOwn(tabOptions, tab) ? /** @type {FeedSelection["tab"]} */ (tab) : "for-you",
    sort: Object.hasOwn(sortOptions, sort) ? /** @type {FeedSelection["sort"]} */ (sort) : "default",
    window: Object.hasOwn(windowOptions, query.window) ? /** @type {FeedSelection["window"]} */ (query.window) : "all",
    codeOnly: query.codeOnly === "true",
  };
}

/** @param {FeedSelection} selection @param {{ omitTabOrder?: boolean }} [options] */
function feedQuery({ tab, sort, window, codeOnly }, { omitTabOrder = false } = {}) {
  const query = new globalThis.URLSearchParams({ tab });
  if (!omitTabOrder || sort !== "default") query.set("sort", sort);
  if (window !== "all") query.set("window", window);
  if (codeOnly) query.set("codeOnly", "true");
  return query;
}

/** @param {FeedSelection} selection */
function cursorSelection(selection) {
  // Preserve selection keys used by existing cursors.
  return feedQuery(selection, { omitTabOrder: true }).toString();
}

const allLikes = "(SELECT COUNT(*) FROM paper_likes WHERE paper_likes.arxiv_id = cards.arxivId)";
const cardTopic = "COALESCE(cards.primaryTopic, 'AI')";
const recentLikes = `(
  SELECT COUNT(*) FROM paper_likes WHERE paper_likes.arxiv_id = cards.arxivId
  AND created_at >= datetime('now', '-7 days')
)`;

const feedOrders = {
  "for-you": {
    // Each like adds a day of recency. Each hidden paper subtracts a week for its topic.
    key: `-(COALESCE(unixepoch(paperDate) / 86400, 0) + ${allLikes} - 7 * COALESCE(hidden_topics.count, 0))`,
    description: "Papers ranked by date, likes and papers you hide.",
  },
  trending: { key: `-${recentLikes}`, description: "Papers ranked by likes from the past 7 days." },
  topics: { key: `lower(${cardTopic})`, description: "Papers grouped by topic." },
  newest: { key: "0", description: "Newest papers first." },
  shortest: { key: "json_extract(content, '$.readTimeSeconds')", description: "Shortest decks first." },
  longest: { key: "-json_extract(content, '$.readTimeSeconds')", description: "Longest decks first." },
};

/** @param {FeedSelection} selection */
function feedOrder({ tab, sort }) {
  if (sort !== "default") return feedOrders[sort];
  return feedOrders[tab === "fresh" ? "newest" : tab];
}

/** @param {Database} db @param {FeedSelection} selection @param {string | null} guestId @param {FeedPosition} [position] */
async function readFeed(db, selection, guestId, position) {
  const selectionKey = cursorSelection(selection);
  const { key } = feedOrder(selection);
  const usesHideRanking = selection.tab === "for-you" && selection.sort === "default";
  const dateOffset = selection.window === "all" ? null : `-${daysBeforeToday[selection.window]} days`;
  const filters = ["NOT EXISTS (SELECT 1 FROM hidden WHERE hidden.arxivId = cards.arxivId)"];
  const topicState = selection.tab === "topics" ? "followed" : "muted";
  const filtersByTopic = selection.tab === "topics" || selection.tab === "for-you";
  if (filtersByTopic) {
    filters.push(`${selection.tab === "topics" ? "" : "NOT "}EXISTS (
      SELECT 1 FROM topic_preferences AS preference
      WHERE preference.guest_id = ? AND preference.state = ?
        AND preference.topic = ${cardTopic}
    )`);
  }
  if (dateOffset !== null) filters.push("paperDate BETWEEN date('now', ?) AND date('now')");
  if (selection.codeOnly) filters.push("json_extract(content, '$.slides[#-1].links.code') IS NOT NULL");
  const rows = db.prepare(`
    WITH cards AS (${selectDeck}),
    hidden AS (
      SELECT arxiv_id AS arxivId FROM paper_hides WHERE guest_id = ?
    ),
    hidden_topics AS (
      SELECT ${cardTopic} AS topic, COUNT(*) AS count
      FROM cards JOIN hidden USING (arxivId)
      GROUP BY topic
    ),
    ranked AS (
      SELECT cards.*, ${key} AS sortKey FROM cards
      ${usesHideRanking ? `LEFT JOIN hidden_topics ON hidden_topics.topic = ${cardTopic}` : ""}
      WHERE ${filters.join(" AND ")}
    ),
    page AS (
      SELECT ranked.*, json_quote(sortKey) AS sortPosition FROM ranked
      ${position ? "WHERE sortKey > ? OR (sortKey = ? AND (paperDate, arxivId) < (?, ?))" : ""}
      ORDER BY sortKey, paperDate DESC, arxivId DESC LIMIT ?
    )
    SELECT page.*, cursor.token AS cursor FROM page
    LEFT JOIN feed_cursors AS cursor
      ON cursor.selection = ? AND cursor.sort_position = sortPosition
      AND cursor.paper_date = paperDate AND cursor.arxiv_id = arxivId
    ORDER BY sortKey, paperDate DESC, arxivId DESC
  `);
  const sortKey = position ? JSON.parse(position.sortPosition) : null;
  const { results } = await rows.bind(
    guestId,
    ...(filtersByTopic ? [guestId, topicState] : []),
    ...(dateOffset === null ? [] : [dateOffset]),
    ...(position ? [sortKey, sortKey, position.paperDate, position.arxivId] : []), pageSize + 1, selectionKey,
  ).all();
  const cards = /** @type {FeedCard[]} */ (results).slice(0, pageSize);
  const last = cards[pageSize - 1];
  const nextCursor = results.length > pageSize ? last.cursor ?? await cursorAfter(db, selectionKey, last) : null;
  return {
    items: cards.map((card) => ({
      arxivId: card.arxivId,
      html: renderCard(card, hideForm(card.arxivId, selection)).toString(),
    })),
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
export const feedApiRoutes = new Hono();

const cacheAnonymousFeed = cache({
  cacheName: "searxiv-feed-v3",
  cacheControl: "public, max-age=0, s-maxage=30",
  vary: "Cookie",
  keyGenerator: (c) => {
    const query = feedQuery(feedSelection(c.req.query()));
    const cursor = c.req.query("cursor");
    if (cursor !== undefined) query.set("cursor", cursor);
    return `/api/feed?${query}`;
  },
});

feedApiRoutes.use("/", async (c, next) => {
  if (c.req.header("Cookie")) {
    c.header("Cache-Control", "private, no-store");
    c.header("Vary", "Cookie");
    await next();
    return;
  }
  return cacheAnonymousFeed(c, next);
});

feedApiRoutes.get("/", async (c) => {
  const guest = await findGuest(c);
  const selection = feedSelection(c.req.query(), guest);
  const guestId = guest?.id ?? null;
  const cursor = c.req.query("cursor");
  if (cursor === undefined) return c.json(await readFeed(c.env.DB, selection, guestId));

  const position = await c.env.DB.prepare(`
    SELECT sort_position AS sortPosition, paper_date AS paperDate, arxiv_id AS arxivId
    FROM feed_cursors WHERE token = ? AND selection = ?
  `).bind(cursor, cursorSelection(selection)).first();
  if (!position) return c.json({ error: "Invalid feed cursor." }, 400, { "Cache-Control": "no-store" });
  return c.json(await readFeed(c.env.DB, selection, guestId, /** @type {FeedPosition} */ (position)));
});

/** @type {Hono<FeedEnv>} */
export const feedRoutes = new Hono();

/** @param {string} arxivId @param {FeedSelection} selection @param {boolean} [undo] */
function hideForm(arxivId, selection, undo = false) {
  return html`
    <form method="post" action="/feed/hides?${feedQuery(selection)}">
      <input type="hidden" name="paper" value="${arxivId}">
      <button name="action" value="${undo ? "undo" : "hide"}">${undo ? "Undo" : "See fewer like this"}</button>
    </form>
  `;
}

feedRoutes.post("/feed/hides", csrf(), async (c) => {
  c.header("Cache-Control", "private, no-store");
  const { paper, action } = await c.req.parseBody();
  if (typeof paper !== "string" || !paper || (action !== "hide" && action !== "undo")) {
    return c.text("Choose a paper and an action.", 400);
  }
  const hide = action === "hide";
  const saved = await setPaperHidden(c.env.DB, c.get("guest").id, paper, hide);
  if (!saved) return c.text("Paper not found.", 404);
  const query = feedQuery(feedSelection(c.req.query(), c.get("guest")));
  if (hide) query.set("hidden", paper);
  return c.redirect(`/?${query}${hide ? "#paper-hidden" : ""}`, 303);
});

feedRoutes.post("/feed/topics", csrf(), async (c) => {
  c.header("Cache-Control", "private, no-store");
  const { topic, state } = await c.req.parseBody();
  if (typeof topic !== "string" || !topic || (state !== "followed" && state !== "muted" && state !== "clear")) {
    return c.text("Choose a topic and an action.", 400);
  }
  const saved = await setTopicChoice(c.env.DB, c.get("guest").id, topic, state);
  if (state !== "clear" && !saved.meta.changes) return c.text("Topic not found.", 404);
  const selection = feedSelection({ ...c.req.query(), tab: "topics" }, c.get("guest"));
  return c.redirect(`/?${feedQuery(selection)}#manage-topics`, 303);
});

/** @param {import("./reactions.js").TopicChoice[]} choices @param {FeedSelection} selection */
function topicControls(choices, selection) {
  return html`
    <section aria-labelledby="manage-topics">
      <h2 id="manage-topics" tabindex="-1">Manage topics</h2>
      <ul>
        ${choices.map(({ topic, state }) => {
          const follow = state === "followed" ? "Unfollow" : "Follow";
          const mute = state === "muted" ? "Unmute" : "Mute";
          return html`
            <li>
              <form method="post" action="/feed/topics?${feedQuery(selection)}">
                <input type="hidden" name="topic" value="${topic}">
                <span>${topic}</span>
                <button name="state" value="${state === "followed" ? "clear" : "followed"}"
                  aria-label="${follow} ${topic}">${follow}</button>
                <button name="state" value="${state === "muted" ? "clear" : "muted"}"
                  aria-label="${mute} ${topic}">${mute}</button>
              </form>
            </li>
          `;
        })}
      </ul>
    </section>
  `;
}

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
  const guest = c.get("guest");
  const selection = feedSelection(c.req.query(), guest);
  const guestId = guest.id;
  const hidden = c.req.query("hidden");
  const [{ items, nextCursor }, choices, canUndo] = await Promise.all([
    readFeed(c.env.DB, selection, guestId),
    selection.tab === "topics" ? topicChoices(c.env.DB, guestId) : [],
    hidden ? hiddenPaper(c.env.DB, guestId, hidden) : null,
  ]);
  const emptyMessage = selection.tab === "topics" && !choices.some(({ state }) => state === "followed")
    ? "Follow topics to see their papers here."
    : selection.codeOnly || selection.window !== "all" || selection.tab === "topics"
      ? "No papers match these filters." : "No papers to show.";
  const results = html`
    ${hidden && canUndo ? html`
      <div id="paper-hidden" tabindex="-1">
        <p role="status">Paper hidden.</p>
        ${hideForm(hidden, selection, true)}
      </div>
    ` : ""}
    ${selection.tab === "topics" ? topicControls(choices, selection) : ""}
    <form class="feed-controls" action="/" method="get" autocomplete="off">
      <input type="hidden" name="tab" value="${selection.tab}">
      ${feedSelect("sort", "Sort by", sortOptions, selection.sort)}
      ${feedSelect("window", "Time window", windowOptions, selection.window)}
      <label>
        <input type="checkbox" name="codeOnly" value="true" ${selection.codeOnly ? "checked" : ""}>
        Papers with code only
      </label>
      <button type="submit">Apply</button>
    </form>
    <p>${items.length ? feedOrder(selection).description : emptyMessage}</p>
    <div class="feed-cards" data-feed-cards>${items.map((item) => raw(item.html))}</div>
    <footer id="feed-end" data-feed-cursor="${nextCursor ?? ""}" data-feed-query="${feedQuery(selection)}"
      data-feed-end="${weekdaySchedule}">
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
