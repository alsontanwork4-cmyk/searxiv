import { Hono } from "hono";
import { html } from "hono/html";
import { renderBoardTile } from "./board-tile.js";
import { paperPath } from "./catalogue.js";
import { dateLabel } from "./feed-session.js";
import { protectGuestWrite } from "./protection.js";
import { changeSave } from "./reading-list.js";
import { page } from "./reader-shell.js";

/** @typedef {import("./identity.js").GuestEnv} GuestEnv */

/** @type {Hono<GuestEnv>} */
export const libraryRoutes = new Hono();

/** @typedef {{ arxivId: string, title: string }} LibraryPaper */
/** @typedef {LibraryPaper & {
 *   furthestSlide: number, finished: number, slides: number, lastReadAt: string,
 *   boardNumber: number | null, primaryTopic: string | null,
 * }} ReadingRow */

/** @param {LibraryPaper} paper @returns {paper is ReadingRow} */
function hasReadingProgress(paper) {
  return "finished" in paper;
}

const readingList = `
  FROM reading_list_saves AS saves
  JOIN published_decks AS deck ON deck.arxiv_id = saves.arxiv_id
  WHERE saves.guest_id = ?
`;

libraryRoutes.get("/api/library/saves", async (c) => {
  c.header("Cache-Control", "private, no-store");
  const papers = [...new Set(c.req.queries("paper") ?? [])];
  if (!papers.length || papers.length > 50) return c.json({ error: "Request 1 to 50 papers." }, 400);
  const guest = c.get("guest");
  if (!guest.account) return c.json({ account: false, saved: [] });
  const { results } = await c.env.DB.prepare(`
    SELECT saves.arxiv_id AS arxivId ${readingList}
    AND saves.arxiv_id IN (${papers.map(() => "?").join(", ")})
  `).bind(guest.id, ...papers).all();
  return c.json({ account: true, saved: results.map(({ arxivId }) => arxivId) });
});

libraryRoutes.on(["PUT", "DELETE"], "/api/library/saves/:arxivId", protectGuestWrite("saves", 20), async (c) => {
  const guest = c.get("guest");
  if (!guest.account) return c.json({ error: "Sign in with Google to save papers." }, 401);

  const arxivId = c.req.param("arxivId");
  const saved = c.req.method === "PUT";
  if (!await changeSave(c.env.DB, guest.id, arxivId, saved)) return c.json({ error: "Paper not found." }, 404);
  return c.body(null, 204);
});

/** @param {import("hono").Context<GuestEnv>} c */
async function readSavedPapers(c) {
  const guest = c.get("guest");
  if (!guest.account) return [];
  const { results } = await c.env.DB.prepare(`
    SELECT deck.arxiv_id AS arxivId, json_extract(deck.content, '$.slides[0].originalTitle') AS title
    ${readingList}
    ORDER BY saves.saved_at DESC, deck.arxiv_id DESC
  `).bind(guest.id).all();
  return /** @type {LibraryPaper[]} */ (results);
}

/** @param {import("hono").Context<GuestEnv>} c */
async function readRecentPapers(c) {
  const { results } = await c.env.DB.prepare(`
    SELECT deck.arxiv_id AS arxivId, json_extract(deck.content, '$.slides[0].originalTitle') AS title,
           progress.furthest_slide AS furthestSlide, progress.finished, progress.last_read_at AS lastReadAt,
           json_array_length(deck.content, '$.slides') AS slides, board.board_number AS boardNumber,
           metadata.primary_topic AS primaryTopic
    FROM reading_progress AS progress
    JOIN published_decks AS deck ON deck.arxiv_id = progress.arxiv_id
    LEFT JOIN session_boards AS board ON board.arxiv_id = deck.arxiv_id
    LEFT JOIN paper_metadata AS metadata ON metadata.arxiv_id = deck.arxiv_id AND metadata.paper_version = deck.paper_version
    WHERE progress.guest_id = ? AND progress.last_read_at IS NOT NULL
    ORDER BY progress.last_read_at DESC, deck.arxiv_id DESC LIMIT 50
  `).bind(c.get("guest").id).all();
  return /** @type {ReadingRow[]} */ (results);
}

/** @param {import("hono").Context<GuestEnv>} c */
async function readLikedPapers(c) {
  const { results } = await c.env.DB.prepare(`
    SELECT deck.arxiv_id AS arxivId,
           json_extract(deck.content, '$.slides[0].originalTitle') AS title
    FROM likes
    JOIN published_decks AS deck ON deck.arxiv_id = likes.arxiv_id
    WHERE likes.guest_id = ?
    ORDER BY likes.liked_at DESC, deck.arxiv_id DESC
  `).bind(c.get("guest").id).all();
  return /** @type {LibraryPaper[]} */ (results);
}

