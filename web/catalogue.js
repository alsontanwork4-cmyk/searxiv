import { Hono } from "hono";
import { html, raw } from "hono/html";
import { commentAssets, commentCount, readDiscussion, renderComments } from "./comments.js";
import { renderDeckText } from "./deck-text.js";
import { carouselAssets } from "./deck.js";
import {
  paperPageAssets, readPaperApproval, readPaperSession, renderPaperArticle,
  renderPaperDetails, renderRelatedPapers, slideLinkNotice,
} from "./paper-page.js";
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
export function paperPath(arxivId) {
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
  const lastSlide = deck.slides.at(-1);
  const outro = lastSlide?.type === "outro" ? lastSlide : undefined;
  const slide = c.req.param("slide") ?? "1";
  const initialSlide = Number(slide);
  if (!/^[1-9][0-9]*$/.test(slide) || initialSlide > deck.slides.length) return c.notFound();
  c.set("usageDeck", paper.arxivId);

  const guest = c.get("guest");
  const [session, discussion, approval] = await Promise.all([
    readPaperSession(c.env.DB, paper.arxivId, guest.id),
    readDiscussion(c.env.DB, paper.arxivId, guest.id),
    readPaperApproval(c.env.DB, paper.arxivId, deck.paperVersion),
  ]);
  const related = await renderRelatedPapers(c.env.DB, paper.arxivId, session);
  const canonical = new globalThis.URL(paperPath(paper.arxivId), c.req.url).href;
  const textPath = `${paperPath(paper.arxivId)}/text`;
  const details = renderPaperDetails(paper, deck, cover, outro, approval);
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
    ${c.req.param("slide") ? slideLinkNotice(initialSlide) : ""}
    ${renderPaperArticle(paper, deck, cover, outro, {
      initialSlide, textPath, board: session.find((board) => board.arxivId === paper.arxivId), abstract: details.abstract,
      comments: discussion ? renderComments(discussion, paper.arxivId, guest.displayName) : html``,
    })}
    ${related}
  `, { currentPath: "/", sideColumn: details.about, sideColumnLabel: "About this paper", head: html`
    ${carouselAssets}
    ${commentAssets}
    ${paperPageAssets}
    <link rel="canonical" href="${canonical}">
    <link rel="alternate" type="text/plain" href="${textPath}">
    <meta name="description" content="${deck.summary}">
    ${await previewMetadata(c.req.url, paper, deck.slides[initialSlide - 1])}
    <script type="application/ld+json">${raw(metadata)}</script>
  ` });
});
