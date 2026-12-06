import { html } from "hono/html";
import { googleSignInControl } from "./google-sign-in.js";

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
  <dialog id="save-paper" aria-labelledby="save-paper-title" aria-describedby="save-paper-message">
    <h2 id="save-paper-title">Save paper</h2>
    <p data-save-paper-name></p>
    ${c.get("guest")?.account
      ? html`<p id="save-paper-message">Saving papers is coming soon.</p>`
      : html`<p id="save-paper-message">Sign in with Google to save this paper.</p>
             ${publicContent ? "" : googleSignInControl(c, "button-primary")}`}
    <form method="dialog"><button autofocus>Close</button></form>
  </dialog>
`;
