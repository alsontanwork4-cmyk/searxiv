import { Hono } from "hono";
import { html } from "hono/html";
import { page } from "./reader-shell.js";

/** @typedef {import("./identity.js").GuestEnv} GuestEnv */

/** @type {Hono<GuestEnv>} */
export const libraryRoutes = new Hono();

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

libraryRoutes.get("/library", async (c) => {
  const papers = await readLikedPapers(c);
  return page(c, "Library", html`
    <h1>Library</h1>
    <h2>Liked papers</h2>
    ${papers.length ? html`
      <ul>${papers.map(({ arxivId, title }) => html`
        <li><a href="/p/${encodeURIComponent(arxivId)}">${title}</a></li>
      `)}</ul>
    ` : html`<p>You haven't liked any papers yet.</p>`}
  `);
});
