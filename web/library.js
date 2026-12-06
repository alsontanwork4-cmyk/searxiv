import { Hono } from "hono";
import { html } from "hono/html";
import { collectionLibrary } from "./collection-controls.js";
import { collectionRoutes } from "./collections.js";
import { exploreRail, readExploreTopics } from "./explore.js";
import { mostSavedThisWeek, readPreviousWeekdayBoards, readSessionBoards } from "./feed-session.js";
import { protectGuestWrite } from "./protection.js";
import { changeSave } from "./reading-list.js";
import { page } from "./reader-shell.js";

/** @typedef {import("./identity.js").GuestEnv} GuestEnv */

/** @type {Hono<GuestEnv>} */
export const libraryRoutes = new Hono();

libraryRoutes.route("/api/library/collections", collectionRoutes);

/** @typedef {{ arxivId: string, title: string }} LibraryPaper */
/** @typedef {LibraryPaper & { furthestSlide: number, finished: number }} ReadingRow */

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
           progress.furthest_slide AS furthestSlide, progress.finished
    FROM reading_progress AS progress
    JOIN published_decks AS deck ON deck.arxiv_id = progress.arxiv_id
    WHERE progress.guest_id = ? AND progress.last_read_at IS NOT NULL
    ORDER BY progress.last_read_at DESC, deck.arxiv_id DESC LIMIT 50
  `).bind(c.get("guest").id).all();
  return (/** @type {ReadingRow[]} */ (results)).map((paper) => ({ ...paper, finished: paper.finished === 1 }));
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
  return c.json({ items: await readRecentPapers(c) });
});

const libraryTabs = [
  { id: "reading-list", label: "Reading List", read: readSavedPapers, empty: "You haven't saved any papers yet." },
  { id: "liked", label: "Liked papers", read: readLikedPapers, empty: "You haven't liked any papers yet." },
  { id: "collections", label: "Collections" },
  { id: "recently-read", label: "Recently read", read: readRecentPapers, empty: "You haven't read any papers yet." },
];

libraryRoutes.get("/library", async (c) => {
  const account = c.get("guest").account;
  const tab = c.req.query("tab");
  const tabs = libraryTabs.filter(({ id }) => account || id !== "collections");
  const selected = tabs.find(({ id }) => id === tab) ?? tabs[account ? 0 : 1];
  let results;
  if (selected.read) {
    const papers = await selected.read(c);
    const empty = !account && selected.id === "reading-list"
      ? "Your Reading List is available when you're signed in." : selected.empty;
    results = papers.length ? html`
      <ul>${papers.map((paper) => html`
        <li><a href="/p/${encodeURIComponent(paper.arxivId)}">${paper.title}</a>${"finished" in paper
          ? html` <small>${paper.finished ? "Read" : "In progress"}</small>` : ""}</li>
      `)}</ul>
    ` : html`<p>${empty}</p>`;
  } else {
    results = await collectionLibrary(c);
    if (!results) return c.notFound();
  }

  let sideColumn;
  if (selected.id === "collections") {
    const today = new Date().toISOString().slice(0, 10);
    const db = c.env.DB;
    const guestId = c.get("guest").id;
    const [boards, saved, topics] = await Promise.all([
      readSessionBoards(db, guestId, today).then((current) => current.length ? current : readPreviousWeekdayBoards(db, guestId, today)),
      mostSavedThisWeek(db, 5),
      readExploreTopics(db),
    ]);
    sideColumn = exploreRail(boards, saved, today, topics, null, "");
  }

  return page(c, "Library", html`
    ${selected.id === "collections" ? html`
      <header class="collection-heading"><h1>Library</h1><p>Signed in with Google</p></header>
    ` : html`<h1>Library</h1>`}
    <div class="library-tabs" role="tablist" aria-label="Library" data-navigation-tabs>
      ${tabs.map(({ id, label }) => html`
        <a id="library-tab-${id}" role="tab" href="/library?tab=${id}#library-tab-${id}"
          aria-controls="library-panel-${id}" aria-selected="${String(id === selected.id)}"
          tabindex="${id === selected.id ? 0 : -1}">${label}</a>
      `)}
    </div>
    ${tabs.map(({ id }) => html`
      <section id="library-panel-${id}" role="tabpanel" aria-labelledby="library-tab-${id}"
        tabindex="0" ${id === selected.id ? "" : "hidden"}>
        ${id === selected.id ? results : ""}
      </section>
    `)}
  `, { sideColumn, head: html`
    <script type="module" src="/tabs.js"></script>
    ${selected.id === "collections" ? html`
      <link rel="stylesheet" href="/board-tile.css">
      <link rel="stylesheet" href="/cover.css">
      <link rel="stylesheet" href="/feed-session.css">
      <link rel="stylesheet" href="/explore.css">
      <script type="module" src="/collections.js"></script>
    ` : ""}
  ` });
});
