import { html } from "hono/html";
import { paperPath } from "./catalogue.js";
import { readCollection, readCollections } from "./collections.js";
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

  const collections = await readCollections(c.env.DB, guestId);
  return html`
    <p><button type="button" data-show-sheet="new-collection" aria-haspopup="dialog">New collection</button></p>
    ${collections.length ? html`
      <nav aria-label="Named collections">
        <ul class="library-list" role="list">
          ${collections.map(({ id, name }) => html`
            <li>${libraryLink(`/library?tab=collections&collection=${encodeURIComponent(id)}`, name,
              { leading: collectionIcon })}</li>
          `)}
        </ul>
      </nav>
    ` : html`<p>You haven't created any collections yet.</p>`}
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
