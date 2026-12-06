import { html } from "hono/html";
import { renderFlagAction } from "./flags.js";
import { readerSheet, sheetIcon, sheetRow } from "./reader-sheets.js";

/** @param {import("./catalogue.js").PublishedCard} paper
 * @param {import("./deck.js").Slide | undefined} outro
 * @param {ReturnType<typeof html>} actions
 */
export function renderCardOptions(paper, outro, actions) {
  const id = `more-${paper.arxivId}`;
  return html`
    <button type="button" class="sheet-icon-button" data-show-sheet="${id}" aria-haspopup="dialog"
      aria-label="More options">${sheetIcon("more")}</button>
    ${readerSheet(id, paper.title, html`
      ${outro?.type === "outro" ? html`
        <a class="sheet-row" href="${outro.links.pdf}">${sheetRow("pdf", "Read the PDF")}</a>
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
      ${renderFlagAction(paper.arxivId)}
      ${actions}
    `)}
    <noscript>${actions}</noscript>
  `;
}
