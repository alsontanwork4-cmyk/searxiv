import { html } from "hono/html";
import { sha256 } from "hono/utils/crypto";
import { fullSlide } from "./cover.js";
import { checkDeck } from "./deck_contract.js";
import { recordDeckAction } from "./review-actions.js";

/** @typedef {import("./review-actions.js").Database} Database */
/** @typedef {import("./review-actions.js").ReviewDeckKey} ReviewDeckKey */
/** @typedef {{ path: string, label: string, value: string, replace: (value: string) => void }} TextField */

const fixedFields = new Set(["type", "number", "image", "alt", "aspectRatio", "source", "direction", "display", "accentColour", "links"]);

/** @param {string} key */
function fieldLabel(key) {
  const spaced = key.replace(/([A-Z])/g, " $1").toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/** @param {object} slide @param {string} [path] @param {string[]} [labels] @returns {TextField[]} */
function slideTextFields(slide, path = "", labels = []) {
  return Object.entries(slide).flatMap(([key, value]) => {
    if (fixedFields.has(key)) return [];
    const fieldPath = `${path}/${key}`;
    const fieldLabels = [...labels, Array.isArray(slide) ? String(Number(key) + 1) : fieldLabel(key)];
    if (value && typeof value === "object") return slideTextFields(value, fieldPath, fieldLabels);
    if (typeof value !== "string" && typeof value !== "number") return [];
    return [{
      path: fieldPath, label: fieldLabels.join(" / "), value: String(value),
      replace: (text) => { /** @type {Record<string, unknown>} */ (slide)[key] = text; },
    }];
  });
}

/** @param {import("./deck.js").Deck} deck */
function textRevision(deck) {
  return sha256(JSON.stringify(deck));
}

/** @param {unknown} value @returns {value is Record<string, unknown>} */
function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * @param {Database} db @param {ReviewDeckKey} key @param {number} number
 * @param {string} reviewerId @param {unknown} input
 */
export async function editSlide(db, key, number, reviewerId, input) {
  if (!isObject(input) || !isObject(input.fields) || !Object.keys(input.fields).length ||
      (input.note != null && typeof input.note !== "string")) {
    return { status: /** @type {const} */ (422), error: "Provide slide text and an optional note." };
  }
  const { arxivId, paperVersion } = key;
  const row = await db.prepare("SELECT content, state FROM decks WHERE arxiv_id = ? AND paper_version = ?")
    .bind(arxivId, paperVersion).first();
  if (!row || typeof row.content !== "string") {
    return { status: /** @type {const} */ (404), error: "Deck not found." };
  }
  const deck = /** @type {import("./deck.js").Deck} */ (JSON.parse(row.content));
  const slide = deck.slides[number - 1];
  if (!slide) return { status: /** @type {const} */ (404), error: "Slide not found." };
  if (fullSlide(slide)) return { status: /** @type {const} */ (422), error: "Send the deck back to revise rendered artwork." };
  const changed = { status: /** @type {const} */ (409), error: "The deck changed. Reopen the slide before editing." };
  if (row.state !== "in_review" || (input.revision !== undefined && input.revision !== await textRevision(deck))) {
    return changed;
  }

  const fields = new Map(slideTextFields(slide).map((field) => [field.path, field]));
  for (const [path, value] of Object.entries(input.fields)) {
    const field = fields.get(path);
    if (!field || typeof value !== "string") {
      return { status: /** @type {const} */ (422), error: "Choose a slide text field to edit." };
    }
    if (value !== field.value) field.replace(value);
  }
  const { valid, errors } = checkDeck(deck);
  if (!valid) return { status: /** @type {const} */ (422), error: "Deck contract failed.", errors };

  const update = db.prepare(`
    UPDATE decks SET content = ?
    WHERE arxiv_id = ? AND paper_version = ? AND state = 'in_review' AND content = ?
  `).bind(JSON.stringify(deck), arxivId, paperVersion, row.content);
  const action = await recordDeckAction(db, update, key, reviewerId, "edited", input.note?.trim() || null);
  return action ? { status: /** @type {const} */ (200), action } : changed;
}

/** @param {import("./deck.js").Deck} deck @param {number} number @param {string} url
 * @param {{ error?: string, errors?: import("./deck_contract.js").DeckError[] }} [feedback]
 * @param {Record<string, unknown>} [values]
 */
export async function slideEditor(deck, number, url, feedback = {}, values = {}) {
  if (fullSlide(deck.slides[number - 1])) {
    return html`<p><a href="${url}">Send the deck back</a> with a note to revise the artwork.</p>`;
  }
  const fields = slideTextFields(deck.slides[number - 1]);
  const revision = await textRevision(deck);
  return html`
    <p><a href="${url}?slide=${number}#review-deck">Back to the deck preview</a></p>
    <h1>Edit slide ${number}</h1>
    ${feedback.error ? html`<p role="alert">${feedback.error}</p>` : ""}
    ${feedback.errors?.length ? html`<ul>${feedback.errors.map(({ path, message }) => {
      const field = fields.find((entry) => path === `/slides/${number - 1}${entry.path}`);
      return html`<li>${field?.label ?? path} · ${message}</li>`;
    })}</ul>` : ""}
    <form method="post">
      <input type="hidden" name="revision" value="${revision}">
      ${fields.map(({ path, label, value }, index) => html`<p>
        <label for="slide-field-${index}">${label}</label><br>
        <textarea id="slide-field-${index}" name="${path}" rows="2" cols="48">
${typeof values[path] === "string" ? values[path] : value}</textarea>
      </p>`)}
      <p><label for="slide-note">Note (optional)</label><br><textarea id="slide-note" name="note" rows="2" cols="48">
${typeof values.note === "string" ? values.note : ""}</textarea></p>
      <button type="submit" class="button-primary">Save slide</button>
    </form>
  `;
}
