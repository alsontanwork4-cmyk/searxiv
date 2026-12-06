import { html } from "hono/html";

/** @typedef {import("./deck.js").Deck} Deck */
/** @typedef {import("./review.js").Evidence} Evidence */

/** @param {Deck} deck @param {string} pointer */
function evidenceField(deck, pointer) {
  /** @type {unknown} */
  let field = deck;
  for (const segment of pointer.slice(1).split("/")) {
    const key = segment.replaceAll("~1", "/").replaceAll("~0", "~");
    if (!field || typeof field !== "object" || !Object.hasOwn(field, key)) return undefined;
    field = /** @type {Record<string, unknown>} */ (field)[key];
  }
  return typeof field === "string" || typeof field === "number" ? String(field) : undefined;
}

/** @param {Evidence} evidence */
function slideNumber({ path }) {
  return Number(/^\/slides\/(\d+)\//.exec(path)?.[1]) + 1;
}

/** @param {Deck} deck @param {Evidence[]} evidence @param {string} url @param {number} currentSlide
 * @param {number | null} evidenceNumber */
export function reviewEvidence(deck, evidence, url, currentSlide, evidenceNumber) {
  const selected = evidenceNumber && evidenceNumber <= evidence.length
    ? evidenceNumber - 1 : evidence.findIndex((entry) => slideNumber(entry) === currentSlide);
  return {
    source: evidence[selected] ? sourcePassage(deck, evidence[selected]) : "",
    list: evidence.length ? html`<ul class="review-evidence-list" aria-labelledby="review-evidence" role="list">
      ${evidence.map((entry, index) => {
        const field = evidenceField(deck, entry.path);
        const slide = slideNumber(entry);
        const onSlide = slide <= deck.slides.length;
        const checkedSlide = onSlide ? slide : currentSlide;
        return html`<li>
          <a class="review-evidence-choice" href="${url}?slide=${checkedSlide}&evidence=${index + 1}#review-source"
            aria-current="${index === selected ? "true" : "false"}">${entry.value ?? field ?? "Passage"}</a>
          ${onSlide ? html`<a class="review-evidence-slide" href="${url}?slide=${slide}#review-deck">Slide ${slide}</a>` : ""}
          ${entry.status === "suspicious" ? html`<strong class="review-warning">Suspicious</strong>` : ""}
          ${field && entry.value && field !== entry.value ? html`<p>${field}</p>` : ""}
        </li>`;
      })}
    </ul>` : html`<p>No number evidence was submitted.</p>`,
  };
}

/** @param {Deck} deck @param {Evidence} entry */
function sourcePassage(deck, { path, value, passage }) {
  if (passage === null) return html`<p>No matching passage found.</p>`;
  const selected = value == null ? evidenceField(deck, path) : String(value);
  const escaped = selected?.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = escaped && new RegExp(`(?<![\\d.])${escaped}(?!\\d|\\.\\d)`, "u").exec(passage);
  const start = match ? match.index : -1;
  const end = start + (selected?.length ?? 0);
  return html`
    <h3>In the paper</h3>
    <blockquote>${start >= 0 ? html`${passage.slice(0, start)}<mark>${passage.slice(start, end)}</mark>${passage.slice(end)}`
      : html`<mark>${passage}</mark>`}</blockquote>
  `;
}
