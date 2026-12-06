import { html } from "hono/html";
import { boardLabel, boardNumber, renderBoardTile } from "./board-tile.js";
import { paperPath, selectDeck } from "./catalogue.js";
import { topicPalette } from "./cover.js";

/** @typedef {import("./identity.js").GuestEnv["Bindings"]["DB"]} Database */
/** @typedef {{ boardNumber: number, boardRead: number, sessionDate: string, boardTotal: number }} BoardPosition */
/** @typedef {import("./catalogue.js").PublishedCard & BoardPosition & { hidden: number, muted: number }} SessionBoard */

const shortDate = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const weekday = new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "UTC" });
const longDate = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

/** @param {string} date */
export const dateLabel = (date) => shortDate.format(new Date(date)).replace(",", "");

/** @param {string} date */
export const fullDateLabel = (date) => longDate.format(new Date(date)).replace(",", "");

/** @param {string} date */
export function isWeekend(date) {
  const day = new Date(date).getUTCDay();
  return day === 0 || day === 6;
}

/** @param {string} date */
function nextWeekday(date) {
  const next = new Date(date);
  do next.setUTCDate(next.getUTCDate() + 1);
  while (next.getUTCDay() === 0 || next.getUTCDay() === 6);
  return weekday.format(next);
}

/** @param {string} date @param {string} [arxivId] */
export function sessionHref(date, arxivId) {
  const query = new globalThis.URLSearchParams({ session: date });
  if (arxivId) query.set("board", arxivId);
  return `/?${query}${arxivId ? `#${boardAnchor(arxivId)}` : ""}`;
}

/** @param {string} arxivId */
export const boardAnchor = (arxivId) => `board-${arxivId}`;

/** @param {Database} db @param {string} guestId @param {string} date */
export async function readSessionBoards(db, guestId, date) {
  const { results } = await db.prepare(`
    WITH cards AS (${selectDeck})
    SELECT cards.*, board.board_number AS boardNumber, board.session_date AS sessionDate, count(*) OVER () AS boardTotal,
      coalesce(progress.finished, 0) AS boardRead, hide.arxiv_id IS NOT NULL AS hidden,
      muted.topic IS NOT NULL AS muted
    FROM session_boards AS board
    JOIN cards ON cards.arxivId = board.arxiv_id
    LEFT JOIN reading_progress AS progress ON progress.arxiv_id = board.arxiv_id AND progress.guest_id = ?1
    LEFT JOIN paper_hides AS hide ON hide.arxiv_id = board.arxiv_id AND hide.guest_id = ?1
    LEFT JOIN topic_preferences AS muted ON muted.guest_id = ?1 AND muted.state = 'muted'
      AND muted.topic = coalesce(cards.primaryTopic, 'AI')
    WHERE board.session_date = ?2
    ORDER BY board.board_number
  `).bind(guestId, date).all();
  return /** @type {SessionBoard[]} */ (results);
}

/** @param {Database} db @param {string} guestId @param {string} date @param {string | null} arxivId */
export async function readSessionPaper(db, guestId, date, arxivId) {
  const boards = (await readSessionBoards(db, guestId, date)).filter((board) => !board.hidden && !board.muted);
  const index = arxivId ? boards.findIndex((board) => board.arxivId === arxivId) : 0;
  const paper = boards[index];
  return {
    paper: paper ? {
      ...paper, previousArxivId: boards[index - 1]?.arxivId, nextArxivId: boards[index + 1]?.arxivId,
      nextBoardNumber: boards[index + 1]?.boardNumber,
    } : null,
    cursor: undefined,
  };
}

/** @param {Database} db @param {string} guestId @param {string} today */
export async function readPreviousWeekdayBoards(db, guestId, today) {
  const previous = await db.prepare(`
    SELECT board.session_date
    FROM session_boards AS board
    JOIN published_decks AS deck ON deck.arxiv_id = board.arxiv_id
    WHERE board.session_date < ? AND strftime('%w', board.session_date) NOT IN ('0', '6')
    ORDER BY board.session_date DESC LIMIT 1
  `).bind(today).first("session_date");
  return typeof previous === "string" ? readSessionBoards(db, guestId, previous) : [];
}

/**
 * @param {SessionBoard[]} boards
 * @param {string} today
 * @param {{ selected?: string, showCards: boolean }} options
 */
