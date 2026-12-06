import { html } from "hono/html";
import { paperPath } from "./catalogue.js";
import { renderDeck, renderPaperLinks } from "./deck.js";
import { shellIcon } from "./reader-shell.js";

/** @typedef {ReturnType<typeof html>} Markup */
/** @typedef {import("./catalogue.js").PublishedCard} PublishedCard */

const moreIcon = shellIcon(html`<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="4" />`);
const likeIcon = shellIcon(html`<path d="M12 20S4 15 4 9.6a4.2 4.2 0 0 1 8-1.7 4.2 4.2 0 0 1 8 1.7C20 15 12 20 12 20Z"/>`);
const commentIcon = shellIcon(html`<path d="M6 4h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7l-5 4v-4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z"/>`);
const shareIcon = shellIcon(html`<path d="M12 15V3m-4 4 4-4 4 4M5 12v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7"/>`);
const saveIcon = shellIcon(html`<path d="M6.5 4h11v16.4l-5.5-4.1-5.5 4.1z"/>`);

/** @param {PublishedCard} paper @param {string | undefined} flowHref @param {Markup} actions */
export function renderCard(paper, flowHref, actions) {
  const deck = /** @type {import("./deck.js").Deck} */ (JSON.parse(paper.content));
  const first = deck.slides[0];
  const last = deck.slides.at(-1);
  const cover = first.type === "cover" ? first : undefined;
  const links = last?.type === "outro" ? last.links : undefined;
  const topic = paper.primaryTopic ?? "AI";
  const readTime = deck.readTimeSeconds < 60
    ? `${deck.readTimeSeconds} sec` : `${Math.ceil(deck.readTimeSeconds / 60)} min`;
  const href = paperPath(paper.arxivId);
  const commentsHref = `${href}#comments`;

  /** @param {Markup} flowLink @param {Markup} arxivLink */
  const header = (flowLink, arxivLink) => html`
    <header class="feed-post-header">
      <div class="feed-byline">
        <div class="feed-publisher">
          <strong>${cover?.affiliation || "arXiv"}</strong>
          ${links?.code ? html`<a class="feed-code" href="${links.code}"><span>Code</span></a>` : ""}
        </div>
        <p>${cover?.authors ? `${cover.authors} in ${topic}` : topic}</p>
      </div>
      <details class="feed-disclosure">
        <summary class="feed-icon-button" aria-label="More options">${moreIcon}</summary>
        <div class="feed-disclosure-panel feed-more">
          ${flowLink}
          <a href="${href}">Open paper</a>
          ${links ? renderPaperLinks({ pdf: links.pdf, arxiv: links.arxiv }) : ""}
          ${arxivLink}
          ${actions}
        </div>
      </details>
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
    </div>
  `;

  return html`
    <article aria-label="${paper.title}">
      ${renderDeck(paper, deck, { flowHref, paperHref: href, post: { header, footer, likeIcon, shareIcon } })}
    </article>
  `;
}
