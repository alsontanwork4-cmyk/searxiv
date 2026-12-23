import { html } from "hono/html";
import { authorNames, shortAuthors } from "./post-text.js";
import { boardLabel, boardNumber, renderBoardTile } from "./board-tile.js";
import { renderCardOptions } from "./card-options.js";
import { paperPath, selectDeck } from "./catalogue.js";
import { slideFigure, topicPalette } from "./cover.js";
import { renderDeck } from "./deck.js";
import { postChrome, postHeader } from "./feed-card.js";
import { dateLabel, readingTime, readSessionBoards } from "./feed-session.js";
import { sheetIcon } from "./reader-sheets.js";

/** @typedef {import("./catalogue.js").PublishedCard} PublishedCard */
/** @typedef {import("./identity.js").GuestEnv["Bindings"]["DB"]} Database */
/** @typedef {import("./deck.js").CoverSlide} CoverSlide */
/** @typedef {import("./deck.js").Deck} Deck */
/** @typedef {import("./deck.js").OutroSlide} OutroSlide */
/** @typedef {import("./feed-session.js").SessionBoard} SessionBoard */
/** @typedef {ReturnType<typeof html>} Markup */

const shortDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const boardDate = new Intl.DateTimeFormat("en-GB", {
  weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
});

export const paperPageAssets = html`
  <link rel="stylesheet" href="/board-tile.css">
  <link rel="stylesheet" href="/feed.css">
  <link rel="stylesheet" href="/paper-page.css">
  <script type="module" src="/paper-page.js"></script>
`;

/** @param {number} slide */
export function slideLinkNotice(slide) {
  return html`
    <section class="paper-link-notice" aria-label="Shared slide">
      ${sheetIcon("link")}
      <p>You opened a link to slide ${slide} of this paper.</p>
      <a href="/">Go to the feed</a>
      <button type="button" aria-label="Dismiss shared slide notice" hidden>${sheetIcon("close")}</button>
    </section>
  `;
}

/** @param {Database} db @param {string} arxivId @param {string} guestId */
export async function readPaperSession(db, arxivId, guestId) {
  const date = await db.prepare("SELECT session_date FROM session_boards WHERE arxiv_id = ?")
    .bind(arxivId).first("session_date");
  return typeof date === "string" ? readSessionBoards(db, guestId, date) : [];
}

/** @param {Database} db @param {string} arxivId @param {number} version */
export async function readPaperApproval(db, arxivId, version) {
  const date = await db.prepare(`
    SELECT date(acted_at) AS approval_date FROM review_actions
    WHERE arxiv_id = ? AND paper_version = ? AND action_type = 'approved'
    ORDER BY id DESC LIMIT 1
  `).bind(arxivId, version).first("approval_date");
  return typeof date === "string" ? date : null;
}

/** @param {Database} db @param {string} arxivId @param {SessionBoard[]} session */
export async function renderRelatedPapers(db, arxivId, session) {
  if (session.length > 1) {
    const boards = session.filter((board) => board.arxivId !== arxivId && !board.hidden && !board.muted);
    if (!boards.length) return html``;
    const date = session[0].sessionDate;
    const heading = date === new Date().toISOString().slice(0, 10)
      ? "More from today's session"
      : `More from the session on ${dateLabel(date)}`;
    return html`
      <section class="paper-related" aria-labelledby="related-papers">
        <h2 id="related-papers">${heading}</h2>
        <ul>${boards.map((board) => {
          const read = board.boardRead === 1;
          return html`<li><a href="${paperPath(board.arxivId)}"
            aria-label="${boardLabel(board.boardNumber, read)}: ${board.title}">
            ${renderBoardTile(board.boardNumber, board.primaryTopic, { read })}
            <span><strong>${board.title}</strong><small>${board.primaryTopic ?? "AI"}</small></span>
          </a></li>`;
        })}</ul>
      </section>
    `;
  }

  // Papers outside a multi-board session still link to other published papers.
  const { results } = await db.prepare(`
    WITH cards AS (${selectDeck})
    SELECT arxivId, title FROM cards WHERE arxivId != ?
    ORDER BY paperDate DESC, arxivId DESC LIMIT 6
  `).bind(arxivId).all();
  const papers = /** @type {Pick<PublishedCard, "arxivId" | "title">[]} */ (results);
  return papers.length ? html`
    <section class="paper-related" aria-labelledby="related-papers">
      <h2 id="related-papers">More papers</h2>
      <ul>${papers.map((paper) => html`<li><a href="${paperPath(paper.arxivId)}">${paper.title}</a></li>`)}</ul>
    </section>
  ` : html``;
}

/** @param {OutroSlide["links"]} links @param {string | undefined} bibtex @param {boolean} [inPanel] */
function paperLinks({ pdf, arxiv, code }, bibtex, inPanel = false) {
  return html`
    <div class="paper-links" ${bibtex ? html`data-bibtex-citation` : ""}>
      <a class="paper-link ${inPanel ? "button-primary" : ""}" href="${pdf}"
        data-open-pdf>${sheetIcon("pdf")}${inPanel ? "Read the PDF" : "PDF"}</a>
      ${inPanel ? "" : html`<a class="paper-link" href="${arxiv}">${sheetIcon("link")}arXiv page</a>`}
      ${code ? html`<a class="paper-link" href="${code}">${sheetIcon("code")}Code</a>` : ""}
      ${bibtex ? html`
        <button class="paper-link" type="button" hidden>${sheetIcon("quote")}${inPanel ? "BibTeX" : "Copy BibTeX"}</button>
        <p role="status"></p>
        <pre hidden><code>${bibtex}</code></pre>
      ` : ""}
    </div>
  `;
}

