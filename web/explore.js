import { Hono } from "hono";
import { html, raw } from "hono/html";
import deckSchema from "../contract/deck.schema.json" with { type: "json" };
import { renderBoardTile } from "./board-tile.js";
import { paperPath } from "./catalogue.js";
import { coverFigure, coverFigureCredit, topicPalette } from "./cover.js";
import { dailySession, mostSavedThisWeek, readSessionBoards } from "./feed-session.js";
import { page, searchIcon, shellIcon } from "./reader-shell.js";

/** @typedef {import("./catalogue.js").CatalogueEnv} ExploreEnv */
/** @typedef {import("./deck.js").CoverSlide} CoverSlide */
/** @typedef {{ paperDate: string, arxivId: string }} CoverPosition */
/** @typedef {CoverPosition & { cover: string, legacyFigure: string | null }} StoredCover */
/** @typedef {{ topic?: string | null, position?: CoverPosition | null, search?: string | null, arxivId?: string | null }} CoverFilters */

/** @type {Hono<ExploreEnv>} */
export const exploreRoutes = new Hono();

const pageSize = 24;
const embeddedSvg = "data:image/svg+xml;base64,";
const clearIcon = shellIcon(html`<path d="m7 7 10 10M17 7 7 17"/>`);
const moreIcon = shellIcon(html`<path d="m9 5 7 7-7 7"/>`);
const topicOrder = new Map([
  "Agents", "Reasoning", "Architectures", "Language", "Generative models", "RL & post-training",
  "Training & fine-tuning", "Inference & systems", "Multimodal", "Vision", "Scaling & theory",
  "Alignment", "Interpretability", "Robotics",
].map((topic, index) => [topic, index]));
const arxivIdPattern = new RegExp(deckSchema.properties.arxivId.pattern);
const arxivLinkPattern = /^(?:https?:\/\/)?(?:(?:www|export)\.)?arxiv\.org\/(?:abs|pdf|html)\/([^?#]+)(?:[?#].*)?$/i;
const selectCovers = `
  SELECT deck.arxiv_id AS arxivId, deck.content,
         json_extract(deck.content, '$.slides[0]') AS cover,
         json_extract(deck.content, '$.slides[0].date') AS paperDate,
         COALESCE(metadata.primary_topic, 'AI') AS primaryTopic
  FROM published_decks AS deck
  LEFT JOIN paper_metadata AS metadata
    ON metadata.arxiv_id = deck.arxiv_id AND metadata.paper_version = deck.paper_version
`;
const matchingCovers = `
  SELECT * FROM covers
  WHERE (?1 IS NULL OR primaryTopic = ?1)
    AND (?2 IS NULL
      OR instr(lower(json_extract(cover, '$.originalTitle')), lower(?2)) > 0
      OR instr(lower(json_extract(cover, '$.authors')), lower(?2)) > 0)
    AND (?3 IS NULL OR arxivId = ?3)
`;

/** @param {string} query */
function arxivIdFromSearch(query) {
  const path = arxivLinkPattern.exec(query)?.[1];
  const reference = path ? path.replace(/\/$/, "").replace(/\.pdf$/i, "") : query.replace(/^arxiv:\s*/i, "");
  const id = reference.replace(/v[1-9]\d*$/i, "");
  return arxivIdPattern.test(id) ? id : undefined;
}

/** @param {string} text @param {number} limit */
function coverPreview(text, limit) {
  if (text.length <= limit) return text;
  // Each Unicode code point takes at most two UTF-16 code units.
  const excerpt = Array.from(text.slice(0, limit * 2)).slice(0, limit).join("");
  return excerpt.length < text.length ? `${excerpt}…` : text;
}

/** @param {string} image */
function thumbnailSource(image) {
  // The app's figure assets use this SVG fragment for their unlettered view.
  if (/\.svg(?:\?[^#]*)?$/i.test(image)) return `${image}#thumbnail`;
  if (!image.startsWith(embeddedSvg)) return image;
  try {
    const svg = globalThis.atob(image.slice(embeddedSvg.length));
    const unlettered = svg.replace(/<\/svg>\s*$/i, "<style>text,marker,.arrowheads{display:none!important}</style></svg>");
    return embeddedSvg + globalThis.btoa(unlettered);
  } catch {
    return image;
  }
}

/** @param {StoredCover} row */
function renderCoverTile({ arxivId, cover, legacyFigure }) {
  const slide = /** @type {CoverSlide} */ (JSON.parse(cover));
  const figure = coverFigure({ slides: legacyFigure ? [slide, JSON.parse(legacyFigure)] : [slide] });
  const headingId = `cover-${arxivId}`;
  return html`
    <li>
      <a class="explore-cover" href="${paperPath(arxivId)}" aria-labelledby="${headingId}">
        <h2 id="${headingId}">${coverPreview(slide.originalTitle, 220)}</h2>
        <div class="explore-thumbnail">
          ${figure ? html`<img src="${thumbnailSource(figure.image)}" loading="lazy"
            alt="${coverPreview(figure.alt ?? (figure.source.type === "paper" ? "Figure from the paper" : "Illustration of the paper's method"), 220)}"
            title="${coverFigureCredit(figure.source)}">` : ""}
        </div>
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
    WITH covers AS (${selectCovers}), matches AS (${matchingCovers})
    SELECT arxivId, cover, paperDate,
      CASE WHEN json_extract(cover, '$.figure') IS NULL THEN (
        SELECT slide.value FROM json_each(matches.content, '$.slides') AS slide
        WHERE json_extract(slide.value, '$.type') = 'figure' LIMIT 1
      ) END AS legacyFigure
    FROM matches WHERE (?4 IS NULL OR (paperDate, arxivId) < (?4, ?5))
    ORDER BY paperDate DESC, arxivId DESC LIMIT ?6
  `).bind(topic, search, arxivId, position?.paperDate ?? null, position?.arxivId ?? null, pageSize + 1).all();
  const covers = /** @type {StoredCover[]} */ (results).slice(0, pageSize);
  const last = covers.at(-1);
  return {
    items: covers.map((row) => ({ arxivId: row.arxivId, html: renderCoverTile(row).toString() })),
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

/** @param {string | null} topic @param {string | null} selected @param {string} query */
function topicChip(topic, selected, query) {
  return html`<a class="explore-topic" href="${exploreAddress(topic, query)}"
    aria-current="${topic === selected ? "page" : "false"}">
    <span ${topic ? html`data-palette="${topicPalette(topic)}"` : ""}>${topic ?? "Everything"}</span>
  </a>`;
}

/**
 * @param {Awaited<ReturnType<typeof readSessionBoards>>} boards
 * @param {Awaited<ReturnType<typeof mostSavedThisWeek>>} saved
 * @param {string} today
 * @param {string[]} topics
 * @param {string | null} selected
 * @param {string} query
 */
function exploreRail(boards, saved, today, topics, selected, query) {
  const session = boards.length ? dailySession(boards, today, { showCards: false }) : null;
  return html`
    <div class="explore-rail">
      ${session?.panel ?? ""}
      ${saved.length ? html`<section aria-labelledby="explore-most-saved">
        <h2 id="explore-most-saved">Most saved this week</h2>
        <ul class="explore-saved">
          ${saved.map(({ arxivId, title, primaryTopic, slides }) => {
            const board = boards.find((entry) => entry.arxivId === arxivId);
            return html`<li><a href="${paperPath(arxivId)}">
              ${board ? renderBoardTile(board.boardNumber, primaryTopic) : ""}
              <span>
                <span class="explore-saved-title">${title}</span>
                <small>${primaryTopic ? `${primaryTopic}, ` : ""}${slides} slides</small>
              </span>
            </a></li>`;
          })}
        </ul>
      </section>` : ""}
      ${topics.length ? html`<section>
        <h2 id="explore-browse">Browse by topic</h2>
        <nav class="explore-rail-topics" aria-labelledby="explore-browse">
          ${topics.map((name) => topicChip(name, selected, query))}
        </nav>
      </section>` : ""}
      <p class="explore-independence">searxiv is an independent project, unaffiliated with arXiv and Cornell University.</p>
    </div>
  `;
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
    return c.redirect(paperPath(arxivId));
  }
  const total = search && !arxivId && (position || nextCursor)
    ? await c.env.DB.prepare(`
      WITH covers AS (${selectCovers}), matches AS (${matchingCovers})
      SELECT count(*) AS total FROM matches
    `).bind(topic, search, null).first("total")
    : items.length;
  const topicsInOrder = topics.map(({ primaryTopic }) => String(primaryTopic))
    .sort((a, b) => (topicOrder.get(a) ?? topicOrder.size) - (topicOrder.get(b) ?? topicOrder.size));
  const today = new Date().toISOString().slice(0, 10);
  const [boards, saved] = await Promise.all([
    readSessionBoards(c.env.DB, c.get("guest").id, today),
    mostSavedThisWeek(c.env.DB),
  ]);
  return page(c, "Explore", html`
    <h1 class="explore-heading">Explore</h1>
    <form class="explore-search" role="search" action="/explore" method="get">
      <button type="submit" aria-label="Search">${searchIcon}</button>
      <input type="search" id="paper-search" name="q" value="${query}" aria-label="Search papers"
        placeholder="Search titles, authors, or paste an arXiv link">
      ${topic ? html`<input type="hidden" name="topic" value="${topic}">` : ""}
      ${query ? html`<a class="explore-clear" href="${exploreAddress(topic, "")}" aria-label="Clear search">${clearIcon}</a>` : ""}
    </form>
    <div class="explore-topic-row">
      <nav class="explore-topics" id="explore-topics" aria-label="Explore topics">
        ${topicChip(null, topic, query)}
        ${topicsInOrder.map((name) => topicChip(name, topic, query))}
      </nav>
      <button class="explore-more-topics" type="button" aria-label="More topics" aria-controls="explore-topics" hidden>
        <span>${moreIcon}</span>
      </button>
    </div>
    ${search && total ? html`<p class="explore-count" role="status">${total === 1 ? "One deck." : html`<span>${total}</span> decks.`}</p>` : ""}
    <ul class="explore-grid" role="list" aria-label="Deck covers">
      ${items.map((item) => raw(item.html))}
    </ul>
    ${items.length || position ? html`
      <footer id="explore-pages">
        <p role="status" tabindex="-1">${nextCursor ? "" : "No more covers."}</p>
        ${nextCursor ? html`<a href="${exploreAddress(topic, query, nextCursor)}">Load more covers</a>` : ""}
      </footer>
    ` : search ? html`
      <div class="explore-empty">
        <h2>${arxivId ? "No published deck is available for this arXiv paper." : `No papers match "${coverPreview(search, 220)}"`}</h2>
        <p>Try fewer words, an author's surname, or an arXiv id such as 1706.03762.</p>
      </div>
    ` : html`<p class="explore-empty">${topic ? "No published papers in this topic." : "No papers have been published yet."}</p>`}
  `, { sideColumn: exploreRail(boards, saved, today, topicsInOrder, topic, query), head: html`
    <link rel="stylesheet" href="/board-tile.css">
    <link rel="stylesheet" href="/feed-session.css">
    <link rel="stylesheet" href="/explore.css">
    <script type="module" src="/explore.js"></script>
  ` });
});