libraryRoutes.get("/api/library/liked", async (c) => {
  c.header("Cache-Control", "private, no-store");
  return c.json({ items: await readLikedPapers(c) });
});

libraryRoutes.get("/api/library/recently-read", async (c) => {
  c.header("Cache-Control", "private, no-store");
  const papers = await readRecentPapers(c);
  return c.json({ items: papers.map(({ arxivId, title, furthestSlide, finished }) => ({
    arxivId, title, furthestSlide, finished: finished === 1,
  })) });
});

/** @param {Date} date @param {Date} now */
function readingTimeLabel(date, now) {
  const minutes = Math.floor((now.getTime() - date.getTime()) / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const daysApart = Math.floor(now.getTime() / 86_400_000) - Math.floor(date.getTime() / 86_400_000);
  if (daysApart === 1) return "Yesterday";
  if (daysApart > 1) return date.getUTCFullYear() === now.getUTCFullYear()
    ? dateLabel(date.toISOString()) : date.toISOString().slice(0, 10);
  const hours = Math.floor(minutes / 60);
  return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;
}

/** @param {ReadingRow} paper @param {Date} now */
function renderReadingRow(paper, now) {
  const finished = paper.finished === 1;
  const slide = Math.min(paper.furthestSlide, paper.slides);
  const time = new Date(`${paper.lastReadAt.replace(" ", "T")}Z`);
  return html`<li>
    <a class="library-reading-row" href="${paperPath(paper.arxivId)}" aria-labelledby="history-${paper.arxivId}">
      ${paper.boardNumber === null ? "" : renderBoardTile(paper.boardNumber, paper.primaryTopic,
        { size: "list", read: finished, label: true })}
      <span class="library-reading-summary">
        <span class="library-reading-title" id="history-${paper.arxivId}">${paper.title}</span>
        <span class="library-reading-detail">
          <progress aria-label="Deck progress" value="${finished ? paper.slides : slide}" max="${paper.slides}"></progress>
          <span><span>${finished ? "Finished" : `Slide ${slide} of ${paper.slides}`}</span> ·
            <time datetime="${time.toISOString()}">${readingTimeLabel(time, now)}</time>
          </span>
        </span>
      </span>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"
        stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9.5 5.5 6.5 6.5-6.5 6.5"/></svg>
    </a>
  </li>`;
}

const libraryTabs = [
  { id: "reading-list", label: "Collections", read: readSavedPapers, empty: "You haven't saved any papers yet." },
  { id: "liked", label: "Liked", read: readLikedPapers, empty: "You haven't liked any papers yet." },
  { id: "recently-read", label: "Recently read", read: readRecentPapers, empty: "You haven't read any papers yet." },
];

libraryRoutes.get("/library", async (c) => {
  const { account, displayName } = c.get("guest");
  const tab = c.req.query("tab");
  const selected = libraryTabs.find(({ id }) => id === tab) ?? libraryTabs[account ? 0 : 1];
  const papers = await selected.read(c);
  const empty = !account && selected.id === "reading-list"
    ? "Your Reading List is available when you're signed in." : selected.empty;
  const now = new Date();
  const results = papers.length ? html`
    <ul class="library-papers">${papers.map((paper) => hasReadingProgress(paper)
      ? renderReadingRow(paper, now) : html`<li><a href="${paperPath(paper.arxivId)}">${paper.title}</a></li>`)}</ul>
  ` : html`<p>${empty}</p>`;

  return page(c, "Library", html`
    <div class="library">
      <header class="library-heading">
        <h1>Library</h1>
        ${account ? html`<p class="library-account">
          <span class="library-account-initial" aria-hidden="true">${[...displayName][0]?.toUpperCase()}</span>
          <span>Signed in with Google</span>
        </p>` : html`
          <p>Likes and history stay on this device until you sign in. <a href="/settings#account">Sign in</a></p>
        `}
      </header>
      <div class="library-tabs" role="tablist" aria-label="Library" data-navigation-tabs>
        ${libraryTabs.map(({ id, label }) => html`
          <a id="library-tab-${id}" role="tab" href="/library?tab=${id}#library-tab-${id}"
            aria-controls="library-panel-${id}" aria-selected="${String(id === selected.id)}"
            tabindex="${id === selected.id ? 0 : -1}"><span>${label}</span></a>
        `)}
      </div>
      ${libraryTabs.map(({ id }) => html`
        <section id="library-panel-${id}" role="tabpanel" aria-labelledby="library-tab-${id}"
          tabindex="0" ${id === selected.id ? "" : "hidden"}>
          ${id === selected.id && id === "reading-list" && account ? html`<h2>Reading List</h2>` : ""}
          ${id === selected.id ? results : ""}
        </section>
      `)}
    </div>
  `, { head: html`
    <link rel="stylesheet" href="/library.css">
    <link rel="stylesheet" href="/board-tile.css">
    <script type="module" src="/tabs.js"></script>
  ` });
});
