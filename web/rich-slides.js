import { html, raw } from "hono/html";
import katex from "katex";

/**
 * @typedef {{type: "equation", number: number, heading: string, latex: string, intuition: string,
 * legend: {symbol: string, meaning: string, accentColour: string}[]}} EquationSlide
 * @typedef {string | number} DisplayValue
 * @typedef {{type: "results_table", number: number, heading: string, footnote: string,
 * columns: {label: string, direction: "up" | "down" | "neutral"}[],
 * rows: {method: string, values: DisplayValue[], proposed: boolean, delta?: DisplayValue}[]}} ResultsTableSlide
 * @typedef {{type: "paper", licence: string, attribution: string} | {type: "illustration"}} FigureSource
 * @typedef {{type: "figure", number: number, heading: string, figureReference: string, image: string,
 * caption: string, aspectRatio: number, source: FigureSource}} FigureSlide
 */

/** @param {string} latex @param {boolean} [displayMode] */
export function mathMarkup(latex, displayMode = false) {
  try {
    return katex.renderToString(latex, { displayMode, output: "mathml", trust: false });
  } catch (error) {
    if (!(error instanceof katex.ParseError)) throw error;
  }
}

/** @param {string} latex @param {boolean} [displayMode] */
function renderMath(latex, displayMode) {
  const markup = mathMarkup(latex, displayMode);
  return markup ? raw(markup) : html`<code>${latex}</code>`;
}

/** @param {string} colour @param {string} [fallback] */
export function legendColour(colour, fallback = "currentColor") {
  return /^(?:[a-z]+|#[0-9a-f]{3,8})$/i.test(colour) ? colour : fallback;
}

/** @param {EquationSlide} slide */
export function renderEquation(slide) {
  return html`
    <h2>${slide.heading}</h2>
    <div data-slide-scroll role="region" aria-label="Equation" tabindex="0">
      ${renderMath(slide.latex, true)}
    </div>
    <p>${slide.intuition}</p>
    <dl>
      ${slide.legend.map(({ symbol, meaning, accentColour }) => html`
        <dt>
          <svg width="0.65em" height="0.65em" viewBox="0 0 10 10" aria-hidden="true">
            <circle cx="5" cy="5" r="4" fill="${legendColour(accentColour)}"></circle>
          </svg>
          ${renderMath(symbol)}
        </dt>
        <dd>${meaning}</dd>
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
export function renderResultsTable(slide) {
  const hasDeltas = slide.rows.some(({ delta }) => delta !== undefined);
  return html`
    <h2>${slide.heading}</h2>
    <div data-slide-scroll role="region" aria-label="Results table" tabindex="0">
      <table class="slide-results" aria-label="${slide.heading}">
        <thead>
          <tr>
            <th scope="col">Method</th>
            ${slide.columns.map(({ label, direction }) => html`
              <th scope="col">${label}<br><small>${directions[direction]}</small></th>
            `)}
            ${hasDeltas ? html`<th scope="col">Delta</th>` : ""}
          </tr>
        </thead>
        <tbody>
          ${slide.rows.map(({ method, values, proposed, delta }) => html`
            <tr>
              <th scope="row">${method}${proposed ? html` <strong>Proposed</strong>` : ""}</th>
              ${slide.columns.map((_, index) => html`<td>${values[index] ?? "—"}</td>`)}
              ${hasDeltas ? html`<td>${delta ?? "—"}</td>` : ""}
            </tr>
          `)}
        </tbody>
      </table>
    </div>
    <p>${slide.footnote}</p>
  `;
}

/** @param {FigureSlide} slide */
export function renderFigure(slide) {
  const { source } = slide;
  return html`
    <h2>${slide.heading}</h2>
    <figure class="slide-figure" data-figure-zoom>
      <img src="${slide.image}" alt="${slide.figureReference}" width="600"
        height="${Math.max(1, Math.round(600 / slide.aspectRatio))}">
      <button type="button" data-zoom-figure aria-haspopup="dialog" hidden>Zoom figure</button>
      <dialog aria-label="${slide.figureReference} enlarged">
        <form method="dialog">
          <button type="submit" autofocus>Close figure</button>
        </form>
        <div class="figure-zoom-image" role="region" aria-label="Enlarged image" tabindex="0">
          <img src="${slide.image}" alt="${slide.figureReference}">
        </div>
      </dialog>
      <figcaption>
        <p><strong>${slide.figureReference}</strong> <span>${slide.caption}</span></p>
        ${source.type === "paper" ? html`
          <p>From the paper</p>
          <dl>
            <dt>Licence</dt><dd>${source.licence}</dd>
            <dt>Attribution</dt><dd>${source.attribution}</dd>
          </dl>
        ` : html`<p>Illustration, not from the paper</p>`}
      </figcaption>
    </figure>
  `;
}
