import { html } from "hono/html";
import { renderCover } from "./cover.js";
import { readerSheet, sheetIcon, sheetRow } from "./reader-sheets.js";
import { saveControl } from "./reading-list.js";
import { renderEquation, renderFigure, renderResultsTable } from "./rich-slides.js";

export const carouselAssets = html`
  <link rel="stylesheet" href="/carousel.css">
  <link rel="stylesheet" href="/cover.css">
  <link rel="stylesheet" href="/rich-slides.css">
  <script type="module" src="/carousel.js"></script>
`;

/**
 * @typedef {{type: "cover", number: number, kicker: string, headline: string,
 * heroStat?: {value: string | number, label: string}, originalTitle: string,
 * authors: string, date: string, affiliation?: string, venue?: string,
 * figure?: import("./cover.js").CoverFigure}} CoverSlide
 * @typedef {{arxivId: string, title: string, content: string, likeCount: number, primaryTopic?: string | null}} StoredDeck
 * @typedef {{label: string, text: string}} ContrastSide
 * @typedef {{type: "contrast", number: number, heading: string, before: ContrastSide,
 * after: ContrastSide, takeaway?: string}} ContrastSlide
 * @typedef {{type: "steps", number: number, heading: string, steps: {title: string, body: string}[]}} StepsSlide
 * @typedef {{type: "limitations", number: number, heading: string,
 * caveats: {title: string, detail: string}[], bestUsedWhen?: string}} LimitationsSlide
 * @typedef {{type: "outro", number: number, takeaways: string[], bibtex: string,
 * links: {pdf: string, arxiv: string, code?: string, project?: string, model?: string}}} OutroSlide
 * @typedef {import("./rich-slides.js").EquationSlide} EquationSlide
 * @typedef {import("./rich-slides.js").ResultsTableSlide} ResultsTableSlide
 * @typedef {import("./rich-slides.js").FigureSlide} FigureSlide
 * @typedef {CoverSlide | ContrastSlide | StepsSlide | LimitationsSlide | OutroSlide | EquationSlide | ResultsTableSlide | FigureSlide} Slide
 * @typedef {{paperVersion: number, summary: string, readTimeSeconds: number, slides: Slide[]}} Deck
 * @typedef {ReturnType<typeof html>} Markup
 * @typedef {{ navigation: Markup, counter: Markup, like: Markup, likeCount: Markup, share: Markup, save: Markup }} DeckActions
 * @typedef {{
 *   header: Markup,
 *   footer: (actions: DeckActions) => Markup,
 *   likeIcon: Markup,
 *   shareIcon: Markup,
 *   saveIcon: Markup,
 * }} PostChrome
 */

/** @param {ContrastSlide} slide */
function renderContrast(slide) {
  return html`
    <h2>${slide.heading}</h2>
    <dl>
      <dt>${slide.before.label}</dt>
      <dd>${slide.before.text}</dd>
      <dt>${slide.after.label}</dt>
      <dd>${slide.after.text}</dd>
    </dl>
    ${slide.takeaway ? html`<p>${slide.takeaway}</p>` : ""}
  `;
}

/** @param {StepsSlide} slide */
function renderSteps(slide) {
  return html`
    <h2>${slide.heading}</h2>
    <ol>
      ${slide.steps.map(({ title, body }) => html`<li><h3>${title}</h3><p>${body}</p></li>`)}
    </ol>
  `;
}

/** @param {LimitationsSlide} slide */
function renderLimitations(slide) {
  return html`
    <h2>${slide.heading}</h2>
    <ul>
      ${slide.caveats.map(({ title, detail }) => html`<li><h3>${title}</h3><p>${detail}</p></li>`)}
    </ul>
    ${slide.bestUsedWhen ? html`<p><strong>Best used when</strong> <span>${slide.bestUsedWhen}</span></p>` : ""}
  `;
}

/** @param {OutroSlide["links"]} links */
function renderPaperLinks({ pdf, arxiv, code, project, model }) {
  const links = [
    ["arXiv page", arxiv],
    ["Code", code],
    ["Project", project],
    ["Model", model],
  ];
  return html`<ul>
    ${pdf ? html`<li><a href="${pdf}" data-open-pdf>Read the PDF</a></li>` : ""}
    ${links.map(([label, url]) => url ? html`<li><a href="${url}">${label}</a></li>` : "")}
  </ul>`;
}

/** @param {OutroSlide} slide */
function renderOutro(slide) {
  return html`
    <h2>Takeaways</h2>
    <ul>${slide.takeaways.map((takeaway) => html`<li>${takeaway}</li>`)}</ul>
    ${renderPaperLinks(slide.links)}
    <div data-bibtex-citation>
      <h3>BibTeX</h3>
      <button type="button" hidden>Copy BibTeX</button>
      <span role="status"></span>
      <pre><code>${slide.bibtex}</code></pre>
    </div>
  `;
}

