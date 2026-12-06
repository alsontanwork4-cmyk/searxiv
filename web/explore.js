import { Hono } from "hono";
import { html, raw } from "hono/html";
import deckSchema from "../contract/deck.schema.json" with { type: "json" };
import { page } from "./reader-shell.js";

/** @typedef {import("./catalogue.js").CatalogueEnv} ExploreEnv */
/** @typedef {import("./deck.js").CoverSlide} CoverSlide */
/** @typedef {{ paperDate: string, arxivId: string }} CoverPosition */
/** @typedef {CoverPosition & { cover: string }} StoredCover */
/** @typedef {{ topic?: string | null, position?: CoverPosition | null, search?: string | null, arxivId?: string | null }} CoverFilters */

/** @type {Hono<ExploreEnv>} */
export const exploreRoutes = new Hono();

const pageSize = 24;
const arxivIdPattern = new RegExp(deckSchema.properties.arxivId.pattern);
const arxivLinkPattern = /^(?:https?:\/\/)?(?:(?:www|export)\.)?arxiv\.org\/(?:abs|pdf|html)\/([^?#]+)(?:[?#].*)?$/i;
const selectCovers = `
  SELECT deck.arxiv_id AS arxivId,
         json_extract(deck.content, '$.slides[0]') AS cover,
         json_extract(deck.content, '$.slides[0].date') AS paperDate,
         COALESCE(metadata.primary_topic, 'AI') AS primaryTopic
  FROM published_decks AS deck
  LEFT JOIN paper_metadata AS metadata
    ON metadata.arxiv_id = deck.arxiv_id AND metadata.paper_version = deck.paper_version
`;

/** @param {string} query */
function arxivIdFromSearch(query) {
  const path = arxivLinkPattern.exec(query)?.[1];
  const reference = path ? path.replace(/\/$/, "").replace(/\.pdf$/i, "") : query.replace(/^arxiv:\s*/i, "");
  const id = reference.replace(/v[1-9]\d*$/i, "");
  return arxivIdPattern.test(id) ? id : undefined;
}

/** @param {string} arxivId */
function paperAddress(arxivId) {
  return `/p/${encodeURIComponent(arxivId)}`;
}

/** @param {string} text @param {number} limit */
function coverPreview(text, limit) {
  if (text.length <= limit) return text;
  // Each Unicode code point takes at most two UTF-16 code units.
  const excerpt = Array.from(text.slice(0, limit * 2)).slice(0, limit).join("");
  return excerpt.length < text.length ? `${excerpt}…` : text;
}

/** @param {string} arxivId @param {CoverSlide} cover */
function renderCover(arxivId, { kicker, headline, heroStat, originalTitle }) {
  const headingId = `cover-${arxivId}`;
  return html`
    <li>
      <a class="explore-cover" href="${paperAddress(arxivId)}" aria-labelledby="${headingId}">
        <p>${coverPreview(kicker, 48)}</p>
        <h2 id="${headingId}">${coverPreview(headline, 140)}</h2>
        ${heroStat ? html`<p><strong>${coverPreview(String(heroStat.value), 24)}</strong> ${coverPreview(heroStat.label, 64)}</p>` : ""}
        <p>${coverPreview(originalTitle, 220)}</p>
      </a>
    </li>
  `;
}

/**
 * @param {ExploreEnv["Bindings"]["DB"]} db
 * @param {CoverFilters} filters
 */
async function readCovers(db, { topic = null, position, search = null, arxivId = null }) {
  const { results } = await db.prepare(`
    WITH covers AS (${selectCovers})
    SELECT arxivId, cover, paperDate FROM covers
    WHERE (?1 IS NULL OR primaryTopic = ?1)
      AND (?2 IS NULL OR (paperDate, arxivId) < (?2, ?3))
      AND (?4 IS NULL
        OR instr(lower(json_extract(cover, '$.originalTitle')), lower(?4)) > 0
        OR instr(lower(json_extract(cover, '$.authors')), lower(?4)) > 0)
      AND (?5 IS NULL OR arxivId = ?5)
    ORDER BY paperDate DESC, arxivId DESC LIMIT ?6
  `).bind(topic, position?.paperDate ?? null, position?.arxivId ?? null, search, arxivId, pageSize + 1).all();
  const covers = /** @type {StoredCover[]} */ (results).slice(0, pageSize);
  const last = covers.at(-1);
  return {
    items: covers.map(({ arxivId, cover }) => ({ arxivId, html: renderCover(arxivId, JSON.parse(cover)).toString() })),
    nextCursor: last && results.length > pageSize ? `${last.paperDate}:${last.arxivId}` : null,
  };
}

/** @param {string} cursor */
function parseCursor(cursor) {
  const match = /^(\d{4}-\d{2}-\d{2}):([a-zA-Z0-9./-]+)$/.exec(cursor);
  return match ? { paperDate: match[1], arxivId: match[2] } : null;
}

/** @param {string | null} topic @param {string} searchText @param {string} [cursor] */
function exploreAddress(topic, searchText, cursor) {
  const query = new globalThis.URLSearchParams();
  if (topic) query.set("topic", topic);
  if (searchText.trim()) query.set("q", searchText);
  if (cursor) query.set("cursor", cursor);
  return query.size ? `/explore?${query}` : "/explore";
}

/** @param {import("hono").Context<ExploreEnv>} c @param {string} [search] */
async function coverResponse(c, search) {
  const cursor = c.req.query("cursor");
  const position = parseCursor(cursor ?? "");
  c.header("Cache-Control", "private, no-store");
  if (cursor !== undefined && !position) return c.json({ error: "Invalid Explore cursor." }, 400);
  if (search === "") return c.json({ items: [], nextCursor: null });
  const arxivId = arxivIdFromSearch(search ?? "");
  const topic = c.req.query("topic") || null;
  return c.json(await readCovers(c.env.DB, arxivId ? { arxivId } : { topic, position, search }));
}

exploreRoutes.get("/api/explore", (c) => coverResponse(c));
exploreRoutes.get("/api/search", (c) => coverResponse(c, c.req.query("q")?.trim() ?? ""));

exploreRoutes.get("/explore", async (c) => {
  const topic = c.req.query("topic") || null;
  const query = c.req.query("q") ?? "";
  const search = query.trim() || null;
  const arxivId = arxivIdFromSearch(search ?? "");
  const cursor = c.req.query("cursor");
  const position = parseCursor(cursor ?? "");
  if (cursor !== undefined && !position) {
    return page(c, "Explore", html`
      <h1>Explore</h1>
      <p>Invalid Explore cursor.</p>
      <a href="${exploreAddress(topic, query)}">Back to Explore</a>
    `, { status: 400 });
  }

  const [{ items, nextCursor }, { results: topics }] = await Promise.all([
    readCovers(c.env.DB, arxivId ? { arxivId } : { topic, position, search }),
    c.env.DB.prepare(`
      WITH covers AS (${selectCovers})
      SELECT DISTINCT primaryTopic FROM covers ORDER BY primaryTopic COLLATE NOCASE, primaryTopic
    `).all(),
  ]);
  if (arxivId && items.length) {
    c.header("Cache-Control", "private, no-store");
    return c.redirect(paperAddress(arxivId));
  }
  return page(c, "Explore", html`
    <h1>Explore</h1>
    <form class="explore-search" role="search" action="/explore" method="get">
      <label for="paper-search">Search papers</label>
      <input type="search" id="paper-search" name="q" value="${query}"
        placeholder="Title, author, arXiv link or ID">
      ${topic ? html`<input type="hidden" name="topic" value="${topic}">` : ""}
      <button class="button-primary" type="submit">Search</button>
    </form>
    <nav class="explore-topics" aria-label="Explore topics">
      <a href="${exploreAddress(null, query)}" aria-current="${topic === null ? "page" : "false"}">All topics</a>
      ${topics.map(({ primaryTopic }) => html`
        <a href="${exploreAddress(String(primaryTopic), query)}"
          aria-current="${topic === primaryTopic ? "page" : "false"}">${primaryTopic}</a>
      `)}
    </nav>
    <ul class="explore-grid" role="list" aria-label="Deck covers">
      ${items.map((item) => raw(item.html))}
    </ul>
    ${items.length || position ? html`
      <footer id="explore-pages">
        <p role="status" tabindex="-1">${nextCursor ? "" : "No more covers."}</p>
        ${nextCursor ? html`<a href="${exploreAddress(topic, query, nextCursor)}">Load more covers</a>` : ""}
      </footer>
    ` : search ? html`
      <p>${arxivId ? "No published deck is available for this arXiv paper." : "No papers found for this search."}</p>
      <p>Try another title or author name, or check the arXiv link or ID.</p>
    ` : html`<p>${topic ? "No published papers in this topic." : "No papers have been published yet."}</p>`}
  `, { head: html`
    <link rel="stylesheet" href="/explore.css">
    ${nextCursor ? html`<script type="module" src="/explore.js"></script>` : ""}
  ` });
});
