import { html } from "hono/html";
import { googleSignInControl } from "./google-sign-in.js";
import { readerSheet } from "./reader-sheets.js";

/** @param {import("hono").Context} c */
export function downloadSignIn(c) {
  return readerSheet("download-sign-in", "Sign in to download", html`
    <p class="sheet-note">Sign in with Google to download slides.</p>
    ${googleSignInControl(c, "button-primary")}
  `);
}
