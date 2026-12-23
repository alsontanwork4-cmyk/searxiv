import { html } from "hono/html";
import { shortAuthors } from "./post-text.js";
import { collectionPickerButton } from "./collection-controls.js";
import { fullSlide, renderCover, topicPalette } from "./cover.js";
import { flagAssets, renderFlagAction, renderFlagSheet } from "./flags.js";
import { readerSheet, sheetIcon, sheetRow } from "./reader-sheets.js";
import { saveControl } from "./reading-list.js";
import { renderEquation, renderFigure, renderResultsTable } from "./rich-slides.js";
import { renderSlideFrame } from "./slide-frame.js";
import { portraitSize } from "./slide-image.js";

const downloadSignInLabel = html`<span class="share-sign-in">${sheetIcon("account")} Sign in first</span>`;

const framedSlideNames = new Map([
  ["contrast", "Before and after"],
  ["figure", "Figure"],
  ["steps", "How it works"],
  ["equation", "The equation"],
  ["results_table", "Results"],
  ["limitations", "The catch"],
  ["outro", "Takeaways"],
]);

export const carouselAssets = html`
  <link rel="stylesheet" href="/carousel.css">
  <link rel="stylesheet" href="/share-sheet.css">
  <link rel="stylesheet" href="/cover.css">
  <link rel="stylesheet" href="/rich-slides.css">
  <link rel="stylesheet" href="/text-slides.css">
  <script type="module" src="/carousel.js"></script>
  ${flagAssets}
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
 * @typedef {{type: "outro", number: number, figure?: import("./cover.js").CoverFigure, figureReference?: string, takeaways: string[], caveat?: string, bibtex: string,
 * links: {pdf: string, arxiv: string, code?: string, project?: string, model?: string}}} OutroSlide
 * @typedef {import("./rich-slides.js").EquationSlide} EquationSlide
 * @typedef {import("./rich-slides.js").ResultsTableSlide} ResultsTableSlide
 * @typedef {import("./rich-slides.js").FigureSlide} FigureSlide
 * @typedef {CoverSlide | ContrastSlide | StepsSlide | LimitationsSlide | OutroSlide | EquationSlide | ResultsTableSlide | FigureSlide} Slide
 * @typedef {{paperVersion: number, summary: string, readTimeSeconds: number, slides: Slide[]}} Deck
 * @typedef {ReturnType<typeof html>} Markup
 * @typedef {{ navigation: Markup, counter: Markup, like: Markup, likeCount: Markup, share: Markup, save: Markup }} DeckActions
 * @typedef {{
 *   header?: Markup,
 *   footer: (actions: DeckActions) => Markup,
 *   likeIcon: Markup,
 *   shareIcon: Markup,
 *   saveIcon: Markup,
 *   compactLikeCount?: boolean,
 * }} PostChrome
 */

/** @param {ContrastSlide} slide */
function renderContrast(slide) {
  return html`
    <h2>${slide.heading}</h2>
    <dl class="slide-contrast">
      <div role="group" class="slide-before">
        <dt>${slide.before.label}</dt>
        <dd class="text-slide-copy">${slide.before.text}</dd>
      </div>
      <div role="group" class="slide-after">
        <dt>${slide.after.label}</dt>
        <dd class="text-slide-copy">${slide.after.text}</dd>
      </div>
    </dl>
    ${slide.takeaway ? html`<p class="contrast-takeaway text-slide-copy">${slide.takeaway}</p>` : ""}
  `;
}

/** @param {StepsSlide} slide */
function renderSteps(slide) {
  return html`
    <h2>${slide.heading}</h2>
    <ol class="slide-steps" role="list">
      ${slide.steps.map(({ title, body }, index) => html`
        <li>
          <span class="step-number" aria-hidden="true">${index + 1}</span>
          <div>
            <h3 class="text-slide-copy">${title}</h3>
            <p class="text-slide-copy">${body}</p>
          </div>
        </li>
      `)}
    </ol>
  `;
}

/** @param {LimitationsSlide} slide */
function renderLimitations(slide) {
  return html`
    <h2>${slide.heading}</h2>
    <ul class="slide-caveats" role="list">
      ${slide.caveats.map(({ title, detail }) => html`
        <li>
          <div>
            <h3 class="text-slide-copy">${title}</h3>
            <p class="text-slide-copy">${detail}</p>
          </div>
        </li>
      `)}
    </ul>
    ${slide.bestUsedWhen ? html`<p class="slide-best-use text-slide-copy">Best used when <span>${slide.bestUsedWhen}</span></p>` : ""}
  `;
}

/** @param {OutroSlide["links"]} links @param {ReturnType<typeof html>} [actions] */
function renderPaperLinks({ pdf, arxiv, code, project, model }, actions) {
  /** @type {[string, string | undefined, Parameters<typeof sheetIcon>[0]][]} */
  const links = [
    ["arXiv page", arxiv, "link"],
    ["Code", code, "code"],
    ["Project", project, "link"],
    ["Model", model, "link"],
  ];
  if (actions) [links[0], links[1]] = [links[1], links[0]];
  return html`<ul class="${actions ? "outro-links" : ""}" role="list">
    ${pdf ? html`<li><a href="${pdf}" data-open-pdf>${actions ? sheetIcon("pdf") : ""}Read the PDF</a></li>` : ""}
    ${links.map(([label, url, icon]) => url ? html`<li><a href="${url}">${actions ? sheetIcon(icon) : ""}${label}</a></li>` : "")}
    ${actions ?? ""}
  </ul>`;
}

/** @param {OutroSlide} slide @param {string} shareId */
function renderOutro(slide, shareId) {
  return html`
    <h2>Why it matters</h2>
    <ul class="outro-takeaways" role="list">
      ${slide.takeaways.map((takeaway) => html`<li class="text-slide-copy"><span>${takeaway}</span></li>`)}
    </ul>
    ${slide.caveat ? html`<p class="text-slide-copy">${slide.caveat}</p>` : ""}
    ${outroActions(slide, shareId)}
  `;
}

/** @param {OutroSlide} slide @param {string} shareId */
function outroActions(slide, shareId) {
  return html`
    <div class="outro-end" data-bibtex-citation>
      ${renderPaperLinks(slide.links, html`
        <li><button type="button" hidden>${sheetIcon("quote")}Copy BibTeX</button></li>
        <li><button type="button" data-show-sheet="${shareId}" aria-haspopup="dialog" hidden>${sheetIcon("share")}Share deck</button></li>
      `)}
      <p class="outro-copy-status" role="status"></p>
      <pre role="region" aria-label="BibTeX citation" tabindex="0" data-slide-scroll><code>${slide.bibtex}</code></pre>
      <p class="outro-note">Checked against the paper by a reviewer before publishing. The paper belongs to its authors.</p>
    </div>
  `;
}

/** @param {Exclude<Slide, CoverSlide>} slide @param {string} shareId */
function renderSlide(slide, shareId) {
  switch (slide.type) {
    case "contrast": return renderContrast(slide);
    case "figure": return renderFigure(slide);
    case "steps": return renderSteps(slide);
    case "equation": return renderEquation(slide);
    case "results_table": return renderResultsTable(slide);
    case "limitations": return renderLimitations(slide);
    case "outro": return renderOutro(slide, shareId);
    default: return html`<h2>Slide unavailable</h2>`;
  }
}

/**
 * @param {Pick<StoredDeck, "arxivId" | "title" | "likeCount" | "primaryTopic">} paper
 * @param {Deck} deck
 * @param {{ paperHref?: string, initialSlide?: number, flowHref?: string, post?: PostChrome, preview?: boolean,
 * previewFooter?: (controls: Pick<DeckActions, "navigation" | "counter">) => Markup }} [options]
 */
export function renderDeck(paper, deck, { paperHref, initialSlide = 1, flowHref, post, preview = false, previewFooter } = {}) {
  const { slides } = deck;
  const total = slides.length;
  const current = Number.isSafeInteger(initialSlide) && initialSlide >= 1 && initialSlide <= total ? initialSlide : 1;
  const flowLink = html`${flowHref ? html`<a data-open-flow href="${flowHref}">Open in Flow</a>` : ""}`;
  const arxivLink = html`<a href="https://arxiv.org/abs/${paper.arxivId}">arXiv:${paper.arxivId}</a>`;
  const arrows = html`
    <button type="button" data-previous-slide aria-label="Previous slide" aria-disabled="${String(current === 1)}">${sheetIcon("previous")}</button>
    <button type="button" data-next-slide aria-label="Next slide" aria-disabled="${String(current === total)}">${sheetIcon("next")}</button>
  `;
  const navigation = html`<div data-slide-controls hidden>${arrows}</div>`;
  const counter = html`<p data-slide-counter aria-live="polite" aria-atomic="true">${post ? html`
    <span data-counter-announcement>Slide ${current} of ${total}</span>
    <span data-counter-display aria-hidden="true">${current}/${total}</span>
  ` : `Slide ${current} of ${total}`}</p>`;
  const likes = `${paper.likeCount} ${paper.likeCount === 1 ? "like" : "likes"}`;
  const likeCount = html`<span data-like-count aria-live="polite">${post?.compactLikeCount ? html`
    <span data-like-count-announcement>${likes}</span>
    <span data-like-count-display aria-hidden="true">${paper.likeCount}</span>
  ` : likes}</span>`;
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
      ${post ? "" : renderFlagAction(paper.arxivId, true)}
      ${readerSheet(shareId, "Share", html`
        <p class="sheet-note" data-share-slide>Slide ${current} of ${total}. Links open on this slide.</p>
        <button type="button" class="sheet-row" data-copy-slide-link>
          ${sheetRow("link", "Copy link to this slide")}
        </button>
        <button type="button" class="sheet-row" data-native-share disabled>
          ${sheetRow("share", "Share to an app")}
        </button>
        <hr class="sheet-rule">
        <button type="button" class="sheet-row share-download" data-download-slide
          aria-label="Download this slide" aria-describedby="${shareId}-slide-size">
          ${sheetRow("picture", "Download this slide",
            `${portraitSize.width} × ${portraitSize.height} PNG, sized for social feeds`, `${shareId}-slide-size`)}
          ${downloadSignInLabel}
        </button>
        <button type="button" class="sheet-row share-download" data-download-deck
          aria-label="Download the whole deck" aria-describedby="${shareId}-deck-size">
          ${sheetRow("download", "Download the whole deck", `${total} PNGs in a ZIP`, `${shareId}-deck-size`)}
          ${downloadSignInLabel}
        </button>
        <p class="sheet-note" role="status"></p>
      `)}
      ${post ? "" : html`${save}${collectionPickerButton()}`}
    </div>
  `;
  return html`
    <section data-carousel="${paper.arxivId}" data-paper-version="${deck.paperVersion}" data-palette="${topicPalette(paper.primaryTopic)}"
      ${preview ? "" : html`data-paper="/p/${encodeURIComponent(paper.arxivId)}"`}
      aria-label="${paper.title}" aria-roledescription="carousel">
      ${post?.header ?? ""}
      <progress aria-label="Deck progress" value="${current}" max="${total}"></progress>
      ${post || previewFooter ? "" : html`${navigation}${counter}${flowHref ? html`<p>${flowLink}</p>` : ""}`}
      <div class="deck-frame">
      <div class="deck-stage" data-deck-stage>
      ${slides.some(fullSlide) ? html`
        <div class="slide-segments deck-segments" data-deck-segments aria-hidden="true">
          ${slides.map((_, index) => html`<span class="${index < current ? "slide-segment-read" : ""}"></span>`)}
        </div>
      ` : ""}
      ${slides.map((slide, index) => {
        const artwork = fullSlide(slide);
        if (artwork) {
          const reference = slide.type === "cover" ? slide.kicker : "figureReference" in slide ? slide.figureReference : "";
          return html`
            <div data-slide class="designed-slide" tabindex="0" role="group" aria-roledescription="slide"
              aria-label="${index + 1} of ${total}" ${index + 1 === current ? "" : "hidden"}>
              <img src="${artwork.image}" alt="${artwork.alt}" width="1080" height="1350" loading="${index + 1 === current ? "eager" : "lazy"}">
              <details>
                <summary><span>AI illustration · ${reference}</span> <span class="artwork-toggle">Read text</span></summary>
                ${slide.type === "cover" ? html`<p>${shortAuthors(slide.authors)} · ${slide.date}</p>` : ""}
                <p>${artwork.transcript}</p>
              </details>
              ${slide.type === "outro" ? outroActions(slide, shareId) : ""}
            </div>
          `;
        }
        const name = framedSlideNames.get(slide.type);
        const classes = slide.type === "cover" ? "framed-slide cover-slide" : name ? "framed-slide" : "";
        let content = slide.type === "cover" ? renderCover(slide, paper, deck, paperHref) : renderSlide(slide, shareId);
        if (name) {
          content = renderSlideFrame(paper.arxivId, slide.number, total, html`
            <div class="slide-body text-slide-body">${content}</div>
          `, name);
        }
        return html`
          <div data-slide class="${classes}" tabindex="0" role="group" aria-roledescription="slide" aria-label="${index + 1} of ${total}"
            ${index + 1 === current ? "" : "hidden"}>${content}</div>
        `;
      })}
      </div>
      ${post ? html`<div class="deck-arrows" data-slide-controls hidden>${arrows}</div>` : ""}
      </div>
      ${previewFooter?.({ navigation, counter }) ?? ""}
      ${preview ? "" : html`${post ? post.footer({ navigation, counter, like, likeCount, share, save }) : html`${like}${share}<p>${arxivLink}</p>`}
      ${renderFlagSheet(paper.arxivId)}
      <p role="status" data-offline-deck></p>`}
    </section>
  `;
}
