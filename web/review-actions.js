import { html } from "hono/html";

/** @typedef {import("@cloudflare/workers-types").D1Database} Database */
/** @typedef {import("@cloudflare/workers-types").D1PreparedStatement} Statement */
/** @typedef {{ arxivId: string, paperVersion: number, commentId?: string }} ReviewDeckKey */
/** @typedef {{ action: string, reviewerId: string, actedAt: string, note: string | null, commentId?: string, attemptId?: number }} ReviewAction */
/** @typedef {"draft" | "in_review" | "published" | "needs_regeneration" | "rejected" | "unpublished"} DeckState */

const maxRegenerations = 2;

/**
 * @param {Database} db @param {Statement} change @param {ReviewDeckKey} deck
 * @param {string} reviewerId @param {string} action @param {string | null} note
 * @param {...Statement} afterRecord
 */
export async function recordDeckAction(db, change, { arxivId, paperVersion, commentId }, reviewerId, action, note, ...afterRecord) {
  const [, recorded] = await db.batch([
    change,
    db.prepare(`
      INSERT INTO review_actions (arxiv_id, paper_version, reviewer_id, action_type, note, comment_id)
      SELECT ?, ?, ?, ?, ?, ? WHERE changes() > 0
      RETURNING action_type AS action, reviewer_id AS reviewerId, acted_at AS actedAt, note
    `).bind(arxivId, paperVersion, reviewerId, action, note, commentId ?? null),
    ...afterRecord,
  ]);
  return /** @type {ReviewAction | undefined} */ (recorded.results[0]);
}

/** @type {Record<string, { from: DeckState, state: DeckState, action: string, title: string,
 * button: string, noteLabel: string, noteRequired: boolean }>} */
export const deckDecisions = {
  regenerate: {
    from: "in_review", state: "needs_regeneration", action: "regeneration_requested",
    title: "Send back for regeneration", button: "Send back", noteLabel: "Regeneration note", noteRequired: true,
  },
  reject: {
    from: "in_review", state: "rejected", action: "rejected",
    title: "Reject deck", button: "Reject", noteLabel: "Rejection reason", noteRequired: true,
  },
  unpublish: {
    from: "published", state: "unpublished", action: "unpublished",
    title: "Unpublish deck", button: "Unpublish", noteLabel: "Unpublishing note (optional)", noteRequired: false,
  },
};

/** @type {Partial<Record<DeckState, string>>} */
export const deckStatus = {
  published: "Deck published.",
  needs_regeneration: "Deck sent back for regeneration.",
  rejected: "Deck rejected.",
  unpublished: "Deck unpublished.",
};

/**
 * @param {Database} db @param {ReviewDeckKey} key @param {string} reviewerId
 * @param {(typeof deckDecisions)[string]} decision @param {unknown} rawNote
 */
export async function decideDeck(db, key, reviewerId, decision, rawNote) {
  const note = typeof rawNote === "string" ? rawNote.trim() || null : null;
  if ((rawNote != null && typeof rawNote !== "string") || (decision.noteRequired && !note)) {
    const error = decision.noteRequired ? `${decision.noteLabel} is required.` : "Provide a text note.";
    return { status: /** @type {const} */ (422), error };
  }
  const { arxivId, paperVersion } = key;
  const change = db.prepare(`
    UPDATE decks SET state = ?, returned_to_review_at = NULL
    WHERE arxiv_id = ? AND paper_version = ? AND state = ?
      AND (? <> 'needs_regeneration' OR (
        SELECT count(*) FROM review_actions
        WHERE arxiv_id = decks.arxiv_id AND action_type = 'regeneration_requested'
      ) < ?)
      AND (state <> 'published' OR (arxiv_id, paper_version) IN (SELECT arxiv_id, paper_version FROM published_decks))
  `).bind(decision.state, arxivId, paperVersion, decision.from, decision.state, maxRegenerations);
  const action = await recordDeckAction(db, change, key, reviewerId, decision.action, note);
  if (action) return { status: /** @type {const} */ (200), state: decision.state, action };
  const exists = await db.prepare("SELECT 1 FROM decks WHERE arxiv_id = ? AND paper_version = ?")
    .bind(arxivId, paperVersion).first();
  return exists
    ? { status: /** @type {const} */ (409), error: "This action is unavailable in the deck's current state." }
    : { status: /** @type {const} */ (404), error: "Deck not found." };
}

/** @param {string} url @param {DeckState} state @param {boolean} isPublic @param {number} regenerations */
export function decisionForms(url, state, isPublic, regenerations, returnedForReview = false) {
  return Object.entries(deckDecisions)
    .filter(([, decision]) => decision.from === state && (state !== "published" || isPublic))
    .map(([name, { title, button, noteLabel, noteRequired }]) =>
      name === "regenerate" && regenerations >= maxRegenerations ? html`<span>Regeneration limit reached.</span>` : html`
      <details data-review-decision="${name}">
        <summary>${title}</summary>
        <form method="post" action="${url}/${name}${returnedForReview ? "?queue=1" : ""}">
          <p><label for="review-note-${name}">${noteLabel}</label><br>
            <textarea id="review-note-${name}" name="note" rows="3" cols="48" ${noteRequired ? "required" : ""}></textarea></p>
          <button type="submit">${button}</button>
        </form>
      </details>
    `);
}

/** @type {Record<string, string>} */
const actionLabels = {
  edited: "Slide edited",
  approved: "Deck approved",
  regeneration_requested: "Regeneration requested",
  rejected: "Deck rejected",
  unpublished: "Deck unpublished",
  comment_removed: "Comment removed",
  comment_reports_dismissed: "Comment reports dismissed",
};

/** @param {ReviewAction[]} history */
export function renderReviewHistory(history) {
  return html`<section aria-labelledby="review-history">
    <h2 id="review-history">Review history</h2>
    ${history.length ? html`<ol>${history.map(({ action, reviewerId, actedAt, note, commentId, attemptId }) => html`
      <li>
        <strong>${actionLabels[action] ?? action}</strong>
        <p>Reviewer <code>${reviewerId}</code> · <time datetime="${actedAt}">${actedAt.replace("T", " ").replace("Z", " UTC")}</time></p>
        ${commentId ? html`<p>Comment <code>${commentId}</code></p>` : ""}
        ${note ? html`<p>${note}</p>` : ""}
        ${attemptId ? html`<a href="/review/attempts/${attemptId}">View earlier draft</a>` : ""}
      </li>`)}
    </ol>` : html`<p>No review actions recorded.</p>`}
  </section>`;
}
