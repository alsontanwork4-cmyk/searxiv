import { html } from "hono/html";
import { shellIcon } from "./reader-shell.js";

export const privateScreenAssets = html`<link rel="stylesheet" href="/private-screens.css">`;

/** @param {string} group @param {string} label @param {string} href @param {ReturnType<typeof html>} icon */
export function privateNavigation(group, label, href, icon) {
  return html`<nav class="private-navigation" aria-label="${group}">
    <span>${group}</span>
    <a href="${href}" aria-current="page">${shellIcon(icon)} ${label}</a>
  </nav>`;
}
