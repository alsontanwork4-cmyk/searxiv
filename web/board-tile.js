import { html } from "hono/html";
import { topicPalette } from "./cover.js";

/** @param {number} number */
export const boardNumber = (number) => String(number).padStart(2, "0");

/** @param {number} number @param {boolean} read */
export const boardLabel = (number, read) => `Board ${boardNumber(number)}, ${read ? "read" : "unread"}`;

/**
 * @param {number} number
 * @param {string | null} topic
 * @param {{ read?: boolean, label?: boolean, size?: "post" | "strip" | "panel" | "list" | "flow" }} [options]
 */
export function renderBoardTile(number, topic, { read = false, label = false, size = "strip" } = {}) {
  const accessibility = label ? html`role="img" aria-label="${boardLabel(number, read)}"` : html`aria-hidden="true"`;
  return html`<span class="board-tile" data-board-size="${size}" data-palette="${topicPalette(topic ?? "AI")}"
    data-read="${String(read)}" ${accessibility}>${boardNumber(number)}</span>`;
}
