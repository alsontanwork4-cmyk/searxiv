import { html } from "hono/html";
import { commentsLabel, shortAuthors } from "./post-text.js";
import { boardNumber, renderBoardTile } from "./board-tile.js";
import { renderCardOptions } from "./card-options.js";
import { paperPath } from "./catalogue.js";
import { fullSlide } from "./cover.js";
import { renderDeck } from "./deck.js";
import { boardAnchor, dateLabel, readingTime } from "./feed-session.js";
import { shellIcon } from "./reader-shell.js";

/** @typedef {ReturnType<typeof html>} Markup */
/** @typedef {import("./catalogue.js").PublishedCard} PublishedCard */
/** @typedef {import("./feed-session.js").BoardPosition} BoardPosition */
/** @typedef {import("./deck.js").CoverSlide} CoverSlide */

const likeIcon = shellIcon(html`<path d="M12 20S4 15 4 9.6a4.2 4.2 0 0 1 8-1.7 4.2 4.2 0 0 1 8 1.7C20 15 12 20 12 20Z"/>`);
const commentIcon = shellIcon(html`<path d="M6 4h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7l-5 4v-4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z"/>`);
const shareIcon = shellIcon(html`<path d="M12 15V3m-4 4 4-4 4 4M5 12v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7"/>`);
const saveIcon = shellIcon(html`<path d="M6.5 4h11v16.4l-5.5-4.1-5.5 4.1z"/>`);

/** @param {string | null} primaryTopic @param {CoverSlide | undefined} cover
 * @param {string | undefined} code @param {Markup} options @param {BoardPosition} [board] */
export function postHeader(primaryTopic, cover, code, options, board) {
  const topic = primaryTopic ?? "AI";
  return html`
    <header class="feed-post-header">
      ${board ? renderBoardTile(board.boardNumber, primaryTopic, { read: board.boardRead === 1, size: "post", label: true }) : ""}
      <div class="feed-byline">
        <div class="feed-publisher">
          <strong>${cover?.affiliation || "arXiv"}</strong>
          ${code ? html`<a class="feed-code" href="${code}"><span>Code</span></a>` : ""}
        </div>
        <p>${cover?.authors ? `${shortAuthors(cover.authors)} in ${topic}` : topic}</p>
      </div>
      ${options}
    </header>
  `;
}

/** @param {Markup} header @param {string | undefined} commentsHref @param {(likes: Markup) => Markup} caption
 * @returns {import("./deck.js").PostChrome} */
export function postChrome(header, commentsHref, caption) {
  const comments = commentsHref
    ? html`<a class="feed-icon-button" href="${commentsHref}" aria-label="Comments">${commentIcon}</a>`
    : html`<button type="button" class="feed-icon-button" data-show-sheet="comments-sheet"
      aria-label="Comments" aria-haspopup="dialog">${commentIcon}</button>`;
  return {
    header, likeIcon, shareIcon, saveIcon,
    footer: ({ navigation, counter, like, likeCount, share, save }) => html`
      <div class="feed-actions">
        ${like}
        ${comments}
        ${share}
        ${counter}
        ${navigation}
        ${save}
      </div>
      ${caption(likeCount)}
    `,
  };
}

/** @param {PublishedCard & BoardPosition} paper @param {string | undefined} flowHref @param {Markup} actions */
export function renderCard(paper, flowHref, actions) {
  const deck = /** @type {import("./deck.js").Deck} */ (JSON.parse(paper.content));
  const first = deck.slides[0];
  const outro = deck.slides.at(-1);
  const cover = first.type === "cover" ? first : undefined;
  const href = paperPath(paper.arxivId);
  const commentsHref = `${href}#comments`;
  const day = paper.sessionDate === new Date().toISOString().slice(0, 10) ? "Today" : dateLabel(paper.sessionDate);
  const options = renderCardOptions(paper, outro, actions, { paperHref: href, flowHref });
  const header = postHeader(paper.primaryTopic, cover, outro?.type === "outro" ? outro.links.code : undefined, options, paper);
  const post = postChrome(header, commentsHref, (likeCount) => html`
    <div class="feed-caption">
      ${fullSlide(first) ? html`<h2 class="feed-title"><a href="${href}">${paper.title}</a></h2>` : ""}
      <p class="feed-caption-meta">
        ${likeCount} · <span>${readingTime(deck.slides.length, deck.readTimeSeconds)}</span>
      </p>
      <p class="feed-summary">${cover?.authors ? html`<strong>${shortAuthors(cover.authors)}</strong> ` : ""}${deck.summary}</p>
      <details class="feed-caption-details">
        <summary><span>more</span><span>less</span></summary>
        <h3>Abstract</h3>
        <p>${paper.abstract ?? "Abstract unavailable."}</p>
      </details>
      <a href="${commentsHref}">${commentsLabel(paper.commentCount)}</a>
      <p class="feed-board-date">${day}, board ${boardNumber(paper.boardNumber)} of ${paper.boardTotal}</p>
    </div>
  `);

  return html`
    <article id="${boardAnchor(paper.arxivId)}" aria-label="${paper.title}">
      ${renderDeck(paper, deck, { paperHref: href, post })}
    </article>
  `;
}
