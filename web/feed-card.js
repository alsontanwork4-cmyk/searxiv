import { html } from "hono/html";
import { boardNumber, renderBoardTile } from "./board-tile.js";
import { renderCardOptions } from "./card-options.js";
import { paperPath } from "./catalogue.js";
import { renderDeck } from "./deck.js";
import { boardAnchor, dateLabel } from "./feed-session.js";
import { shellIcon } from "./reader-shell.js";

/** @typedef {ReturnType<typeof html>} Markup */
/** @typedef {import("./catalogue.js").PublishedCard} PublishedCard */

const likeIcon = shellIcon(html`<path d="M12 20S4 15 4 9.6a4.2 4.2 0 0 1 8-1.7 4.2 4.2 0 0 1 8 1.7C20 15 12 20 12 20Z"/>`);
const commentIcon = shellIcon(html`<path d="M6 4h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7l-5 4v-4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z"/>`);
const shareIcon = shellIcon(html`<path d="M12 15V3m-4 4 4-4 4 4M5 12v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7"/>`);
const saveIcon = shellIcon(html`<path d="M6.5 4h11v16.4l-5.5-4.1-5.5 4.1z"/>`);

/** @param {PublishedCard & import("./feed-session.js").BoardPosition} paper @param {string | undefined} flowHref @param {Markup} actions */
export function renderCard(paper, flowHref, actions) {
  const deck = /** @type {import("./deck.js").Deck} */ (JSON.parse(paper.content));
  const first = deck.slides[0];
  const outro = deck.slides.at(-1);
  const cover = first.type === "cover" ? first : undefined;
  const links = outro?.type === "outro" ? outro.links : undefined;
  const topic = paper.primaryTopic ?? "AI";
  const readTime = deck.readTimeSeconds < 60
    ? `${deck.readTimeSeconds} sec` : `${Math.ceil(deck.readTimeSeconds / 60)} min`;
  const href = paperPath(paper.arxivId);
  const commentsHref = `${href}#comments`;
  const day = paper.sessionDate === new Date().toISOString().slice(0, 10) ? "Today" : dateLabel(paper.sessionDate);

  const header = html`
    <header class="feed-post-header">
      ${renderBoardTile(paper.boardNumber, paper.primaryTopic, { read: paper.boardRead === 1, size: "post", label: true })}
      <div class="feed-byline">
        <div class="feed-publisher">
          <strong>${cover?.affiliation || "arXiv"}</strong>
          ${links?.code ? html`<a class="feed-code" href="${links.code}"><span>Code</span></a>` : ""}
        </div>
        <p>${cover?.authors ? `${cover.authors} in ${topic}` : topic}</p>
      </div>
      ${renderCardOptions(paper, outro, actions, { paperHref: href, flowHref })}
    </header>
  `;

  /** @param {import("./deck.js").DeckActions} controls */
  const footer = ({ navigation, counter, like, likeCount, share }) => html`
    <div class="feed-actions">
      ${like}
      <a class="feed-icon-button" href="${commentsHref}" aria-label="Comments">${commentIcon}</a>
      ${share}
      ${counter}
      ${navigation}
      <button class="feed-icon-button feed-save" type="button" aria-label="Save paper"
        aria-haspopup="dialog" data-show-save disabled>${saveIcon}</button>
    </div>
    <div class="feed-caption">
      <p class="feed-caption-meta">
        ${likeCount} · <span>${deck.slides.length} slides, ${readTime}</span>
      </p>
      <p class="feed-summary">${cover?.authors ? html`<strong>${cover.authors}</strong> ` : ""}${deck.summary}</p>
      <details class="feed-caption-details">
        <summary><span>more</span><span>less</span></summary>
        <h3>Abstract</h3>
        <p>${paper.abstract ?? "Abstract unavailable."}</p>
      </details>
      <a href="${commentsHref}">View all ${paper.commentCount} ${paper.commentCount === 1 ? "comment" : "comments"}</a>
      <p class="feed-board-date">${day}, board ${boardNumber(paper.boardNumber)} of ${paper.boardTotal}</p>
    </div>
  `;

  return html`
    <article id="${boardAnchor(paper.arxivId)}" aria-label="${paper.title}">
      ${renderDeck(paper, deck, { paperHref: href, post: { header, footer, likeIcon, shareIcon } })}
    </article>
  `;
}