export function dailySession(boards, today, { selected, showCards }) {
  const date = boards[0].sessionDate;
  const title = date === today ? "Today's session" : `${weekday.format(new Date(date))}'s session`;
  const total = boards.length;
  const unread = boards.filter((board) => !board.boardRead);
  const read = total - unread.length;
  const selectedBoard = boards.find((board) => board.arxivId === selected);
  const current = unread.find((board) => board === selectedBoard)
    ?? unread.find((board) => !board.hidden && !board.muted) ?? unread[0];
  const next = current && (unread.find((board) => board.boardNumber > current.boardNumber)
    ?? unread.find((board) => board !== current));
  const visible = boards.filter((board) => !board.hidden && !board.muted);
  const first = selectedBoard ?? current;
  const start = first ? Math.max(visible.indexOf(first), 0) : 0;
  const count = html`<span class="session-count">${read} of ${total} read</span>`;
  const day = html`<time datetime="${date}">${dateLabel(date)}</time>`;

  /** @param {SessionBoard} board */
  const link = (board) => board.hidden || board.muted ? paperPath(board.arxivId) : sessionHref(date, board.arxivId);

  /** @param {"strip" | "panel"} size */
  const tiles = (size) => html`
    <div class="session-tiles">
      ${boards.map((board) => html`
        <a class="session-tile-link" href="${link(board)}" data-session-board="${board.arxivId}"
          aria-label="${boardLabel(board.boardNumber, board.boardRead === 1)}"
          ${board === current ? html`aria-current="true"` : ""}>
          ${renderBoardTile(board.boardNumber, board.primaryTopic, { read: board.boardRead === 1, size })}
        </a>
      `)}
    </div>
  `;

  return {
    date,
    total,
    finished: showCards && !selectedBoard && unread.length === 0,
    strip: html`<section class="session-strip" aria-label="${title}"
      ${showCards ? html`data-session-end="${sessionHref(date)}#session-finished"` : ""}>
      <div class="session-strip-label">${day}${count}</div>
      ${tiles("strip")}
    </section>`,
    panel: html`<section class="session-panel" aria-label="${title}">
      <h2>${title}</h2>
      <p>${day}. ${total === 1 ? "One deck, checked" : `${total === 10 ? "Ten" : total} decks, each checked`} against its paper by a person.</p>
      <div class="session-panel-card">
        ${tiles("panel")}
        <div class="session-panel-count">${count}
          <a data-session-next href="${next ? link(next) : ""}" ${next ? "" : "hidden"}>
            ${next ? `Next: board ${boardNumber(next.boardNumber)}` : ""}
          </a>
        </div>
      </div>
    </section>`,
    cards: showCards ? [...visible.slice(start), ...visible.slice(0, start)] : null,
  };
}

/** @typedef {{ arxivId: string, title: string, primaryTopic: string | null, authors: string, slides: number, seconds: number, boardNumber: number | null }} SavedPaper */

/** @param {Database} db @param {number} [limit] */
export async function mostSavedThisWeek(db, limit = 3) {
  // Issue 32 introduces the reading list. Databases without it have no saves.
  const available = await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'reading_list_saves'").first();
  if (!available) return [];
  const { results } = await db.prepare(`
    WITH popular AS (
      SELECT arxiv_id, count(*) AS saves, max(saved_at) AS latest
      FROM reading_list_saves WHERE saved_at >= datetime('now', '-7 days')
      GROUP BY arxiv_id
    )
    SELECT deck.arxiv_id AS arxivId, json_extract(deck.content, '$.slides[0].originalTitle') AS title,
      metadata.primary_topic AS primaryTopic, json_extract(deck.content, '$.slides[0].authors') AS authors,
      json_array_length(deck.content, '$.slides') AS slides, json_extract(deck.content, '$.readTimeSeconds') AS seconds,
      board.board_number AS boardNumber
    FROM popular JOIN published_decks AS deck ON deck.arxiv_id = popular.arxiv_id
    LEFT JOIN paper_metadata AS metadata ON metadata.arxiv_id = deck.arxiv_id AND metadata.paper_version = deck.paper_version
    LEFT JOIN session_boards AS board ON board.arxiv_id = deck.arxiv_id
    ORDER BY popular.saves DESC, popular.latest DESC, deck.arxiv_id DESC
    LIMIT ?
  `).bind(limit).all();
  return /** @type {SavedPaper[]} */ (results);
}

