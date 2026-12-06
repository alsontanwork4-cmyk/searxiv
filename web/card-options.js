import { html } from "hono/html";
import { collectionPickerButton } from "./collection-controls.js";
import { renderFlagAction } from "./flags.js";
import { readerSheet, sheetIcon, sheetRow } from "./reader-sheets.js";

/** @param {import("./catalogue.js").PublishedCard} paper
 * @param {import("./deck.js").Slide | undefined} outro
 * @param {ReturnType<typeof html>} actions
 * @param {{ paperHref?: string, flowHref?: string }} [links]
 */
export function renderCardOptions(paper, outro, actions, { paperHref, flowHref } = {}) {
  const id = `more-${paper.arxivId}`;
  const rows = html`
    ${outro?.type === "outro" ? html`
      <a class="sheet-row" href="${outro.links.pdf}" data-open-pdf>${sheetRow("pdf", "Read the PDF")}</a>
      ${outro.links.code ? html`
        <a class="sheet-row" href="${outro.links.code}">${sheetRow("code", "Open the code")}</a>
      ` : ""}
      <div data-bibtex-citation>
        <button type="button" class="sheet-row" hidden>${sheetRow("quote", "Copy BibTeX")}</button>
        <span role="status"></span>
        <pre hidden><code>${outro.bibtex}</code></pre>
      </div>
      <hr class="sheet-rule">
    ` : ""}
    ${paperHref ? html`<a class="sheet-row" href="${paperHref}">${sheetRow("pdf", "Open paper")}</a>` : ""}
    ${flowHref ? html`<a class="sheet-row" data-open-flow href="${flowHref}">${sheetRow("link", "Open in Flow")}</a>` : ""}
    ${outro?.type === "outro" ? html`
      <a class="sheet-row" href="${outro.links.arxiv}">${sheetRow("link", "arXiv page")}</a>
    ` : ""}
    <a class="sheet-row" href="https://arxiv.org/abs/${paper.arxivId}">${sheetRow("link", `arXiv:${paper.arxivId}`)}</a>
    <hr class="sheet-rule">
    ${collectionPickerButton(true)}
  `;
  return html`
    <div class="feed-more">
      <button type="button" class="sheet-icon-button" data-show-sheet="${id}" aria-haspopup="dialog"
        aria-label="More options">${sheetIcon("more")}</button>
      ${readerSheet(id, paper.title, html`${rows}${renderFlagAction(paper.arxivId)}${actions}`)}
      <noscript>
        <details class="feed-disclosure">
          <summary class="feed-icon-button" aria-label="More options">${sheetIcon("more")}</summary>
          <div class="feed-disclosure-panel">${rows}${actions}</div>
        </details>
      </noscript>
    </div>
  `;
}
