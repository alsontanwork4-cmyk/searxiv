import { html } from "hono/html";
import { collectionPickerSheet } from "./collection-controls.js";
import { googleSignInControl } from "./google-sign-in.js";
import { readerSheet } from "./reader-sheets.js";

const shortcuts = [
  ["Next or previous slide", "L", "H", "→", "←"],
  ["Next or previous paper", "J", "K", "↓", "↑"],
  ["Zoom the figure", "Space", "Z"],
  ["Save to Reading List", "S"],
  ["Open the PDF", "O"],
  ["Sound in Flow", "M"],
  ["Like or unlike paper", "F"],
  ["Show this list", "?"],
  ["Close", "Esc"],
];

/** @param {import("hono").Context} c @param {boolean} publicContent */
export const shortcutDialogs = (c, publicContent) => html`
  ${readerSheet("keyboard-shortcuts", "Keyboard shortcuts", html`
    <dl class="shortcut-list">
      ${shortcuts.map(([action, ...keys]) => html`
        <div>
          <dt>${action}</dt>
          <dd>${keys.map((key) => html`<kbd>${key}</kbd>`)}</dd>
        </div>
      `)}
    </dl>
  `)}
  ${publicContent ? "" : c.get("guest")?.account ? collectionPickerSheet : readerSheet("save-paper", "Save paper", html`
    <p class="sheet-note" data-save-paper-name></p>
    <p class="sheet-note" id="save-paper-message">Sign in with Google to save this paper.</p>
    <div class="sheet-note">
      ${googleSignInControl(c, "button-primary", true)}
    </div>
  `, "save-paper-message")}
`;
