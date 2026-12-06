import { Hono } from "hono";
import { html } from "hono/html";
import { page } from "./reader-shell.js";

/** @typedef {{ arxivId: string, title: string, headline: string }} Card */
/** @typedef {{ Bindings: { DB: import("@cloudflare/workers-types").D1Database } }} CatalogueEnv */

/** @type {Hono<CatalogueEnv>} */
export const catalogueRoutes = new Hono();

const selectCard = `
  SELECT arxiv_id AS arxivId,
         json_extract(content, '$.slides[0].originalTitle') AS title,
         json_extract(content, '$.slides[0].headline') AS headline
  FROM published_decks
`;

catalogueRoutes.get("/", async (c) => {
  /** @type {Card | null} */
  const card = await c.env.DB.prepare(`${selectCard} ORDER BY arxivId DESC LIMIT 1`).first();
  return page(c, "Feed", html`
    <h1>Feed</h1>
    ${card ? html`
      <article>
        <h2><a href="/p/${encodeURIComponent(card.arxivId)}">${card.headline}</a></h2>
        <p>${card.title}</p>
      </article>
    ` : html`<p>No decks yet.</p>`}
  `);
});

catalogueRoutes.get("/p/:arxivId", async (c) => {
  /** @type {Card | null} */
  const card = await c.env.DB.prepare(`${selectCard} WHERE arxiv_id = ?`)
    .bind(c.req.param("arxivId"))
    .first();
  if (!card) return c.notFound();

  return page(c, card.title, html`
    <article>
      <h1>${card.headline}</h1>
      <p>${card.title}</p>
    </article>
  `);
});
