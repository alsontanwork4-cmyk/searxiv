import { html } from "hono/html";
import { readerSheet, sheetIcon, sheetRow } from "./reader-sheets.js";
import { renderEquation, renderFigure, renderResultsTable } from "./rich-slides.js";

export const carouselAssets = html`
  <link rel="stylesheet" href="/carousel.css">
  <link rel="stylesheet" href="/rich-slides.css">
  <script type="module" src="/carousel.js"></script>
`;

/**
 * @typedef {{type: "cover", number: number, kicker: string, headline: string,
 * heroStat?: {value: string | number, label: string}, originalTitle: string,
 * authors: string, date: string, affiliation?: string, venue?: string}} CoverSlide
 * @typedef {{arxivId: string, title: string, content: string, likeCount: number}} StoredDeck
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
 */

/** @param {CoverSlide} slide @param {string} [paperHref] */
function renderCover(slide, paperHref) {
  return html`
    <p>${slide.kicker}</p>
    <h2>${paperHref ? html`<a href="${paperHref}">${slide.headline}</a>` : slide.headline}</h2>
    ${slide.heroStat ? html`
      <p><strong>${String(slide.heroStat.value)}</strong> <span>${slide.heroStat.label}</span></p>
    ` : ""}
    <p>${slide.originalTitle}</p>
    <p>${slide.authors}</p>
    <p><time datetime="${slide.date}">${slide.date}</time></p>
    ${slide.affiliation ? html`<p>${slide.affiliation}</p>` : ""}
    ${slide.venue ? html`<p>${slide.venue}</p>` : ""}
  `;
}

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
export function renderPaperLinks({ pdf, arxiv, code, project, model }) {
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

/** @param {Slide} slide @param {string} [paperHref] */
function renderSlide(slide, paperHref) {
  switch (slide.type) {
    case "cover": return renderCover(slide, paperHref);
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
 * @param {StoredDeck} paper
 * @param {Deck} deck
 * @param {{ paperHref?: string, initialSlide?: number, flowHref?: string }} [options]
 */
export function renderDeck(paper, deck, { paperHref, initialSlide = 1, flowHref } = {}) {
  const { slides } = deck;
  const total = slides.length;
  const current = Number.isSafeInteger(initialSlide) && initialSlide >= 1 && initialSlide <= total ? initialSlide : 1;
  const shareId = `share-${paper.arxivId}`;
  return html`
    <section data-carousel="${paper.arxivId}" data-paper-version="${deck.paperVersion}"
      data-paper="/p/${encodeURIComponent(paper.arxivId)}"
      aria-label="${paper.title}" aria-roledescription="carousel">
      <progress aria-label="Deck progress" value="${current}" max="${total}"></progress>
      <div data-slide-controls hidden>
        <button type="button" data-previous-slide aria-label="Previous slide" aria-disabled="${String(current === 1)}">←</button>
        <button type="button" data-next-slide aria-label="Next slide" aria-disabled="${String(current === total)}">→</button>
      </div>
      <p data-slide-counter aria-live="polite" aria-atomic="true">Slide ${current} of ${total}</p>
      ${flowHref ? html`<p><a data-open-flow href="${flowHref}">Open in Flow</a></p>` : ""}
      ${slides.map((slide, index) => html`
        <div data-slide tabindex="0" role="group" aria-roledescription="slide" aria-label="${index + 1} of ${total}"
          ${index + 1 === current ? "" : "hidden"}>
          ${renderSlide(slide, paperHref)}
        </div>
      `)}
      <div data-paper-likes="${paper.arxivId}">
        <button type="button" disabled>Like</button>
        <span data-like-count aria-live="polite">${paper.likeCount} ${paper.likeCount === 1 ? "like" : "likes"}</span>
        <span role="alert"></span>
      </div>
      <div data-paper-share>
        <button type="button" class="sheet-icon-button" data-show-sheet="${shareId}" aria-haspopup="dialog"
          aria-label="Share" hidden>${sheetIcon("share")}</button>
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
      </div>
      <p><a href="https://arxiv.org/abs/${paper.arxivId}">arXiv:${paper.arxivId}</a></p>
      <p role="status" data-offline-deck></p>
    </section>
  `;
}
