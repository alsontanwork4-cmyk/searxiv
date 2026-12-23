import { Hono } from "hono";
import { cache } from "hono/cache";
import { html, raw } from "hono/html";
import { selectDeck } from "./catalogue.js";
import { topicPalette } from "./cover.js";
import { carouselAssets } from "./deck.js";
import { renderCard } from "./feed-card.js";
import { renderFeedFilter, renderFilterButton, windowOptions } from "./feed-filters.js";
import {
  dailySession, finishedSession, isWeekend, mostSavedThisWeek, quietSession, readPreviousWeekdayBoards, readSessionBoards, weeklySavedRail,
} from "./feed-session.js";
import { findGuest, sortOptions, tabOptions } from "./identity.js";
import { protectGuestWrite } from "./protection.js";
import { hiddenPaper, protectHideWrite, setPaperHidden, setTopicChoice, topicChoices } from "./reactions.js";
import { page } from "./reader-shell.js";
import { sheetRow } from "./reader-sheets.js";
import { publicationRevision } from "./review.js";

/** @typedef {import("./identity.js").GuestEnv} FeedEnv */
/** @typedef {FeedEnv["Bindings"]["DB"]} Database */
/** @typedef {{ sortPosition: string, paperDate: string, arxivId: string }} FeedPosition */
/** @typedef {FeedPosition & { sortKey: string | number, savedScores: string | null }} FeedCursor */
/** @typedef {import("./catalogue.js").PublishedCard & import("./feed-session.js").BoardPosition & { muted: number }} BoardCard */
/** @typedef {BoardCard & FeedPosition & { cursor: string | null }} FeedCard */
/** @typedef {{
 *   tab: keyof typeof tabOptions,
 *   sort: keyof typeof sortOptions,
 *   window: keyof typeof windowOptions,
 *   browseAll: boolean,
 *   codeOnly: boolean,
 *   hideRead: boolean,
 *   hideReadByDefault?: boolean,
 * }} FeedSelection */

const pageSize = 6;
const weekdaySchedule = "New papers are added on weekdays after review.";
const tabs = /** @type {[FeedSelection["tab"], string][]} */ (Object.entries(tabOptions));
const daysBeforeToday = { today: 0, "7d": 6, "30d": 29 };
const feedOrderBy = "sortKey, paperDate DESC, arxivId DESC";

/**
 * @param {Record<string, string>} query
 * @param {import("./identity.js").Guest | null} [preferences]
 * @returns {FeedSelection}
 */
export function feedSelection(query, preferences) {
  const tab = query.tab ?? preferences?.defaultTab ?? "for-you";
  const sort = query.sort ?? preferences?.defaultSort ?? "default";
  const hideReadByDefault = preferences?.hideRead === 1;
  return {
    tab: Object.hasOwn(tabOptions, tab) ? /** @type {FeedSelection["tab"]} */ (tab) : "for-you",
    sort: Object.hasOwn(sortOptions, sort) ? /** @type {FeedSelection["sort"]} */ (sort) : "default",
    window: Object.hasOwn(windowOptions, query.window) ? /** @type {FeedSelection["window"]} */ (query.window) : "all",
    browseAll: query.window === "all",
    codeOnly: query.codeOnly === "true",
    hideRead: query.hideRead === undefined ? hideReadByDefault : query.hideRead === "true",
    hideReadByDefault,
  };
}

/** @param {FeedSelection} selection @param {{ omitTabOrder?: boolean }} [options] */
export function feedQuery({ tab, sort, window, browseAll, codeOnly, hideRead, hideReadByDefault }, { omitTabOrder = false } = {}) {
  const query = new globalThis.URLSearchParams({ tab });
  if (!omitTabOrder || sort !== "default") query.set("sort", sort);
  if (window !== "all" || browseAll) query.set("window", window);
  if (codeOnly) query.set("codeOnly", "true");
  if (hideRead || hideReadByDefault) query.set("hideRead", String(hideRead));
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
    description: "Papers ranked by date, likes, your reading history and papers you hide.",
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
  const query = feedQuery(selection, { omitTabOrder: true }).toString();
  return guestId ? `${guestId}:${query}` : query;
}

