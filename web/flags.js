import { Hono } from "hono";
import { html } from "hono/html";
import { protectGuestWrite } from "./protection.js";
import { readerSheet, sheetIcon, sheetRow } from "./reader-sheets.js";

/** @typedef {import("./identity.js").GuestEnv} GuestEnv */
/** @typedef {GuestEnv["Bindings"]["DB"]} Database */
/** @typedef {{ Bindings: { FLAG_REVIEW_THRESHOLD?: string } }} FlagSettings */
/** @typedef {{ slideIndex: number, reason: string, note: string | null }} SlideFlag */

/** @type {Hono<GuestEnv & FlagSettings>} */
export const flagsRoutes = new Hono();

const reasonLimit = 200;
const noteLimit = 500;

export const flagAssets = html`
  <link rel="stylesheet" href="/flags.css">
  <script type="module" src="/flags.js"></script>
`;

/** @param {string} arxivId */
export function renderFlagAction(arxivId, iconOnly = false) {
  const label = "Flag an inaccuracy";
  return html`<button type="button" class="${iconOnly ? "sheet-icon-button" : "sheet-row flag-row"}"
    data-flag-trigger="flag-${arxivId}" aria-haspopup="dialog" aria-label="${label}">
    ${iconOnly ? sheetIcon("flag") : sheetRow("flag", label)}
  </button>`;
}

/** @param {string} arxivId */
export function renderFlagSheet(arxivId) {
  return readerSheet(`flag-${arxivId}`, "Flag an inaccuracy", html`
    <form class="flag-form" data-flag-form method="post" action="/api/papers/${encodeURIComponent(arxivId)}/flags">
      <p data-flag-slide></p>
      <label>Reason <input name="reason" maxlength="${reasonLimit}" required></label>
      <label>Note (optional) <textarea name="note" maxlength="${noteLimit}" rows="3"></textarea></label>
      <button type="submit" class="button-primary">Send flag</button>
      <div>
        <p role="alert" class="sheet-note"></p>
        <p role="status" class="sheet-note"></p>
      </div>
    </form>
  `);
}

/** @param {SlideFlag[]} flags @param {string} reviewPath */
export function renderReviewFlags(flags, reviewPath) {
  return flags.length ? html`
    <h3 id="review-flags">Reader flags</h3>
    <ul class="review-evidence" aria-labelledby="review-flags">
      ${flags.map(({ slideIndex, reason, note }) => html`<li>
        <a href="${reviewPath}?slide=${slideIndex}#review-deck">Slide ${slideIndex}</a>
        <p>${reason}</p>
        ${note ? html`<blockquote>${note}</blockquote>` : ""}
      </li>`)}
    </ul>
  ` : "";
}

/** @param {string | undefined} setting */
function reviewThreshold(setting) {
  const value = Number(setting);
  return Number.isSafeInteger(value) && value > 0 ? value : 3;
}

/** @param {Database} db @param {string} arxivId @param {number} paperVersion @param {number} threshold */
function returnToReview(db, arxivId, paperVersion, threshold) {
  // Run immediately after inserting a flag, in the same batch. Issue 39 can supply the queue transition here.
  return db.prepare(`
    UPDATE decks SET flagged_at = current_timestamp
    WHERE changes() = 1 AND arxiv_id = ?1 AND paper_version = ?2
      AND state = 'published' AND flagged_at IS NULL AND (
        SELECT count(DISTINCT guest_id) FROM slide_flags
        WHERE arxiv_id = ?1 AND paper_version = ?2 AND reviewed = 0
      ) >= ?3
  `).bind(arxivId, paperVersion, threshold);
}

/** @param {Database} db @param {string} arxivId @param {number} paperVersion */
export function markFlagsReviewed(db, arxivId, paperVersion) {
  return db.prepare(`
    UPDATE slide_flags SET reviewed = 1
    WHERE changes() = 1 AND arxiv_id = ? AND paper_version = ? AND reviewed = 0
  `).bind(arxivId, paperVersion);
}

/** @param {Database} db @param {string} arxivId @param {number} paperVersion */
export async function readDeckFlags(db, arxivId, paperVersion) {
  const { results } = await db.prepare(`
    SELECT slide_index AS slideIndex, reason, note FROM slide_flags
    WHERE arxiv_id = ? AND paper_version = ? ORDER BY rowid
  `).bind(arxivId, paperVersion).all();
  return /** @type {SlideFlag[]} */ (results);
}

flagsRoutes.post("/:arxivId/flags", protectGuestWrite("slide-flags", 5), async (c) => {
  const input = await c.req.json().catch(() => null);
  const { paperVersion, slideIndex, note } = input ?? {};
  const reason = typeof input?.reason === "string" ? input.reason.trim() : "";
  if (!reason || reason.length > reasonLimit) {
    return c.json({ error: `Enter a reason of up to ${reasonLimit} characters.` }, 400);
  }
  if (note != null && (typeof note !== "string" || note.trim().length > noteLimit)) {
    return c.json({ error: `Enter a note of up to ${noteLimit} characters.` }, 400);
  }
  if (!Number.isSafeInteger(paperVersion) || paperVersion < 1) {
    return c.json({ error: "Choose a version of this deck." }, 400);
  }
  if (!Number.isSafeInteger(slideIndex) || slideIndex < 1) {
    return c.json({ error: "Choose a slide in this deck." }, 400);
  }

  const db = c.env.DB;
  const arxivId = c.req.param("arxivId");
  const guestId = c.get("guest").id;
  const insertFlag = db.prepare(`
    INSERT INTO slide_flags (arxiv_id, paper_version, guest_id, slide_index, reason, note)
    SELECT arxiv_id, paper_version, ?, ?, ?, ? FROM published_decks
    WHERE arxiv_id = ? AND paper_version = ? AND ? <= json_array_length(content, '$.slides')
    ON CONFLICT (arxiv_id, paper_version, guest_id, slide_index) DO NOTHING
  `).bind(guestId, slideIndex, reason, note?.trim() || null, arxivId, paperVersion, slideIndex);
  const threshold = reviewThreshold(c.env.FLAG_REVIEW_THRESHOLD);
  const [saved] = await db.batch([insertFlag, returnToReview(db, arxivId, paperVersion, threshold)]);
  if (saved.meta.changes) return c.json({ flagged: true }, 201);

  const deck = await db.prepare(`
    SELECT paper_version AS version, json_array_length(content, '$.slides') AS slideCount
    FROM published_decks WHERE arxiv_id = ?
  `).bind(arxivId).first();
  if (!deck) return c.json({ error: "Paper not found." }, 404);
  if (deck.version !== paperVersion) return c.json({ error: "This deck has changed. Reload to flag the current slide." }, 409);
  if (slideIndex > Number(deck.slideCount)) return c.json({ error: "Choose a slide in this deck." }, 400);
  return c.json({ error: "You already flagged this slide." }, 409);
});
