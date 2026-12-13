import { html } from "hono/html";
import { renderSlideFrame } from "./slide-frame.js";

const embeddedSvg = "data:image/svg+xml;base64,";

/** @param {string} image */
export function thumbnailSource(image) {
  // The app's figure assets use this SVG fragment for their unlettered view.
  if (/\.svg(?:\?[^#]*)?$/i.test(image)) return `${image}#thumbnail`;
  if (!image.startsWith(embeddedSvg)) return image;
  try {
    const svg = globalThis.atob(image.slice(embeddedSvg.length));
    const unlettered = svg.replace(/<\/svg>\s*$/i, "<style>text,marker,.arrowheads{display:none!important}</style></svg>");
    return embeddedSvg + globalThis.btoa(unlettered);
  } catch {
    return image;
  }
}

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

/** @param {string | null | undefined} topic */
export function topicPalette(topic) {
  return topicPalettes.get(topic?.toLowerCase() ?? "") ?? "graphite";
}

/** @typedef {{image: string, aspectRatio: number, source: import("./rich-slides.js").FigureSource, alt?: string, transcript?: string}} CoverFigure */
/**
 * The figure is required at ingest. Legacy stored decks can have only a figure slide.
 * @param {Pick<import("./deck.js").Deck, "slides">} deck
 * @returns {CoverFigure | undefined}
 */
export function coverFigure(deck) {
  const [cover] = deck.slides;
  if (cover?.type === "cover" && cover.figure) return cover.figure;
  const figure = deck.slides.find((slide) => slide.type === "figure");
  if (figure) return { ...figure, alt: figure.alt ?? figure.caption };
}

/** @param {import("./deck.js").Slide} slide */
export function slideFigure(slide) {
  if (slide.type === "figure") return slide;
  if (slide.type === "cover" || slide.type === "outro") return slide.figure;
}

/** @param {import("./deck.js").Slide} slide */
export function fullSlide(slide) {
  const figure = slideFigure(slide);
  if (figure?.source.type === "illustration" && figure.source.fullSlide) return figure;
}

/** @param {CoverFigure["source"]} source */
export function coverFigureCredit(source) {
  return source.type === "paper"
    ? `${source.attribution.trim()} · ${source.licence.trim()}`
    : `${source.attribution ?? "Illustration by searxiv."} Not a figure from the paper.`;
}

/** @param {CoverFigure} figure */
function renderCoverFigure({ image, aspectRatio, source, alt }) {
  return html`
    <figure class="cover-figure">
      <div class="cover-well" ${source.type === "illustration" && source.attribution ? "data-original" : ""}>
        <img src="${image}" alt="${alt ?? (source.type === "paper" ? "Figure from the paper" : "Illustration of the paper's method")}"
          width="600" height="${Math.max(1, Math.round(600 / aspectRatio))}">
      </div>
      <figcaption>${coverFigureCredit(source).replace(/\s+(?=\S+$)/, "\u00a0")}</figcaption>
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
  return renderSlideFrame(paper.arxivId, slide.number, total, html`
    <div class="slide-body cover-body">
      <h2 data-title-length="${titleSize}">${paperHref ? html`<a href="${paperHref}">${slide.originalTitle}</a>` : slide.originalTitle}</h2>
      <p class="cover-byline">${byline}${slide.venue ? ` · ${slide.venue}` : ""}</p>
      ${figure ? renderCoverFigure(figure) : ""}
      <p class="cover-claim">${deck.summary}</p>
    </div>
  `, html`
    <span class="cover-details">
      <span class="cover-topic-square" data-palette="${topicPalette(topic)}" aria-hidden="true"></span>
      <span><span class="cover-topic-name">${topic} · </span><span>${total} slides, ${readTime}</span></span>
    </span>
  `);
}