/**
 * @param {FeedSelection} selection
 * @param {string | null} guestId
 * @param {string | null} savedScores
 * @param {{ flow?: boolean, currentPaper?: string | null }} [options]
 */
function rankedFeed(selection, guestId, savedScores, { flow = false, currentPaper = null } = {}) {
  const useReadingOrder = guestId && usesReadingOrder(selection);
  // Hiding a paper subtracts a week of recency from papers with the same primary topic.
  const key = useReadingOrder
    ? `-(${dateAndLikes} + 2 * COALESCE(affinity.value, 0) - 7 * COALESCE(hidden_topics.count, 0))`
    : feedOrder(selection).key;
  const excludeMuted = flow || selection.tab === "for-you";
  const dateOffset = selection.window === "all" ? null : `-${daysBeforeToday[selection.window]} days`;
  const filters = [];
  if (selection.tab === "topics") filters.push(`EXISTS (
    SELECT 1 FROM topic_preferences WHERE guest_id = ? AND state = 'followed'
    AND topic = COALESCE(cards.primaryTopic, 'AI')
  )`);
  if (dateOffset !== null) filters.push("paperDate BETWEEN date('now', ?) AND date('now')");
  if (selection.codeOnly) filters.push("json_extract(content, '$.slides[#-1].links.code') IS NOT NULL");
  const hideRead = selection.hideRead && guestId;
  // Flow needs the current paper's position even after it has entered reading history.
  if (hideRead) filters.push(`(cards.arxivId IS ? OR NOT EXISTS (
    SELECT 1 FROM reading_progress WHERE guest_id = ? AND arxiv_id = cards.arxivId
    AND last_read_at IS NOT NULL
  ))`);
  const sql = `
    WITH published AS (${selectDeck}),
    hidden AS (
      SELECT arxiv_id AS arxivId FROM paper_hides WHERE guest_id = ?
    ),
    cards AS (
      SELECT published.*, muted.topic IS NOT NULL AS muted FROM published
      LEFT JOIN topic_preferences AS muted ON muted.guest_id = ? AND muted.state = 'muted'
        AND muted.topic = COALESCE(published.primaryTopic, 'AI')
      WHERE NOT EXISTS (SELECT 1 FROM hidden WHERE hidden.arxivId = published.arxivId)
      ${excludeMuted ? "AND muted.topic IS NULL" : ""}
    ),
    hidden_topics AS (
      SELECT COALESCE(published.primaryTopic, 'AI') AS topic, COUNT(*) AS count
      FROM published JOIN hidden USING (arxivId)
      GROUP BY topic
    ),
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
      LEFT JOIN json_each(topic_scores.scores) AS affinity ON affinity.key = cards.primaryTopic
      LEFT JOIN hidden_topics ON hidden_topics.topic = COALESCE(cards.primaryTopic, 'AI')` : ""}
      ${filters.length ? `WHERE ${filters.join(" AND ")}` : ""}
    )
  `;
  const bindings = [
    guestId, guestId,
    useReadingOrder ? guestId : null, savedScores,
    ...(selection.tab === "topics" ? [guestId] : []),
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
  const { sql, bindings } = rankedFeed(selection, guestId, position?.savedScores ?? null, { flow: true, currentPaper: arxivId });
  /** @type {(import("./catalogue.js").PublishedCard & {
   * boardNumber: number | null, sessionDate: string | null, boardTotal: number,
   * previousArxivId: string | null, nextArxivId: string | null, nextBoardNumber: number | null
   * }) | null} */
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
    SELECT cards.*, chosen.previousArxivId, chosen.nextArxivId, next_board.board_number AS nextBoardNumber,
      board.board_number AS boardNumber, board.session_date AS sessionDate,
      (SELECT count(*) FROM session_boards AS member JOIN published_decks AS deck ON deck.arxiv_id = member.arxiv_id
        WHERE member.session_date = board.session_date) AS boardTotal
    FROM cards
    LEFT JOIN chosen USING (arxivId)
    LEFT JOIN session_boards AS board ON board.arxiv_id = cards.arxivId
    LEFT JOIN session_boards AS next_board ON next_board.arxiv_id = chosen.nextArxivId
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
    SELECT page.*, cursor.token AS cursor, board.board_number AS boardNumber, board.session_date AS sessionDate,
      coalesce(progress.finished, 0) AS boardRead,
      (SELECT count(*) FROM session_boards AS member JOIN published_decks AS deck ON deck.arxiv_id = member.arxiv_id
        WHERE member.session_date = board.session_date) AS boardTotal
    FROM page
    JOIN session_boards AS board ON board.arxiv_id = page.arxivId
    LEFT JOIN reading_progress AS progress ON progress.arxiv_id = page.arxivId AND progress.guest_id = ?
    LEFT JOIN feed_cursors AS cursor
      ON cursor.selection = ? AND cursor.sort_position = sortPosition
      AND cursor.paper_date = paperDate AND cursor.arxiv_id = arxivId
    ORDER BY ${feedOrderBy}
  `);
  const { results } = await rows.bind(
    ...bindings,
    ...(position ? [position.sortKey, position.sortKey, position.paperDate, position.arxivId] : []),
    pageSize + 1, guestId, selectionKey,
  ).all();
  const cards = /** @type {FeedCard[]} */ (results).slice(0, pageSize);
  const last = cards.at(-1);
  const hasNextPage = results.length > pageSize;
  // For you links use the same topic scores as paging, even on the last page.
  const cursor = last && (hasNextPage || useReadingOrder)
    ? last.cursor ?? await cursorAfter(db, selectionKey, last) : null;
  return {
    items: cards.map((card) => ({
      arxivId: card.arxivId,
      html: feedCard(card, selection, { cursor: useReadingOrder ? cursor : null }).toString(),
    })),
    nextCursor: hasNextPage ? cursor : null,
  };
}

