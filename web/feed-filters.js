import { html, raw } from "hono/html";
import { readerSheet, sheetIcon } from "./reader-sheets.js";

const orderLabels = {
  default: "Default for this tab",
  newest: "Newest first",
  trending: "Most trending",
  shortest: "Shortest first",
  longest: "Longest first",
};

export const windowOptions = { today: "Today", "7d": "7 days", "30d": "30 days", all: "All time" };

/** @param {import("./feed.js").FeedSelection} selection */
export function renderFilterButton({ sort, window, codeOnly, hideRead }) {
  const active = sort !== "default" || window !== "all" || codeOnly || hideRead;
  return html`
    <button class="sheet-icon-button feed-filter-button" type="button" data-show-sheet="feed-filter"
      aria-haspopup="dialog" aria-label="Sort and filter" ${active ? raw('aria-description="Filters active"') : ""}>
      ${sheetIcon("filter")}
      ${active ? html`<span class="feed-filter-dot" aria-hidden="true"></span>` : ""}
    </button>
  `;
}

/** @param {string} name @param {string} label @param {boolean} checked */
function filterSwitch(name, label, checked) {
  return html`
    <label class="filter-switch">
      <input type="checkbox" name="${name}" value="true" ${checked ? "checked" : ""}>
      <span>${label}<span class="filter-switch-track" aria-hidden="true"></span></span>
    </label>
  `;
}

/** @param {import("./feed.js").FeedSelection} selection */
export function renderFeedFilter(selection) {
  const form = html`
    <form class="feed-filter-form" action="/" method="get" autocomplete="off">
      <input type="hidden" name="tab" value="${selection.tab}">
      <fieldset class="filter-order">
        <legend>Order</legend>
        ${Object.entries(orderLabels).map(([value, label]) => html`
          <label class="filter-option">
            <input type="radio" name="sort" value="${value}" ${selection.sort === value ? "checked" : ""}>
            <span class="sheet-row">${label}${sheetIcon("check")}</span>
          </label>
        `)}
      </fieldset>
      <fieldset class="filter-section">
        <legend>Published</legend>
        <div class="filter-window">
          ${Object.entries(windowOptions).map(([value, label]) => html`
            <label class="filter-option">
              <input type="radio" name="window" value="${value}" ${selection.window === value ? "checked" : ""}>
              <span>${label}</span>
            </label>
          `)}
        </div>
      </fieldset>
      <fieldset class="filter-section">
        <legend>Show</legend>
        ${filterSwitch("codeOnly", "Only papers with code", selection.codeOnly)}
        ${filterSwitch("hideRead", "Hide papers I've read", selection.hideRead)}
        ${selection.hideReadByDefault ? html`<input type="hidden" name="hideRead" value="false">` : ""}
      </fieldset>
      <div class="filter-section">
        <button class="button-primary" type="submit">Done</button>
      </div>
    </form>
  `;
  return html`
    ${readerSheet("feed-filter", "Sort and filter", form)}
    <noscript>${form}</noscript>
  `;
}
