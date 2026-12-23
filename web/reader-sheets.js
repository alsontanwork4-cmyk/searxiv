import { html } from "hono/html";

export const sheetAssets = html`
  <link rel="stylesheet" href="/reader-sheets.css">
  <script type="module" src="/reader-sheets.js"></script>
`;

const shapes = {
  add: html`<path d="M12 4v16M4 12h16"/>`,
  account: html`<circle cx="12" cy="8.4" r="3.6"/><path d="M5 20a7 7 0 0 1 14 0"/>`,
  previous: html`<path d="m14.5 5.5-6.5 6.5 6.5 6.5"/>`,
  next: html`<path d="m9.5 5.5 6.5 6.5-6.5 6.5"/>`,
  close: html`<path d="m6 6 12 12M18 6 6 18"/>`,
  zoom: html`<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4m-9.5-12v5m-2.5-2.5h5"/>`,
  more: html`<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>`,
  pdf: html`<path d="M6 3h8l4 4v14H6zM14 3v5h4M9 12h6m-6 4h6"/>`,
  code: html`<path d="m8 8-4 4 4 4m8-8 4 4-4 4"/>`,
  quote: html`<path d="M5 7h4v5H5zm4 5c0 3-1 4-3 5m9-10h4v5h-4zm4 5c0 3-1 4-3 5"/>`,
  hide: html`<path d="m3 3 18 18M10 6a11 11 0 0 1 11 6 13 13 0 0 1-3 3m-3 3A11 11 0 0 1 3 12a15 15 0 0 1 4-4"/>`,
  flag: html`<path d="M5 21V4m0 1c5-4 9 4 15 0v9c-6 4-10-4-15 0"/>`,
  mute: html`<path d="M4 9h4l4-4v14l-4-4H4zm12 1 5 5m0-5-5 5"/>`,
  link: html`<path d="M10 8l3-3a4 4 0 0 1 6 6l-3 3m-2 2-3 3a4 4 0 0 1-6-6l3-3m1 5 6-6"/>`,
  share: html`<path d="M5 12v8h14v-8M12 4v11M8 8l4-4 4 4"/>`,
  picture: html`<rect x="3.5" y="5" width="17" height="14" rx="2"/><circle cx="9" cy="9.5" r="1.5"/><path d="m4 16 4-4 4 4 3-3 5 5"/>`,
  download: html`<path d="M5 16v4h14v-4M12 4v11m-4-4 4 4 4-4"/>`,
  bookmark: html`<path d="M6 4h12v16l-6-4-6 4z"/>`,
  filter: html`<path d="M4 8h10m4 0h2M4 16h2m4 0h10"/><circle cx="16" cy="8" r="2"/><circle cx="8" cy="16" r="2"/>`,
  check: html`<path d="m5 12 4 4L19 6"/>`,
  heart: html`<path d="M20 8a4.5 4.5 0 0 0-8-2A4.5 4.5 0 0 0 4 8c0 4 4 7.5 8 11 4-3.5 8-7 8-11z"/>`,
  offline: html`<path d="m3 3 18 18M9 6a13 13 0 0 1 12 3M3 9l2-1m0 5a10 10 0 0 1 4-2m5 0 4 2M8 16a6 6 0 0 1 6-1m-2 5h.01"/>`,
};

/** @param {keyof typeof shapes} name */
export function sheetIcon(name) {
  return html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"
    stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shapes[name]}</svg>`;
}

/** @param {keyof typeof shapes} icon @param {string} label @param {string} [detail] @param {string} [detailId] */
export function sheetRow(icon, label, detail, detailId) {
  return html`<span class="sheet-row-icon">${sheetIcon(icon)}</span>
    <span>${label}${detail ? html`<small${detailId ? html` id="${detailId}"` : ""}>${detail}</small>` : ""}</span>`;
}

/**
 * @param {string} id @param {string | ReturnType<typeof html>} title
 * @param {ReturnType<typeof html>} content @param {string} [descriptionId]
 */
export function readerSheet(id, title, content, descriptionId) {
  return html`
    <dialog class="reader-sheet" id="${id}" aria-labelledby="${id}-title"${descriptionId
      ? html` aria-describedby="${descriptionId}"` : ""}>
      <header class="sheet-head">
        <h2 id="${id}-title">${title}</h2>
        <form method="dialog">
          <button class="sheet-icon-button" aria-label="Close" autofocus>${sheetIcon("close")}</button>
        </form>
      </header>
      <div class="sheet-body">${content}</div>
    </dialog>
  `;
}