/** @param {SavedPaper[]} saved */
export function weeklySavedRail(saved) {
  return saved.length ? html`<section class="weekly-saved-panel" aria-labelledby="weekly-saved-rail">
    <h2 id="weekly-saved-rail">Most saved this week</h2>
    <ul class="weekly-saved-rail">
      ${saved.map(({ arxivId, title, primaryTopic, slides, boardNumber: number }) => html`
        <li><a href="${paperPath(arxivId)}">
          ${number === null ? "" : renderBoardTile(number, primaryTopic)}
          <span>
            <span class="weekly-saved-rail-title">${title}</span>
            <small>${primaryTopic ? `${primaryTopic}, ` : ""}${slides} slides</small>
          </span>
        </a></li>
      `)}
    </ul>
  </section>` : "";
}

/** @param {number} slides @param {number} seconds */
export function readingTime(slides, seconds) {
  return `${slides} slides, ${seconds < 60 ? `${seconds} sec` : `${Math.ceil(seconds / 60)} min`}`;
}

/** @param {string} today @param {SessionBoard[]} previous */
export function quietSession(today, previous) {
  const date = previous[0]?.sessionDate;
  const title = date && `${weekday.format(new Date(date))}'s session`;
  const unread = previous.filter((board) => !board.boardRead).length;
  return html`
    <div class="session-intro">
      <h2>No session today</h2>
      <p>${isWeekend(today)
        ? `It is ${fullDateLabel(today)}, and arXiv does not publish at weekends.`
        : `No new papers have been published for ${fullDateLabel(today)}.`}
        ${isWeekend(today) ? `New decks go up on ${nextWeekday(today)} after review.` : "New decks go up on weekdays after review."}
        ${title ? ` ${title} is below.` : ""}</p>
    </div>
    ${date ? html`<section class="session-list session-preview" aria-labelledby="previous-session">
      <h3 id="previous-session">${title} · ${unread} of ${previous.length} unread</h3>
      <ul>${previous.map((board) => {
        const deck = /** @type {import("./deck.js").Deck} */ (JSON.parse(board.content));
        const [cover] = deck.slides;
        const read = board.boardRead === 1;
        const href = board.hidden || board.muted ? paperPath(board.arxivId) : sessionHref(date, board.arxivId);
        return html`<li><a href="${href}" aria-label="${boardLabel(board.boardNumber, read)}: ${deck.summary}">
          ${renderBoardTile(board.boardNumber, board.primaryTopic, { read, size: "list" })}
          <span>
            <strong>${deck.summary}</strong>
            <small>${cover.type === "cover" ? `${cover.authors} · ` : ""}${readingTime(deck.slides.length, deck.readTimeSeconds)}${read ? " · Read" : ""}</small>
          </span>
        </a></li>`;
      })}</ul>
    </section>` : ""}
  `;
}

/** @param {string} date @param {string} today @param {number} total @param {SavedPaper[]} saved */
export function finishedSession(date, today, total, saved) {
  return html`
    <div class="session-intro">
      <h2 id="session-finished" tabindex="-1">${total === 10 ? "That is today's ten" : "That is the whole session"}</h2>
      <p>You have read every board in the session of ${fullDateLabel(date)}.
        The next weekday session is due on ${nextWeekday(today)} after review.</p>
      ${saved.length ? html`<a class="session-primary" href="#most-saved">Read this week's most saved</a>` : ""}
    </div>
    <section class="session-list weekly-saved" aria-labelledby="most-saved">
      <h3 id="most-saved" tabindex="-1">Most saved this week</h3>
      ${saved.length ? html`<ul>
        ${saved.map((paper) => html`<li>
          <a href="${paperPath(paper.arxivId)}">
            <span class="cover-topic-square" data-palette="${topicPalette(paper.primaryTopic ?? "AI")}" role="img"
              aria-label="${paper.primaryTopic ?? "AI"}"></span>
            <span><strong>${paper.title}</strong><small>${paper.authors} · ${readingTime(paper.slides, paper.seconds)}</small></span>
          </a>
        </li>`)}
      </ul>` : html`<p>No papers have been saved this week.</p>`}
    </section>
  `;
}
