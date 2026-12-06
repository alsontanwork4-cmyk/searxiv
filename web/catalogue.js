import { Hono } from "hono";
import { html } from "hono/html";
import { carouselAssets, renderDeck } from "./deck.js";
import { page } from "./reader-shell.js";

/** @typedef {import("./deck.js").StoredDeck} StoredDeck */
/** @typedef {{ Bindings: { DB: import("@cloudflare/workers-types").D1Database } }} CatalogueEnv */

/** @type {Hono<CatalogueEnv>} */
export const catalogueRoutes = new Hono();

const selectDeck = `
  SELECT arxiv_id AS arxivId,
         json_extract(content, '$.slides[0].originalTitle') AS title,
         content
  FROM published_decks
`;

catalogueRoutes.get("/", async (c) => {
  /** @type {StoredDeck | null} */
  const deck = await c.env.DB.prepare(`${selectDeck} ORDER BY arxivId DESC LIMIT 1`).first();
  return page(c, "Feed", html`
    <h1>Feed</h1>
    ${deck ? renderDeck(deck, `/p/${encodeURIComponent(deck.arxivId)}`) : html`<p>No decks yet.</p>`}
  `, { head: deck ? carouselAssets : undefined });
});

catalogueRoutes.get("/p/:arxivId", async (c) => {
  /** @type {StoredDeck | null} */
  const deck = await c.env.DB.prepare(`${selectDeck} WHERE arxiv_id = ?`)
    .bind(c.req.param("arxivId"))
    .first();
  if (!deck) return c.notFound();

  return page(c, deck.title, renderDeck(deck), { head: carouselAssets });
});
