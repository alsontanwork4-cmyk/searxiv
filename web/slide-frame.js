import { html } from "hono/html";

/**
 * @param {string} arxivId
 * @param {number} number
 * @param {number} total
 * @param {ReturnType<typeof html>} body
 * @param {string | ReturnType<typeof html>} foot
 */
export function renderSlideFrame(arxivId, number, total, body, foot) {
  return html`
    <div class="slide-segments" aria-hidden="true">
      ${Array.from({ length: total }, (_, index) => html`<span class="${index < number ? "slide-segment-read" : ""}"></span>`)}
    </div>
    <div class="slide-header">
      <span>searxiv</span>
      <span>${number}/${total}</span>
    </div>
    ${body}
    <div class="slide-foot">
      <span>arXiv ${arxivId}</span>
      ${typeof foot === "string" ? html`<span>${foot}</span>` : foot}
    </div>
  `;
}
