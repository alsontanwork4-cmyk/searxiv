import { html } from "hono/html";
import { googleSignInControl } from "./google-sign-in.js";
import { readerSheet, sheetIcon } from "./reader-sheets.js";

export const signInSheetAssets = html`<link rel="stylesheet" href="/sign-in-sheet.css">`;

/** @param {import("hono").Context} c @param {boolean} save */
function signInSheet(c, save) {
  const id = save ? "save-paper" : "download-sign-in";
  return readerSheet(id, save ? "Sign in to save" : "Sign in to download", html`
    <div class="sign-in-sheet">
      ${save ? html`<p class="sheet-note" data-save-paper-name></p>` : ""}
      <p id="${id}-message" class="sign-in-explanation">Saving and downloading need an account, so your
        library follows you across devices. Reading, liking and commenting stay open to guests.</p>
      <div class="sign-in-actions">
        ${googleSignInControl(c, "button-primary", save, sheetIcon("account"))}
        <form method="dialog"><button type="submit">Not now</button></form>
      </div>
    </div>
  `, `${id}-message`);
}

/** @param {import("hono").Context} c */
export const saveSignIn = (c) => signInSheet(c, true);

/** @param {import("hono").Context} c */
export const downloadSignIn = (c) => signInSheet(c, false);
