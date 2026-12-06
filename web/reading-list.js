import { html } from "hono/html";
import { sheetIcon } from "./reader-sheets.js";

/** @typedef {import("./identity.js").GuestEnv["Bindings"]["DB"]} Database */

/** @param {string} arxivId @param {{buttonClass?: string, icon?: ReturnType<typeof html>}} [options] */
export function saveControl(arxivId, { buttonClass = "sheet-icon-button", icon = sheetIcon("bookmark") } = {}) {
  return html`
    <span data-paper-save="${arxivId}">
      <button type="button" class="${buttonClass}" aria-label="Save paper" disabled>${icon}</button>
      <span role="alert"></span>
    </span>
  `;
}

/**
 * Only the sign-in that claimed this guest can add the paper to the account.
 * @param {Database} db @param {string} arxivId @param {string} subject @param {string} rotatedGuestToken
 */
export function saveAfterSignIn(db, arxivId, subject, rotatedGuestToken) {
  return db.prepare(`
    INSERT INTO reading_list_saves (guest_id, arxiv_id)
    SELECT account.guest_id, deck.arxiv_id FROM google_accounts AS account
    CROSS JOIN published_decks AS deck
    WHERE account.google_subject = ? AND deck.arxiv_id = ?
      AND EXISTS (SELECT 1 FROM guests WHERE cookie_token = ?)
    ON CONFLICT (guest_id, arxiv_id) DO NOTHING
  `).bind(subject, arxivId, rotatedGuestToken);
}

/** @param {Database} db @param {string} guestId @param {string} arxivId @param {boolean} saved */
export async function changeSave(db, guestId, arxivId, saved) {
  const mutation = saved ? db.prepare(`
    INSERT INTO reading_list_saves (guest_id, arxiv_id)
    SELECT account.guest_id, deck.arxiv_id FROM google_accounts AS account
    CROSS JOIN published_decks AS deck
    WHERE account.guest_id = ? AND deck.arxiv_id = ?
    ON CONFLICT (guest_id, arxiv_id) DO NOTHING
  `) : db.prepare(`
    DELETE FROM reading_list_saves
    WHERE guest_id = ? AND arxiv_id = ? AND arxiv_id IN (SELECT arxiv_id FROM published_decks)
  `);
  const [, published] = await db.batch([
    mutation.bind(guestId, arxivId),
    db.prepare("SELECT arxiv_id FROM published_decks WHERE arxiv_id = ?").bind(arxivId),
  ]);
  return published.results.length > 0;
}
