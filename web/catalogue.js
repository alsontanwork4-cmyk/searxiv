import { Hono } from "hono";
import { html, raw } from "hono/html";
import { renderCardOptions } from "./card-options.js";
import { commentAssets, commentCount, readDiscussion, renderComments } from "./comments.js";
import { renderDeckText } from "./deck-text.js";
import { carouselAssets, renderDeck, renderPaperLinks } from "./deck.js";
import { page } from "./reader-shell.js";
import { previewMetadata } from "./sharing.js";

/** @typedef {import("./deck.js").StoredDeck} StoredDeck */
/** @typedef {import("./deck.js").Deck} Deck */
/** @typedef {StoredDeck & { primaryTopic: string | null, abstract: string | null, commentCount: number }} PublishedCard */
/** @typedef {import("./identity.js").GuestEnv & import("./usage-figures.js").UsageVisitEnv} CatalogueEnv */

/** @type {Hono<CatalogueEnv>} */
export const catalogueRoutes = new Hono();

export const likeCount = "(SELECT COUNT(*) FROM likes WHERE arxiv_id = deck.arxiv_id)";

export const selectDeck = `
  SELECT deck.arxiv_id AS arxivId,
         json_extract(deck.content, '$.slides[0].originalTitle') AS title,
         json_extract(deck.content, '$.slides[0].date') AS paperDate,
         deck.content,
         ${likeCount} AS likeCount,
         ${commentCount} AS commentCount,
         metadata.primary_topic AS primaryTopic,
         metadata.abstract
  FROM published_decks AS deck
  LEFT JOIN paper_metadata AS metadata
    ON metadata.arxiv_id = deck.arxiv_id AND metadata.paper_version = deck.paper_version
`;

export const selectPublishedTopics = `
  SELECT DISTINCT COALESCE(primaryTopic, 'AI') AS topic FROM (${selectDeck})
`;

/** @param {string} arxivId */
function paperPath(arxivId) {
  return `/p/${encodeURIComponent(arxivId)}`;
}

/**
 * @param {CatalogueEnv["Bindings"]["DB"]} db
 * @param {string} arxivId
 * @returns {Promise<PublishedCard | null>}
 */
export function readPublishedPaper(db, arxivId) {
  return db.prepare(`${selectDeck} WHERE deck.arxiv_id = ?`).bind(arxivId).first();
}

/** @param {PublishedCard} paper @param {string | undefined} flowHref @param {ReturnType<typeof html>} actions */
export function renderCard(paper, flowHref, actions) {
  const deck = /** @type {Deck} */ (JSON.parse(paper.content));
  const cover = deck.slides[0];
  const outro = deck.slides.at(-1);
  const readTime = deck.readTimeSeconds < 60
    ? `${deck.readTimeSeconds} sec read` : `${Math.ceil(deck.readTimeSeconds / 60)} min read`;
  const href = paperPath(paper.arxivId);
  return html`
    <article aria-label="${paper.title}">
      <h2><a href="${href}">${paper.title}</a></h2>
      ${cover.type === "cover" ? html`<p>${cover.authors}</p>` : ""}
      <p><span>${paper.primaryTopic ?? "AI"}</span> · <span>${deck.slides.length} slides</span> · <span>${readTime}</span></p>
      ${renderCardOptions(paper, outro, actions)}
      ${renderDeck(paper, deck, { flowHref })}
      <p><a href="${href}#comments">${paper.commentCount} ${paper.commentCount === 1 ? "comment" : "comments"}</a></p>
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

catalogueRoutes.get("/p/:arxivId/text", async (c) => {
  const paper = await readPublishedPaper(c.env.DB, c.req.param("arxivId"));
  if (!paper) return c.notFound();

  c.set("usageDeck", paper.arxivId);
  const deck = /** @type {Deck} */ (JSON.parse(paper.content));
  return c.text(renderDeckText(paper.title, deck), 200, { "Cache-Control": "private, no-store" });
});

catalogueRoutes.get("/p/:arxivId/:slide?", async (c) => {
  const paper = await readPublishedPaper(c.env.DB, c.req.param("arxivId"));
  if (!paper) {
    c.header("X-Searxiv-Deck-Unavailable", "true");
    return c.notFound();
  }

  const deck = /** @type {Deck} */ (JSON.parse(paper.content));
  const firstSlide = deck.slides[0];
  const cover = firstSlide.type === "cover" ? firstSlide : undefined;
  const slide = c.req.param("slide") ?? "1";
  const initialSlide = Number(slide);
  if (!/^[1-9][0-9]*$/.test(slide) || initialSlide > deck.slides.length) return c.notFound();
  c.set("usageDeck", paper.arxivId);

  /** @type {import("@cloudflare/workers-types").D1Result<Pick<PublishedCard, "arxivId" | "title">>} */
  const { results: morePapers } = await c.env.DB.prepare(`
    WITH cards AS (${selectDeck})
    SELECT arxivId, title FROM cards WHERE arxivId != ?
    ORDER BY paperDate DESC, arxivId DESC LIMIT 6
  `).bind(paper.arxivId).all();
  const discussion = await readDiscussion(c.env.DB, paper.arxivId, c.get("guest").id);
  const canonical = new globalThis.URL(paperPath(paper.arxivId), c.req.url).href;
  const textPath = `${paperPath(paper.arxivId)}/text`;
  const metadata = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "ScholarlyArticle",
    url: canonical,
    headline: paper.title,
    description: deck.summary,
    author: cover?.authors,
    datePublished: cover?.date,
    identifier: `arXiv:${paper.arxivId}`,
  }).replaceAll("<", "\\u003c");
  return page(c, paper.title, html`
    <article aria-labelledby="paper-title">
      <p>Shared paper</p>
      <h1 id="paper-title">${paper.title}</h1>
      ${cover ? html`<p>${cover.authors}</p>` : ""}
      <p>${deck.summary}</p>
      ${renderDeck(paper, deck, { initialSlide })}
      <p><a href="${textPath}">Read deck as plain text</a></p>
    </article>
    ${discussion ? renderComments(discussion, paper.arxivId, c.get("guest").displayName) : ""}
    ${morePapers.length ? html`
      <section aria-labelledby="more-papers">
        <h2 id="more-papers">More papers</h2>
        <ul>${morePapers.map((paper) => html`
          <li><a href="${paperPath(paper.arxivId)}">${paper.title}</a></li>
        `)}</ul>
      </section>
    ` : ""}
  `, { head: html`
    ${carouselAssets}
    ${commentAssets}
    <link rel="canonical" href="${canonical}">
    <link rel="alternate" type="text/plain" href="${textPath}">
    <meta name="description" content="${deck.summary}">
    ${await previewMetadata(c.req.url, paper, deck.slides[initialSlide - 1])}
    <script type="application/ld+json">${raw(metadata)}</script>
  ` });
});
