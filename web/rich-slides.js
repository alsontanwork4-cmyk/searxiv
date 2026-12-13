import { html, raw } from "hono/html";
import katex from "katex";
import { sheetIcon } from "./reader-sheets.js";

/**
 * @typedef {{type: "equation", number: number, heading: string, latex: string, intuition: string,
 * legend: {symbol: string, meaning: string, accentColour: string}[]}} EquationSlide
 * @typedef {string | number} DisplayValue
 * @typedef {{type: "results_table", number: number, heading: string, footnote: string, rowLabel?: string, display?: "bars" | "table",
 * columns: {label: string, direction: "up" | "down" | "neutral"}[],
 * rows: {method: string, values: DisplayValue[], proposed: boolean, delta?: DisplayValue}[]}} ResultsTableSlide
 * @typedef {{type: "paper", licence: string, attribution: string} | {type: "illustration", attribution?: string, fullSlide?: boolean}} FigureSource
 * @typedef {{type: "figure", number: number, heading?: string, figureReference: string, image: string,
 * caption?: string, alt?: string, transcript?: string, aspectRatio: number, source: FigureSource}} FigureSlide
 */

/** @param {string} latex @param {boolean} [displayMode] */
export function mathMarkup(latex, displayMode = false) {
  try {
    return katex.renderToString(latex, { displayMode, output: "mathml", trust: false });
  } catch (error) {
    if (!(error instanceof katex.ParseError)) throw error;
  }
}

const mathExpression = /(<semantics><mrow>)(.*)(<\/mrow><annotation)/s;
const inkNames = new Set(["ink", "neutral", "none", "black", "currentcolor", "transparent", "#000", "#000000", "#14161a"]);

