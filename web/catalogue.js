import { Hono } from "hono";
import { html } from "hono/html";
import { carouselAssets, renderDeck, renderPaperLinks } from "./deck.js";
import { page } from "./reader-shell.js";

/** @typedef {import("./deck.js").StoredDeck} StoredDeck */
/** @typedef {StoredDeck & { primaryTopic: string | null, abstract: string | null }} PublishedCard */
/** @typedef {{ Bindings: { DB: import("@cloudflare/workers-types").D1Database } }} CatalogueEnv */

/** @type {Hono<CatalogueEnv>} */
export const catalogueRoutes = new Hono();

export const likeCount = "(SELECT COUNT(*) FROM likes WHERE arxiv_id = deck.arxiv_id)";

export const selectDeck = `
  SELECT deck.arxiv_id AS arxivId,
         json_extract(deck.content, '$.slides[0].originalTitle') AS title,
         json_extract(deck.content, '$.slides[0].date') AS paperDate,
         deck.content,
         ${likeCount} AS likeCount,
         metadata.primary_topic AS primaryTopic,
         metadata.abstract
  FROM published_decks AS deck
  LEFT JOIN paper_metadata AS metadata
    ON metadata.arxiv_id = deck.arxiv_id AND metadata.paper_version = deck.paper_version
`;

export const selectPublishedTopics = `
  SELECT DISTINCT COALESCE(primaryTopic, 'AI') AS topic FROM (${selectDeck})
`;

/** @param {PublishedCard} paper @param {ReturnType<typeof html>} actions */
export function renderCard(paper, actions) {
  const deck = /** @type {import("./deck.js").Deck} */ (JSON.parse(paper.content));
  const cover = deck.slides[0];
  const outro = deck.slides.at(-1);
  const readTime = deck.readTimeSeconds < 60
    ? `${deck.readTimeSeconds} sec read` : `${Math.ceil(deck.readTimeSeconds / 60)} min read`;
  const href = `/p/${encodeURIComponent(paper.arxivId)}`;
  return html`
    <article aria-label="${paper.title}">
      <h2><a href="${href}">${paper.title}</a></h2>
      ${cover.type === "cover" ? html`<p>${cover.authors}</p>` : ""}
      <p><span>${paper.primaryTopic ?? "AI"}</span> · <span>${deck.slides.length} slides</span> · <span>${readTime}</span></p>
      ${actions}
      ${renderDeck(paper, href, deck)}
      <details>
        <summary>Summary and abstract</summary>
        <h3>Summary</h3>
        <p>${deck.summary}</p>
        <h3>Abstract</h3>
        <p>${paper.abstract ?? "Abstract unavailable."}</p>
      </details>
      ${outro?.type === "outro" ? renderPaperLinks({ pdf: outro.links.pdf, arxiv: outro.links.arxiv, code: outro.links.code }) : ""}
    </article>
  `;
}

catalogueRoutes.get("/p/:arxivId", async (c) => {
  /** @type {StoredDeck | null} */
  const deck = await c.env.DB.prepare(`${selectDeck} WHERE deck.arxiv_id = ?`)
    .bind(c.req.param("arxivId"))
    .first();
  if (!deck) return c.notFound();

  return page(c, deck.title, renderDeck(deck), { head: carouselAssets });
});
