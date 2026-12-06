import { html } from "hono/html";
import { paperPath } from "./catalogue.js";
import { readCollection, readCollectionTiles } from "./collections.js";
import { coverFigure, coverFigureCredit, thumbnailSource } from "./cover.js";
import { libraryLink } from "./library-row.js";
import { readerSheet, sheetIcon, sheetRow } from "./reader-sheets.js";

const pickerId = "save-to-collection";
const collectionIcon = html`<span class="sheet-row-icon">${sheetIcon("bookmark")}</span>`;

/** @param {boolean} [row] */
export function collectionPickerButton(row = false) {
  return html`
    <button type="button" class="${row ? "sheet-row" : ""}" data-collection-picker="${pickerId}"
      aria-haspopup="dialog" hidden>${row ? sheetRow("bookmark", "Save to collection") : "Save to collection"}</button>
  `;
}

export const collectionPickerSheet = readerSheet(pickerId, "Save to collection", html`
  <p class="sheet-note" data-collection-paper-title></p>
  <div data-collection-choices></div>
  <hr class="sheet-rule">
  <a class="sheet-row" href="/library?tab=collections">${sheetRow("link", "Manage collections")}</a>
  <template data-collection-choice>
    <label class="collection-choice">
      <input type="checkbox">
      <span class="sheet-row">
        <span class="sheet-row-icon">${sheetIcon("bookmark")}</span>
        <span data-collection-name></span>
        <span class="collection-tick">${sheetIcon("check")}</span>
      </span>
    </label>
  </template>
`);

/** @param {import("hono").Context<import("./identity.js").GuestEnv>} c */
export async function collectionLibrary(c) {
  const id = c.req.query("collection");
  const guestId = c.get("guest").id;
  if (id !== undefined) {
    const collection = await readCollection(c.env.DB, guestId, id);
    if (!collection) return null;
    return html`
      <p><a href="/library?tab=collections">All collections</a></p>
      <h2>${collection.name}</h2>
      ${collection.items.length ? html`
        <ul class="library-list" role="list">${collection.items.map(({ arxivId, title }) => html`
          <li class="library-row-with-action">
            ${libraryLink(paperPath(arxivId), title, { leading: collectionIcon })}
            <form data-remove-collection-paper data-collection-id="${id}" data-paper-id="${arxivId}">
              <button type="submit" aria-label="Remove ${title}" disabled>Remove</button>
              <p class="sheet-note" role="alert"></p>
            </form>
          </li>
        `)}</ul>
      ` : html`<p>No papers in this collection yet.</p>`}
    `;
  }

  const collections = await readCollectionTiles(c.env.DB, guestId);
  return html`
    <div class="collection-gallery">
      ${collections.map(({ id, name, count, decks }, index) => {
        const href = id === null ? "/library?tab=reading-list" : `/library?tab=collections&collection=${encodeURIComponent(id)}`;
        return html`<a class="collection-tile" href="${href}" aria-labelledby="collection-title-${index}"
          aria-describedby="collection-count-${index}">
          <span class="collection-mosaic">
            ${Array.from({ length: 4 }, (_, slot) => {
              const deck = decks[slot];
              const figure = deck && coverFigure(deck);
              return html`<span class="collection-square">${figure ? html`
                <img src="${thumbnailSource(figure.image)}" loading="lazy" title="${coverFigureCredit(figure.source)}"
                  alt="${figure.alt ?? (figure.source.type === "paper" ? "Figure from the paper" : "Illustration of the paper's method")}">
              ` : ""}</span>`;
            })}
          </span>
          <span id="collection-title-${index}" class="collection-name">${name}</span>
          <small id="collection-count-${index}">${count} ${count === 1 ? "paper" : "papers"}</small>
        </a>`;
      })}
      <button class="collection-new" type="button" data-show-sheet="new-collection" aria-haspopup="dialog">
        ${sheetIcon("add")} New collection
      </button>
    </div>
    <p class="collection-help">Saving puts a paper in your Reading List.
      Choose Save to collection under More options to add it to another collection.</p>
    ${readerSheet("new-collection", "New collection", html`
      <form data-create-collection>
        <p><label for="collection-name">Collection name</label></p>
        <p><input id="collection-name" name="name" required maxlength="80"></p>
        <button type="submit" class="button-primary" disabled>Create collection</button>
        <p class="sheet-note" role="alert"></p>
      </form>
    `)}
  `;
}