/** @param {BoardCard} card @param {FeedSelection} selection @param {{ cursor?: string | null, session?: boolean }} [options] */
function feedCard(card, selection, { cursor, session } = {}) {
  const query = feedQuery(selection);
  query.set("id", card.arxivId);
  if (cursor) query.set("cursor", cursor);
  if (session) query.set("session", card.sessionDate);
  const flowHref = card.muted ? undefined : `/flow?${query}`;
  return renderCard(card, flowHref, html`
    ${hideForm(card.arxivId, selection)}
    ${card.primaryTopic && !card.muted ? html`
      <form method="post" action="/feed/topics?${feedQuery(selection)}">
        <input type="hidden" name="topic" value="${card.primaryTopic}">
        <button class="sheet-row" name="state" value="muted" aria-label="Mute ${card.primaryTopic}">
          ${sheetRow("mute", `Mute ${card.primaryTopic}`, "Change this any time in Topics")}
        </button>
      </form>
    ` : ""}
  `);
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

const cacheAnonymousFeed = cache({
  cacheName: "searxiv-feed-v6",
  cacheControl: "public, max-age=0, s-maxage=30",
  vary: "Cookie",
  keyGenerator: async (c) => {
    const query = feedQuery({ ...feedSelection(c.req.query()), hideRead: false });
    const cursor = c.req.query("cursor");
    if (cursor !== undefined) query.set("cursor", cursor);
    query.set("publication", await publicationRevision(c.env.DB));
    return `/api/feed?${query}`;
  },
});

publicFeedRoutes.use("/", async (c, next) => {
  if (!c.req.header("Cookie")) {
    const cached = await cacheAnonymousFeed(c, next);
    if (cached) c.res = cached;
    // The Worker cache is publication-versioned. Downstream caches must ask the Worker again.
    if (c.res.ok) c.header("Cache-Control", "public, max-age=0, must-revalidate");
    return;
  }
  c.header("Cache-Control", "private, no-store");
  c.header("Vary", "Cookie");
  await next();
});

/** @param {import("hono").Context<FeedEnv>} c @param {FeedSelection} selection @param {string | null} guestId */
async function feedPage(c, selection, guestId) {
  const cursor = c.req.query("cursor");
  if (cursor === undefined) return c.json(await readFeed(c.env.DB, selection, guestId));

  const position = await findFeedCursor(c.env.DB, cursorSelection(selection, guestId), cursor);
  if (!position) {
    if (!c.res.headers.has("Cache-Control")) c.header("Cache-Control", "no-store");
    return c.json({ error: "Invalid feed cursor." }, 400);
  }
  return c.json(await readFeed(c.env.DB, selection, guestId, position));
}

publicFeedRoutes.get("/", async (c) => {
  const guest = await findGuest(c);
  const selection = feedSelection(c.req.query(), guest);
  if (!guest) selection.hideRead = false;
  return feedPage(c, selection, guest?.id ?? null);
});

/** @type {Hono<FeedEnv>} */
export const feedRoutes = new Hono();

feedRoutes.get("/api/feed/personal", (c) => {
  c.header("Cache-Control", "private, no-store");
  const guest = c.get("guest");
  return feedPage(c, feedSelection(c.req.query(), guest), guest.id);
});

/** @param {string} arxivId @param {FeedSelection} selection @param {boolean} [undo] */
function hideForm(arxivId, selection, undo = false) {
  return html`
    <form method="post" action="/feed/hides?${feedQuery(selection)}">
      <input type="hidden" name="paper" value="${arxivId}">
      ${undo ? html`<button name="action" value="undo">Undo</button>` : html`
        <button class="sheet-row" name="action" value="hide" aria-label="Not interested">
          ${sheetRow("hide", "Not interested", "Hide this paper and show fewer like it")}
        </button>
      `}
    </form>
  `;
}

feedRoutes.post("/feed/hides", protectHideWrite, async (c) => {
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

feedRoutes.post("/feed/topics", protectGuestWrite("topics", 20), async (c) => {
  const { topic, state, returnTo } = await c.req.parseBody();
  if (typeof topic !== "string" || !topic || (state !== "followed" && state !== "muted" && state !== "clear")) {
    return c.text("Choose a topic and an action.", 400);
  }
  const saved = await setTopicChoice(c.env.DB, c.get("guest").id, topic, state);
  if (state !== "clear" && !saved.meta.changes) return c.text("Topic not found.", 404);
  if (returnTo === "settings") return c.redirect(`/settings#settings-topic-${encodeURIComponent(encodeURIComponent(topic))}`, 303);
  const selection = feedSelection({ ...c.req.query(), tab: "topics" }, c.get("guest"));
  return c.redirect(`/?${feedQuery(selection)}#manage-topics`, 303);
});

/** @param {import("./reactions.js").TopicChoice[]} choices @param {FeedSelection} selection */
function topicControls(choices, selection) {
  return html`
    <section aria-labelledby="manage-topics">
      <h2 id="manage-topics" tabindex="-1">Manage topics</h2>
      <ul class="topic-choices" role="list">
        ${choices.map(({ topic, state }) => {
          const follow = state === "followed" ? "Unfollow" : "Follow";
          const mute = state === "muted" ? "Unmute" : "Mute";
          return html`
            <li>
              <form method="post" action="/feed/topics?${feedQuery(selection)}" data-topic-state="${state ?? ""}">
                <input type="hidden" name="topic" value="${topic}">
                <span><span class="cover-topic-square" data-palette="${topicPalette(topic)}" aria-hidden="true"></span>${topic}</span>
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

feedRoutes.get("/", async (c) => {
  const guest = c.get("guest");
  const selection = feedSelection(c.req.query(), guest);
  const guestId = guest.id;
  const hidden = c.req.query("hidden");
  const today = new Date().toISOString().slice(0, 10);
  const requestedDate = c.req.query("session");
  if (requestedDate && !/^\d{4}-\d{2}-\d{2}$/.test(requestedDate)) return c.notFound();
  const date = requestedDate || (!isWeekend(today) ? today : null);
  const showCards = Boolean(requestedDate) || (
    ["for-you", "fresh"].includes(selection.tab) && selection.sort === "default" && selection.window === "all"
    && !selection.browseAll && !selection.codeOnly && !selection.hideRead
  );
  const boards = date ? await readSessionBoards(c.env.DB, guestId, date) : [];
  if (requestedDate && !boards.length) return c.notFound();
  const session = boards.length ? dailySession(boards, today, { selected: c.req.query("board"), showCards }) : null;
  const quiet = showCards && !session;
  const [{ items, nextCursor }, choices, canUndo, saved, previous] = await Promise.all([
    session?.cards ? { items: [], nextCursor: null } : readFeed(c.env.DB, selection, guestId),
    selection.tab === "topics" ? topicChoices(c.env.DB, guestId) : [],
    hidden ? hiddenPaper(c.env.DB, guestId, hidden) : null,
    mostSavedThisWeek(c.env.DB, session?.finished ? 3 : 5),
    quiet ? readPreviousWeekdayBoards(c.env.DB, guestId, today) : [],
  ]);
  const emptyMessage = selection.tab === "topics" && !choices.some(({ state }) => state === "followed")
    ? "Follow topics to see their papers here."
    : selection.codeOnly || selection.hideRead || selection.window !== "all" || selection.tab === "topics"
      ? "No papers match these filters." : "No papers to show.";
  const results = html`
    ${hidden && canUndo ? html`
      <div class="reader-toast" id="paper-hidden" role="status" tabindex="-1">
        <span>Paper hidden.</span>
        ${hideForm(hidden, selection, true)}
      </div>
    ` : ""}
    ${selection.tab === "topics" ? topicControls(choices, selection) : ""}
    ${renderFeedFilter(selection)}
    ${session?.strip ?? ""}
    ${quiet ? quietSession(today, previous) : ""}
    ${session?.finished ? finishedSession(session.date, today, session.total, saved) : html`
    <p class="feed-description ${session?.cards ? "feed-session-description" : ""}">
      ${session?.cards ? "The day's papers in board order." : items.length ? feedOrder(selection).description : emptyMessage}
    </p>
    <div class="feed-cards" data-feed-cards>
      ${session?.cards ? session.cards.map((card) => feedCard(card, selection, { session: true })) : items.map((item) => raw(item.html))}
    </div>
    <footer id="feed-end" data-feed-cursor="${nextCursor ?? ""}" data-feed-end="${weekdaySchedule}"
      data-feed-endpoint="/api/feed/personal" data-feed-query="${feedQuery(selection)}">
      <p role="status" tabindex="-1">${nextCursor ? "Scroll for more papers." : weekdaySchedule}</p>
      ${nextCursor ? html`<button type="button" hidden>Retry</button>` : ""}
      ${session?.cards ? html`<a href="/?${feedQuery({ ...selection, window: "all", browseAll: true })}">Browse more papers</a>` : ""}
    </footer>
    `}
  `;
  // Keep the Origin header on same-origin form submissions for guest write protection.
  return page(c, "Feed", html`
    <h1 class="feed-heading">Feed</h1>
    <div class="feed-toolbar">
      <div class="feed-tabs" role="tablist" aria-label="Feed" data-navigation-tabs>
        ${tabs.map(([tab, label]) => html`
          <a id="feed-tab-${tab}" role="tab" href="/?${feedQuery({ ...selection, tab })}#feed-tab-${tab}"
            aria-controls="feed-panel-${tab}" aria-selected="${tab === selection.tab ? "true" : "false"}"
            tabindex="${tab === selection.tab ? 0 : -1}"><span>${label}</span></a>
        `)}
      </div>
      ${renderFilterButton(selection)}
    </div>
    ${tabs.map(([tab]) => html`
      <section id="feed-panel-${tab}" role="tabpanel" aria-labelledby="feed-tab-${tab}"
        ${tab === selection.tab ? raw('tabindex="0"') : "hidden"}>
        ${tab === selection.tab ? results : ""}
      </section>
    `)}
  `, { sideColumn: html`
    ${session?.panel ?? ""}
    ${session?.finished ? "" : weeklySavedRail(saved)}
  `, head: html`
    <meta name="referrer" content="same-origin">
    ${carouselAssets}
    <link rel="stylesheet" href="/feed.css">
    <link rel="stylesheet" href="/board-tile.css">
    <link rel="stylesheet" href="/feed-session.css">
    <link rel="stylesheet" href="/feed-filters.css">
    <script type="module" src="/feed.js"></script>
    <script type="module" src="/feed-session.js"></script>
  ` });
});