/** @param {string} authors */
function authorList(authors) {
  const names = authorNames(authors);
  if (names.length <= 12) return authors;
  return html`${names.slice(0, 6).join(", ")}
    <details class="paper-authors"><summary>and ${names.length - 6} more</summary>${names.slice(6).join(", ")}</details>`;
}

/** @param {Deck} deck */
function figureSources(deck) {
  const figures = deck.slides.map(slideFigure);
  const originals = new Set();
  const illustrations = new Set();
  for (const figure of figures) {
    if (!figure) continue;
    const source = figure.source.type === "paper" ? originals : illustrations;
    source.add(figure.image);
  }
  return [
    illustrations.size && `${illustrations.size} illustration${illustrations.size === 1 ? "" : "s"} by searxiv`,
    originals.size && `${originals.size} figure${originals.size === 1 ? "" : "s"} from the paper`,
  ].filter(Boolean).join(" and ");
}

/** @param {PublishedCard} paper @param {Deck} deck @param {CoverSlide | undefined} cover
 * @param {OutroSlide | undefined} outro @param {string | null} approval */
export function renderPaperDetails(paper, deck, cover, outro, approval) {
  const topic = paper.primaryTopic || "AI";
  const date = cover && html`<time datetime="${cover.date}">${shortDate.format(new Date(cover.date))}</time>`;
  const links = outro?.links ?? {
    pdf: `https://arxiv.org/pdf/${paper.arxivId}`, arxiv: `https://arxiv.org/abs/${paper.arxivId}`,
  };
  const figures = figureSources(deck);
  return {
    abstract: html`
      <section class="paper-abstract" aria-label="Abstract">
        <h1 id="paper-title">${paper.title}</h1>
        <p class="paper-abstract-text"><span>${paper.abstract || "Abstract unavailable."}</span>
          <a href="${links.arxiv}">Full abstract on arXiv</a>
        </p>
        ${paperLinks(links, outro?.bibtex)}
        <p class="paper-reference">arXiv ${paper.arxivId} · ${topic}${date ? html` · ${date}` : ""}</p>
      </section>
    `,
    about: html`
      <section class="paper-about">
        <h2>About this paper</h2>
        <dl>
          ${cover?.authors ? html`<div><dt>Authors</dt><dd>${authorList(cover.authors)}</dd></div>` : ""}
          ${cover?.affiliation ? html`<div><dt>From</dt><dd>${cover.affiliation}</dd></div>` : ""}
          ${cover?.venue ? html`<div><dt>Venue</dt><dd>${cover.venue}</dd></div>` : ""}
          ${date ? html`<div><dt>On arXiv</dt><dd>${date}</dd></div>` : ""}
          <div><dt>Topic</dt><dd><span class="paper-topic">
            <span class="cover-topic-square" data-palette="${topicPalette(topic)}" aria-hidden="true"></span>${topic}
          </span></dd></div>
          <div><dt>arXiv ID</dt><dd class="paper-id">${paper.arxivId}</dd></div>
          ${figures ? html`<div><dt>Figures</dt><dd>${figures}.</dd></div>` : ""}
          ${approval ? html`<div><dt>Checked</dt><dd class="paper-checked">
            ${sheetIcon("check")}<span>By a reviewer, <time datetime="${approval}">${shortDate.format(new Date(approval))}</time></span>
          </dd></div>` : ""}
        </dl>
        ${paperLinks(links, outro?.bibtex, true)}
        <p class="paper-independence">searxiv is an independent project. It is not affiliated with or endorsed by arXiv or Cornell University.</p>
      </section>
    `,
  };
}

/**
 * @param {PublishedCard} paper @param {Deck} deck
 * @param {CoverSlide | undefined} cover @param {OutroSlide | undefined} outro
 * @param {{ initialSlide: number, board?: SessionBoard, abstract: Markup, comments: Markup, textPath: string }} options
 */
export function renderPaperArticle(paper, deck, cover, outro, { initialSlide, board, abstract, comments, textPath }) {
  const more = renderCardOptions(paper, outro, html``);
  const header = postHeader(paper.primaryTopic, cover, outro?.links.code, more, board);
  const post = postChrome(header, undefined, (likeCount) => html`
    <div class="feed-caption">
      <p class="feed-caption-meta">${likeCount} · <span>${readingTime(deck.slides.length, deck.readTimeSeconds)}</span></p>
      <p class="feed-summary">${cover?.authors ? html`<strong>${shortAuthors(cover.authors)}</strong> ` : ""}<span>${deck.summary}</span></p>
    </div>
  `);
  return html`
    <article class="paper-page" aria-labelledby="paper-title">
      ${renderDeck(paper, deck, { initialSlide, post })}
      ${abstract}
      <div class="paper-utilities">
        ${comments}
        <a href="${textPath}">Read deck as plain text</a>
      </div>
      ${board ? html`<p class="paper-session-date">
        <time datetime="${board.sessionDate}">${boardDate.format(new Date(board.sessionDate)).replace(",", "")}</time>,
        board ${boardNumber(board.boardNumber)} of ${board.boardTotal}
      </p>` : ""}
    </article>
  `;
}
