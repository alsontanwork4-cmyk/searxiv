import { Hono } from "hono";
import { html, raw } from "hono/html";
import { page } from "./reader-shell.js";

/** @typedef {import("./catalogue.js").CatalogueEnv} ExploreEnv */
/** @typedef {import("./deck.js").CoverSlide} CoverSlide */
/** @typedef {{ paperDate: string, arxivId: string }} CoverPosition */
/** @typedef {CoverPosition & { cover: string }} StoredCover */

/** @type {Hono<ExploreEnv>} */
export const exploreRoutes = new Hono();

const pageSize = 24;
const selectCovers = `
  SELECT deck.arxiv_id AS arxivId,
         json_extract(deck.content, '$.slides[0]') AS cover,
         json_extract(deck.content, '$.slides[0].date') AS paperDate,
         COALESCE(metadata.primary_topic, 'AI') AS primaryTopic
  FROM published_decks AS deck
  LEFT JOIN paper_metadata AS metadata
    ON metadata.arxiv_id = deck.arxiv_id AND metadata.paper_version = deck.paper_version
`;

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
      <a class="explore-cover" href="/p/${encodeURIComponent(arxivId)}" aria-labelledby="${headingId}">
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
 * @param {string | null} topic
 * @param {CoverPosition | null} [position]
 */
async function readCovers(db, topic, position = null) {
  const { results } = await db.prepare(`
    WITH covers AS (${selectCovers})
    SELECT arxivId, cover, paperDate FROM covers
    WHERE (? IS NULL OR primaryTopic = ?)
      AND (? IS NULL OR (paperDate, arxivId) < (?, ?))
    ORDER BY paperDate DESC, arxivId DESC LIMIT ?
  `).bind(topic, topic, position?.paperDate ?? null, position?.paperDate ?? null,
    position?.arxivId ?? null, pageSize + 1).all();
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

/** @param {string | null} topic @param {string} [cursor] */
function exploreAddress(topic, cursor) {
  const query = new globalThis.URLSearchParams();
  if (topic) query.set("topic", topic);
  if (cursor) query.set("cursor", cursor);
  return query.size ? `/explore?${query}` : "/explore";
}

exploreRoutes.get("/api/explore", async (c) => {
  const cursor = c.req.query("cursor");
  const position = parseCursor(cursor ?? "");
  c.header("Cache-Control", "private, no-store");
  if (cursor !== undefined && !position) return c.json({ error: "Invalid Explore cursor." }, 400);
  return c.json(await readCovers(c.env.DB, c.req.query("topic") || null, position));
});

exploreRoutes.get("/explore", async (c) => {
  const topic = c.req.query("topic") || null;
  const cursor = c.req.query("cursor");
  const position = parseCursor(cursor ?? "");
  if (cursor !== undefined && !position) {
    return page(c, "Explore", html`
      <h1>Explore</h1>
      <p>Invalid Explore cursor.</p>
      <a href="${exploreAddress(topic)}">Back to Explore</a>
    `, { status: 400 });
  }

  const [{ items, nextCursor }, { results: topics }] = await Promise.all([
    readCovers(c.env.DB, topic, position),
    c.env.DB.prepare(`
      WITH covers AS (${selectCovers})
      SELECT DISTINCT primaryTopic FROM covers ORDER BY primaryTopic COLLATE NOCASE, primaryTopic
    `).all(),
  ]);
  return page(c, "Explore", html`
    <h1>Explore</h1>
    <nav class="explore-topics" aria-label="Explore topics">
      <a href="/explore" aria-current="${topic === null ? "page" : "false"}">All topics</a>
      ${topics.map(({ primaryTopic }) => html`
        <a href="${exploreAddress(String(primaryTopic))}"
          aria-current="${topic === primaryTopic ? "page" : "false"}">${primaryTopic}</a>
      `)}
    </nav>
    <ul class="explore-grid" role="list" aria-label="Deck covers">
      ${items.map((item) => raw(item.html))}
    </ul>
    ${items.length || position ? html`
      <footer id="explore-pages">
        <p role="status" tabindex="-1">${nextCursor ? "" : "No more covers."}</p>
        ${nextCursor ? html`<a href="${exploreAddress(topic, nextCursor)}">Load more covers</a>` : ""}
      </footer>
    ` : html`<p>${topic ? "No published papers in this topic." : "No papers have been published yet."}</p>`}
  `, { head: html`
    <link rel="stylesheet" href="/explore.css">
    ${nextCursor ? html`<script type="module" src="/explore.js"></script>` : ""}
  ` });
});
