import { coverFigure, coverFigureCredit, fullSlide } from "./cover.js";
import { slideLines } from "./deck-text.js";
import { directions, legendColour, resultBars } from "./rich-slides.js";
import { imageFigure, portraitSize, textBox } from "./slide-image.js";

/** @param {import("./slide-image.js").SlideImageElement | undefined} image */
function figureWell(image) {
  return image ? [textBox([image], {
    display: "flex", justifyContent: "center", padding: "22px 0 10px",
    backgroundColor: "#f9f9f9", border: "1px solid #ddd", borderRadius: 6, marginBottom: 16,
  })] : [];
}

/** @param {import("./deck.js").EquationSlide} slide */
async function equationBody(slide) {
  const { equationImage } = await import("./equation-image.js");
  return [
    textBox([equationImage(slide.latex, 84, 900, true)], {
      display: "flex", justifyContent: "center", padding: "32px 0", marginBottom: 28,
      borderTop: "1px solid #aaa", borderBottom: "1px solid #aaa",
    }),
    textBox(slide.intuition, { fontSize: 35, marginBottom: 28 }),
    ...slide.legend.map(({ symbol, meaning, accentColour }) => textBox([
      textBox([], { display: "flex", width: 12, height: 12, borderRadius: 6, backgroundColor: legendColour(accentColour, "#14161a") }),
      equationImage(symbol, 42, 155),
      textBox(meaning, { fontSize: 30, flex: 1 }),
    ], { display: "flex", alignItems: "center", gap: 20, padding: "15px 0", borderTop: "1px solid #ddd" })),
  ];
}

/** @param {string[]} cells @param {boolean} [heading] @param {boolean} [proposed] */
function tableRow(cells, heading = false, proposed = false) {
  return textBox(cells.map((cell, index) => textBox(cell, {
    flex: index === 0 ? 1.5 : 1, paddingInline: 14, fontSize: heading ? 25 : 29,
    whiteSpace: "pre-wrap", wordBreak: "break-word",
  })), {
    display: "flex", alignItems: "center", padding: "17px 0",
    borderBottom: heading ? "2px solid #777" : "1px solid #ccc",
    backgroundColor: proposed ? "#f5f5f5" : "#fff",
  });
}

/** @param {import("./deck.js").ResultsTableSlide} slide */
function resultsBody(slide) {
  const bars = resultBars(slide);
  if (bars) {
    const { label, direction } = slide.columns[0];
    return [
      textBox(direction === "neutral" ? label : `${label} · ${directions[direction]}`, { fontSize: 32 }),
      ...slide.rows.flatMap(({ method, proposed, values }, i) => [
        textBox([textBox(proposed ? `${method} (proposed)` : method, {}), textBox(String(values[0]), {})],
          { display: "flex", justifyContent: "space-between", fontSize: 35, marginTop: 40 }),
        textBox([textBox([], { display: "flex", width: `${bars.widths[i]}%`, height: 30, backgroundColor: "#2447d6" })],
          { display: "flex", backgroundColor: "#e1e4ea", marginTop: 10 }),
      ]),
      textBox([textBox("0", {}), textBox(String(bars.end), {})],
        { display: "flex", justifyContent: "space-between", fontSize: 26, marginTop: 10 }),
      textBox(slide.footnote, { fontSize: 28, color: "#525252", marginTop: 36 }),
    ];
  }
  const hasDeltas = slide.rows.some(({ delta }) => delta !== undefined);
  return [
    tableRow([slide.rowLabel ?? "Method", ...slide.columns.map(({ label, direction }) => `${label}\n${directions[direction]}`),
      ...(hasDeltas ? ["Delta"] : [])], true),
    ...slide.rows.map(({ method, values, proposed, delta }) => tableRow([
      proposed ? `${method}\nProposed` : method,
      ...slide.columns.map((_, index) => String(values[index] ?? "—")),
      ...(hasDeltas ? [String(delta ?? "—")] : []),
    ], false, proposed)),
    textBox(slide.footnote, { fontSize: 26, color: "#525252", marginTop: 20 }),
  ];
}

/**
 * @param {import("./deck.js").Deck} deck @param {import("./deck.js").Slide} slide
 * @param {import("@cloudflare/workers-types").Fetcher} assets @param {string} pageUrl
 */
async function slideBody(deck, slide, assets, pageUrl) {
  if (slide.type === "equation") return equationBody(slide);
  if (slide.type === "results_table") return resultsBody(slide);

  if (slide.type === "cover") {
    const artwork = coverFigure(deck);
    const image = artwork && await imageFigure(artwork, assets, pageUrl, 880, 530);
    return [
      textBox([slide.authors, slide.affiliation, slide.venue].filter(Boolean).join(" · "), {
        fontSize: 28, color: "#525252", marginBottom: 24,
      }),
      ...figureWell(image),
      ...(artwork ? [textBox(coverFigureCredit(artwork.source), { fontSize: 26, color: "#525252", marginBottom: 22 })] : []),
      textBox(deck.summary, { fontSize: 37 }),
    ];
  }

  const image = slide.type === "figure" ? await imageFigure(slide, assets, pageUrl, 880, 530) : undefined;
  const details = slideLines(slide).slice(1);
  return [
    ...figureWell(image),
    ...details.flatMap((line) => line ? [textBox(line, { fontSize: 35, marginBottom: 20 })] : []),
  ];
}

/**
 * @param {import("./deck.js").Deck} deck @param {import("./deck.js").Slide} slide @param {string} arxivId
 * @param {import("@cloudflare/workers-types").Fetcher} assets @param {string} requestUrl
 */
export async function portraitSlide(deck, slide, arxivId, assets, requestUrl) {
  const [cover] = deck.slides;
  const art = fullSlide(slide);
  if (art && cover.type === "cover") {
    const image = await imageFigure(art, assets, requestUrl, portraitSize.width, portraitSize.height);
    if (!image) throw new Error("Slide image unavailable.");
    return textBox([
      image,
      textBox(cover.originalTitle, { fontSize: 27, margin: "4px 28px" }),
      textBox(`AI illustration · arXiv ${arxivId} · searxiv`, { fontSize: 24, margin: "4px 28px 18px" }),
    ], { display: "flex", flexDirection: "column", backgroundColor: "#fff", color: "#14161a" });
  }
  const title = slide.type === "cover" ? slide.originalTitle : slideLines(slide)[0];
  const pageUrl = new globalThis.URL(`/p/${encodeURIComponent(arxivId)}/${slide.number}`, requestUrl);
  return textBox([
    textBox(title ?? "", { fontSize: 56, marginBottom: 36 }),
    ...await slideBody(deck, slide, assets, pageUrl.href),
    textBox([
      textBox(cover.type === "cover" ? cover.authors : "", {}),
      textBox(`arXiv:${arxivId} · searxiv`, {}),
    ], {
      display: "flex", flexDirection: "column", marginTop: "auto", paddingTop: 20,
      borderTop: "1px solid #ccc", fontSize: 26, color: "#525252",
    }),
  ], {
    display: "flex", flexDirection: "column", width: "100%", minHeight: portraitSize.height,
    backgroundColor: "#fff", color: "#14161a", padding: 70,
  });
}
