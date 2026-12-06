import { Hono } from "hono";
import { html } from "hono/html";
import { page } from "./reader-shell.js";

/** @typedef {import("./identity.js").GuestEnv} GuestEnv */

/** @type {Hono<GuestEnv>} */
export const libraryRoutes = new Hono();

/** @typedef {{ arxivId: string, title: string, furthestSlide: number, finished: number }} ReadingRow */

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
  return /** @type {{ arxivId: string, title: string }[]} */ (results);
}

libraryRoutes.get("/api/library/liked", async (c) => {
  c.header("Cache-Control", "private, no-store");
  return c.json({ items: await readLikedPapers(c) });
});

libraryRoutes.get("/api/library/recently-read", async (c) => {
  c.header("Cache-Control", "private, no-store");
  return c.json({ items: await readRecentPapers(c) });
});

libraryRoutes.get("/library", async (c) => {
  const [papers, recent] = await Promise.all([readLikedPapers(c), readRecentPapers(c)]);
  return page(c, "Library", html`
    <h1>Library</h1>
    <h2>Liked papers</h2>
    ${papers.length ? html`
      <ul>${papers.map(({ arxivId, title }) => html`
        <li><a href="/p/${encodeURIComponent(arxivId)}">${title}</a></li>
      `)}</ul>
    ` : html`<p>You haven't liked any papers yet.</p>`}
    <section aria-labelledby="recently-read">
      <h2 id="recently-read">Recently read</h2>
      ${recent.length ? html`
        <ul>${recent.map(({ arxivId, title, finished }) => html`
          <li><a href="/p/${encodeURIComponent(arxivId)}">${title}</a> <small>${finished ? "Read" : "In progress"}</small></li>
        `)}</ul>
      ` : html`<p>You haven't read any papers yet.</p>`}
    </section>
  `);
});