/** @param {Exclude<Slide, CoverSlide>} slide */
function renderSlide(slide) {
  switch (slide.type) {
    case "contrast": return renderContrast(slide);
    case "figure": return renderFigure(slide);
    case "steps": return renderSteps(slide);
    case "equation": return renderEquation(slide);
    case "results_table": return renderResultsTable(slide);
    case "limitations": return renderLimitations(slide);
    case "outro": return renderOutro(slide);
    default: return html`<h2>Slide unavailable</h2>`;
  }
}

/**
 * @param {Pick<StoredDeck, "arxivId" | "title" | "likeCount" | "primaryTopic">} paper
 * @param {Deck} deck
 * @param {{ paperHref?: string, initialSlide?: number, flowHref?: string, post?: PostChrome, preview?: boolean }} [options]
 */
export function renderDeck(paper, deck, { paperHref, initialSlide = 1, flowHref, post, preview = false } = {}) {
  const { slides } = deck;
  const total = slides.length;
  const current = Number.isSafeInteger(initialSlide) && initialSlide >= 1 && initialSlide <= total ? initialSlide : 1;
  const flowLink = html`${flowHref ? html`<a data-open-flow href="${flowHref}">Open in Flow</a>` : ""}`;
  const arxivLink = html`<a href="https://arxiv.org/abs/${paper.arxivId}">arXiv:${paper.arxivId}</a>`;
  const navigation = html`
    <div data-slide-controls hidden>
      <button type="button" data-previous-slide aria-label="Previous slide" aria-disabled="${String(current === 1)}">←</button>
      <button type="button" data-next-slide aria-label="Next slide" aria-disabled="${String(current === total)}">→</button>
    </div>
  `;
  const counter = html`<p data-slide-counter aria-live="polite" aria-atomic="true">${post ? html`
    <span data-counter-announcement>Slide ${current} of ${total}</span>
    <span data-counter-display aria-hidden="true">${current}/${total}</span>
  ` : `Slide ${current} of ${total}`}</p>`;
  const likeCount = html`<span data-like-count aria-live="polite">${paper.likeCount} ${paper.likeCount === 1 ? "like" : "likes"}</span>`;
  const like = html`
    <div data-paper-likes="${paper.arxivId}">
      <button type="button" aria-label="Like" disabled>${post?.likeIcon ?? "Like"}</button>
      ${post ? "" : likeCount}
      <span role="alert"></span>
    </div>
  `;
  const save = saveControl(paper.arxivId, post ? { buttonClass: "feed-icon-button feed-save", icon: post.saveIcon } : undefined);
  const shareId = `share-${paper.arxivId}`;
  const share = html`
    <div data-paper-share>
      <button type="button" class="sheet-icon-button" data-show-sheet="${shareId}" aria-haspopup="dialog"
        aria-label="Share" hidden>${post?.shareIcon ?? sheetIcon("share")}</button>
      ${readerSheet(shareId, "Share", html`
        <p class="sheet-note" data-share-slide>Slide ${current} of ${total}. Links open on this slide.</p>
        <button type="button" class="sheet-row" data-copy-slide-link>
          ${sheetRow("link", "Copy link to this slide")}
        </button>
        <button type="button" class="sheet-row" data-native-share disabled>
          ${sheetRow("share", "Share to an app")}
        </button>
        <p class="sheet-note" role="status"></p>
      `)}
      ${post ? "" : save}
    </div>
  `;
  return html`
    <section data-carousel="${paper.arxivId}" data-paper-version="${deck.paperVersion}"
      ${preview ? "" : html`data-paper="/p/${encodeURIComponent(paper.arxivId)}"`}
      aria-label="${paper.title}" aria-roledescription="carousel">
      ${post?.header ?? ""}
      <progress aria-label="Deck progress" value="${current}" max="${total}"></progress>
      ${post ? "" : html`${navigation}${counter}${flowHref ? html`<p>${flowLink}</p>` : ""}`}
      ${slides.map((slide, index) => html`
        <div data-slide class="${slide.type === "cover" ? "cover-slide" : ""}" tabindex="0" role="group" aria-roledescription="slide" aria-label="${index + 1} of ${total}"
          ${index + 1 === current ? "" : "hidden"}>
          ${slide.type === "cover" ? renderCover(slide, paper, deck, paperHref) : renderSlide(slide)}
        </div>
      `)}
      ${preview ? "" : html`${post ? post.footer({ navigation, counter, like, likeCount, share, save }) : html`${like}${share}<p>${arxivLink}</p>`}
      <p role="status" data-offline-deck></p>`}
    </section>
  `;
}
