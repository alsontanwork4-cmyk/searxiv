import { directions } from "./rich-slides.js";

/** @param {import("./deck.js").Slide} slide */
export function slideLines(slide) {
  switch (slide.type) {
    case "cover":
      return [
        slide.headline, slide.kicker,
        slide.heroStat && `${slide.heroStat.value} ${slide.heroStat.label}`,
        slide.originalTitle, slide.authors, slide.date, slide.affiliation, slide.venue,
        slide.figure?.transcript,
      ];
    case "contrast":
      return [
        slide.heading, `${slide.before.label}: ${slide.before.text}`,
        `${slide.after.label}: ${slide.after.text}`, slide.takeaway,
      ];
    case "figure": {
      const { source } = slide;
      return [
        slide.heading ?? slide.figureReference, [slide.heading && slide.figureReference, slide.caption ?? slide.alt].filter(Boolean).join(": "),
        slide.transcript,
        source.type === "paper"
          ? `From the paper (${source.licence}): ${source.attribution}`
          : "Illustration, not from the paper",
      ];
    }
    case "steps":
      return [
        slide.heading,
        ...slide.steps.map(({ title, body }, index) => `${index + 1}. ${title}: ${body}`),
      ];
    case "equation":
      return [
        slide.heading, slide.latex, slide.intuition,
        ...slide.legend.map(({ symbol, meaning }) => `${symbol}: ${meaning}`),
      ];
    case "results_table": {
      const hasDeltas = slide.rows.some(({ delta }) => delta !== undefined);
      const columns = [slide.rowLabel ?? "Method", ...slide.columns.map(({ label, direction }) => `${label} (${directions[direction]})`)];
      if (hasDeltas) columns.push("Delta");
      return [
        slide.heading, columns.join(" | "),
        ...slide.rows.map(({ method, values, proposed, delta }) => [
          proposed ? `${method} (proposed)` : method,
          ...slide.columns.map((_, index) => values[index] ?? "—"),
          ...(hasDeltas ? [delta ?? "—"] : []),
        ].join(" | ")),
        slide.footnote,
      ];
    }
    case "limitations":
      return [
        slide.heading, ...slide.caveats.map(({ title, detail }) => `${title}: ${detail}`),
        slide.bestUsedWhen && `Best used when: ${slide.bestUsedWhen}`,
      ];
    case "outro":
      return [
        "Takeaways", ...slide.takeaways.map((takeaway) => `- ${takeaway}`),
        ...(slide.caveat ? [slide.caveat] : []), slide.figureReference, "", "Sources", ...Object.values(slide.links), "", "BibTeX", slide.bibtex,
      ];
    default:
      return ["Slide unavailable"];
  }
}

/** @param {string} title @param {import("./deck.js").Deck} deck */
export function renderDeckText(title, deck) {
  const slides = deck.slides.map((slide) => {
    const lines = slideLines(slide).filter((line) => line !== undefined);
    return [`Slide ${slide.number}`, ...lines].join("\n");
  });
  return [title, deck.summary, ...slides, ""].join("\n\n");
}
