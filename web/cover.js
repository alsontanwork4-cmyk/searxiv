import { html } from "hono/html";

const topicPalettes = new Map([
  ["architectures", "cobalt"], ["language", "cobalt"],
  ["generative models", "coral"],
  ["rl & post-training", "fern"],
  ["agents", "lilac"], ["reasoning", "lilac"],
  ["multimodal", "petrol"], ["vision", "petrol"],
  ["scaling & theory", "graphite"],
  ["alignment", "rose"], ["interpretability", "rose"],
  ["training & fine-tuning", "tangerine"], ["robotics", "tangerine"],
  ["inference & systems", "lime"], ["efficient inference", "lime"],
]);

/** @param {string} topic */
export const topicPalette = (topic) => topicPalettes.get(topic.toLowerCase()) ?? "graphite";

/** @typedef {{image: string, aspectRatio: number, source: import("./rich-slides.js").FigureSource, alt?: string}} CoverFigure */
/**
 * The figure is required at ingest. Legacy stored decks can have only a figure slide.
 * @param {import("./deck.js").Deck} deck
 * @returns {CoverFigure | undefined}
 */
export function coverFigure(deck) {
  const [cover] = deck.slides;
  if (cover?.type === "cover" && cover.figure) return cover.figure;
  const figure = deck.slides.find((slide) => slide.type === "figure");
  if (figure) return { ...figure, alt: figure.caption };
}

/** @param {CoverFigure} figure */
function renderCoverFigure({ image, aspectRatio, source, alt }) {
  const credit = source.type === "paper"
    ? `${source.attribution.trim()} · ${source.licence.trim()}`
    : "Illustration by searxiv. Not a figure from the paper.";
  return html`
    <figure class="cover-figure">
      <div class="cover-well">
        <img src="${image}" alt="${alt ?? (source.type === "paper" ? "Figure from the paper" : "Illustration of the paper's method")}"
          width="600" height="${Math.max(1, Math.round(600 / aspectRatio))}">
      </div>
      <figcaption>${credit.replace(/\s+(?=\S+$)/, "\u00a0")}</figcaption>
    </figure>
  `;
}

/**
 * @param {import("./deck.js").CoverSlide} slide
 * @param {Pick<import("./deck.js").StoredDeck, "arxivId" | "primaryTopic">} paper
 * @param {import("./deck.js").Deck} deck
 * @param {string} [paperHref]
 */
export function renderCover(slide, paper, deck, paperHref) {
  const total = deck.slides.length;
  const titleLength = [...slide.originalTitle].length;
  const titleSize = titleLength <= 40 ? "short" : titleLength <= 60 ? "medium" : titleLength <= 80 ? "long" : "longest";
  const figure = coverFigure(deck);
  const byline = [slide.authors, slide.affiliation].filter(Boolean).join(", ");
  const topic = paper.primaryTopic ?? "AI";
  const readTime = deck.readTimeSeconds < 60 ? `${deck.readTimeSeconds} sec` : `${Math.ceil(deck.readTimeSeconds / 60)} min`;
  return html`
    <div class="cover-segments" aria-hidden="true">
      ${deck.slides.map((_, index) => html`<span class="${index < slide.number ? "cover-segment-read" : ""}"></span>`)}
    </div>
    <div class="cover-header">
      <span>searxiv</span>
      <span>${slide.number}/${total}</span>
    </div>
    <div class="cover-body">
      <h2 data-title-length="${titleSize}">${paperHref ? html`<a href="${paperHref}">${slide.originalTitle}</a>` : slide.originalTitle}</h2>
      <p class="cover-byline">${byline}${slide.venue ? ` · ${slide.venue}` : ""}</p>
      ${figure ? renderCoverFigure(figure) : ""}
      <p class="cover-claim">${deck.summary}</p>
    </div>
    <div class="cover-foot">
      <span>arXiv ${paper.arxivId}</span>
      <span class="cover-details">
        <span class="cover-topic-square" data-palette="${topicPalette(topic)}" aria-hidden="true"></span>
        <span><span class="cover-topic-name">${topic} · </span><span>${total} slides, ${readTime}</span></span>
      </span>
    </div>
  `;
}