/** @param {string} colour */
function usesTopicColour(colour) {
  const value = colour.trim().toLowerCase();
  return /^(?:[a-z]+|#[0-9a-f]{3,8})$/.test(value) && !inkNames.has(value);
}

/** @param {string} formula @param {Map<string, boolean>} symbols */
function highlightMath(formula, symbols) {
  if (!symbols.size) return formula;
  // Match complete rendered terms before parts of a term, including terms left in ink.
  const escaped = [...symbols.keys()].sort((a, b) => b.length - a.length)
    .map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const terms = new RegExp(escaped.join("|"), "g");
  return formula.replace(mathExpression, (_, start, expression, end) => {
    const math = /** @type {string} */ (expression);
    return start + math.replace(terms, (term) =>
      symbols.get(term) ? `<mrow class="equation-highlight">${term}</mrow>` : term) + end;
  });
}

/** @param {string} colour @param {string} [fallback] */
export function legendColour(colour, fallback = "currentColor") {
  return /^(?:[a-z]+|#[0-9a-f]{3,8})$/i.test(colour) ? colour : fallback;
}

/** @param {EquationSlide} slide */
export function renderEquation(slide) {
  const legend = slide.legend.map(({ symbol, meaning, accentColour }) => ({
    symbol, meaning, math: mathMarkup(symbol), highlighted: usesTopicColour(accentColour),
  }));
  /** @type {Map<string, boolean>} */
  const terms = new Map();
  for (const { math, highlighted } of legend) {
    const term = math?.match(mathExpression)?.[2];
    if (term) terms.set(term, highlighted);
  }
  const formula = mathMarkup(slide.latex, true);
  return html`
    <h2>${slide.heading}</h2>
    <div class="slide-equation" data-slide-scroll role="region" aria-label="Equation" tabindex="0">
      ${formula ? raw(highlightMath(formula, terms)) : html`<code>${slide.latex}</code>`}
    </div>
    <p class="equation-intuition text-slide-copy">${slide.intuition}</p>
    <dl class="equation-legend">
      ${legend.map(({ symbol, meaning, math, highlighted }) => html`
        <div>
          <dt class="text-slide-copy ${highlighted ? "equation-highlight" : ""}">${math ? raw(math) : html`<code>${symbol}</code>`}</dt>
          <dd class="text-slide-copy">${meaning}</dd>
        </div>
      `)}
    </dl>
  `;
}

export const directions = {
  up: "Higher is better",
  down: "Lower is better",
  neutral: "No preferred direction",
};

/** @param {ResultsTableSlide} slide */
export function resultBars({ columns, rows, display }) {
  if (display === "table" || columns.length !== 1 || rows.length < 2) return;
  const values = [];
  for (const row of rows) {
    const value = String(row.values[0]);
    if (row.delta !== undefined || row.values.length !== 1 || !/^\d+(?:\.\d+)?$/.test(value)) return;
    values.push(Number(value));
  }
  const max = Math.max(...values);
  if (!Number.isFinite(max) || max === 0) return;
  const { label } = columns[0];
  const scale = label.includes("%") ? 100 : Number(label.match(/\bout of (\d+)$/i)?.[1]);
  const end = Number.isFinite(scale) && max <= scale ? scale : max;
  return { end, widths: values.map((n) => n / end * 100) };
}

/** @param {ResultsTableSlide} slide */
export function renderResultsTable(slide) {
  const bars = resultBars(slide);
  if (bars) {
    const { label, direction } = slide.columns[0];
    return html`
      <h2>${slide.heading}</h2>
      <figure class="result-chart">
        <figcaption>${label}${direction === "neutral" ? "" : ` · ${directions[direction]}`}</figcaption>
        <dl>${slide.rows.map(({ method, values, proposed }, i) => html`
          <div>
            <dt>${method}${proposed ? " (proposed)" : ""}</dt>
            <dd>${values[0]}</dd>
            <svg width="100%" height="12" aria-hidden="true">
              <rect width="${bars.widths[i]}%" height="100%" fill="currentColor"/>
            </svg>
          </div>`)}</dl>
        <div class="result-axis" aria-hidden="true"><span>0</span><span>${bars.end}</span></div>
      </figure>
      <p class="results-source">${slide.footnote}</p>
    `;
  }
  return html`
    <h2>${slide.heading}</h2>
    <div class="slide-results-region" data-slide-scroll role="region" aria-label="Results table" tabindex="0">
      <table class="slide-results${slide.columns.length > 3 ? " slide-results-wide" : ""}" aria-label="${slide.heading}">
        <thead>
          <tr>
            <th scope="col">${slide.rowLabel ?? "Method"}</th>
            ${slide.columns.map(({ label, direction }) => html`
              <th scope="col" aria-label="${label} ${directions[direction]}" title="${directions[direction]}">
                ${label}${direction === "neutral" ? "" : html`&nbsp;<span aria-hidden="true">${direction === "up" ? "↑" : "↓"}</span>`}
              </th>
            `)}
          </tr>
        </thead>
        <tbody>
          ${slide.rows.map(({ method, values, proposed, delta }) => html`
            <tr ${proposed ? "data-proposed" : ""}>
              <th scope="row" class="text-slide-copy"
                aria-label="${method}${proposed ? " Proposed" : ""}${delta === undefined ? "" : ` Delta ${delta}`}">
                ${method}${delta === undefined ? "" : html` <span class="results-delta" title="Delta">${delta}</span>`}
              </th>
              ${slide.columns.map((_, index) => html`<td>${values[index] ?? "—"}</td>`)}
            </tr>
          `)}
        </tbody>
      </table>
    </div>
    <p class="results-source">${slide.footnote}</p>
  `;
}

/** @param {FigureSlide} slide */
function figureCredit({ source, figureReference }) {
  if (source.type === "paper") {
    return html`<span class="figure-credit-tag">From the paper</span>
      <span><span>${source.attribution}</span> · <span>${source.licence}</span></span>`;
  }
  if (source.attribution) return html`<span>${source.attribution} Not a figure from the paper.</span>`;
  const section = figureReference.match(/\bSection\s+\d+(?:\.\d+)*/i)?.[0];
  return html`<span class="figure-credit-tag">Illustration</span>
    <span>Drawn by searxiv${section ? ` from ${section}` : ""}. Not a figure from the paper.</span>`;
}

/** @param {FigureSlide} slide */
export function renderFigure(slide) {
  const alternative = slide.alt ?? `${slide.figureReference}. ${slide.caption}`;
  return html`
    ${slide.heading ? html`<h2>${slide.heading}</h2>` : ""}
    <div class="slide-figure" data-figure-zoom ${slide.source.type === "illustration" && slide.source.attribution ? "data-original" : ""}>
      <figure>
        <div class="slide-figure-well">
          <img src="${slide.image}" alt="${alternative}" width="600"
            height="${Math.max(1, Math.round(600 / slide.aspectRatio))}">
          <button type="button" data-zoom-figure aria-label="Zoom figure" aria-haspopup="dialog" hidden>${sheetIcon("zoom")}</button>
        </div>
        <figcaption>
          <div class="figure-credit"><strong>${slide.figureReference}</strong> ${figureCredit(slide)}</div>
          ${slide.caption ? html`<p class="figure-explanation text-slide-copy">${slide.caption}</p>` : ""}
        </figcaption>
      </figure>
      <dialog class="figure-lightbox" aria-label="${slide.figureReference} enlarged">
        <header class="figure-lightbox-header">
          <div>
            <h2>${slide.heading ?? slide.figureReference}</h2>
            <p><span class="figure-pan-hint">Scroll across to see the whole figure. </span>Press Esc to close.</p>
          </div>
          <form method="dialog">
            <button type="submit" aria-label="Close figure" autofocus>${sheetIcon("close")}</button>
          </form>
        </header>
        <div class="figure-lightbox-content">
          <div class="figure-zoom-image" role="region" aria-label="Enlarged image" tabindex="0">
            <img src="${slide.image}" alt="${alternative}">
          </div>
          <div class="figure-credit">${figureCredit(slide)}</div>
          ${slide.caption ? html`<p class="figure-explanation">${slide.caption}</p>` : ""}
        </div>
      </dialog>
    </div>
  `;
}
