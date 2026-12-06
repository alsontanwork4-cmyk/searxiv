import { html } from "hono/html";

/**
 * @param {string} href
 * @param {string} title
 * @param {{ leading?: ReturnType<typeof html>, detail?: ReturnType<typeof html> }} [options]
 */
export function libraryLink(href, title, { leading, detail } = {}) {
  return html`<a class="library-row" href="${href}" aria-label="${title}">
    ${leading}
    <span class="library-row-summary">
      <span class="library-row-title">${title}</span>
      ${detail}
    </span>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"
      stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9.5 5.5 6.5 6.5-6.5 6.5"/></svg>
  </a>`;
}
