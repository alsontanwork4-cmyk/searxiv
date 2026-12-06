import { html } from "hono/html";
import { collectionPickerSheet } from "./collection-controls.js";
import { googleSignInControl } from "./google-sign-in.js";
import { readerSheet } from "./reader-sheets.js";

/** @param {import("hono").Context} c @param {boolean} publicContent */
export const shortcutDialogs = (c, publicContent) => html`
  <dialog id="keyboard-shortcuts" aria-labelledby="keyboard-shortcuts-title">
    <h2 id="keyboard-shortcuts-title">Keyboard shortcuts</h2>
    <dl>
      <dt>Next paper</dt><dd><kbd>Down Arrow</kbd> or <kbd>J</kbd></dd>
      <dt>Previous paper</dt><dd><kbd>Up Arrow</kbd> or <kbd>K</kbd></dd>
      <dt>Next slide</dt><dd><kbd>Right Arrow</kbd> or <kbd>L</kbd></dd>
      <dt>Previous slide</dt><dd><kbd>Left Arrow</kbd> or <kbd>H</kbd></dd>
      <dt>Like or unlike paper</dt><dd><kbd>F</kbd></dd>
      <dt>Save paper</dt><dd><kbd>S</kbd></dd>
      <dt>Zoom the current figure</dt><dd><kbd>Z</kbd> or <kbd>Space</kbd> on the slide</dd>
      <dt>Open PDF</dt><dd><kbd>O</kbd></dd>
      <dt>Open keyboard shortcuts</dt><dd><kbd>?</kbd></dd>
    </dl>
    <form method="dialog"><button autofocus>Close</button></form>
  </dialog>
  ${publicContent ? "" : c.get("guest")?.account ? collectionPickerSheet : readerSheet("save-paper", "Save paper", html`
    <p class="sheet-note" data-save-paper-name></p>
    <p class="sheet-note" id="save-paper-message">Sign in with Google to save this paper.</p>
    <div class="sheet-note">
      ${googleSignInControl(c, "button-primary", true)}
    </div>
  `, "save-paper-message")}
`;
