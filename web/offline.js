import { Hono } from "hono";
import { readPublishedPaper } from "./catalogue.js";
import { coverFigure } from "./cover.js";
import { carouselAssets, renderDeck } from "./deck.js";
import { embedFigure } from "./figures.js";
import { page } from "./reader-shell.js";

/** @typedef {{ Bindings: { APP_VERSION: import("@cloudflare/workers-types").WorkerVersionMetadata } }} OfflineVersionEnv */

/** @type {Hono<import("./catalogue.js").CatalogueEnv & OfflineVersionEnv & import("./sharing.js").SharingEnv>} */
export const offlineRoutes = new Hono();

offlineRoutes.get("/service-worker.js", (c) => c.body(
  `globalThis.searxivRelease = ${JSON.stringify(c.env.APP_VERSION.id)};\nimportScripts("/offline-worker.js");\n`,
  200, { "Content-Type": "text/javascript; charset=UTF-8", "Cache-Control": "no-cache" },
));

// This route runs before guest identity and renders only the published deck.
offlineRoutes.get("/offline/decks/:arxivId", async (c) => {
  const paper = await readPublishedPaper(c.env.DB, c.req.param("arxivId"));
  if (!paper) return c.text("Published deck not found.", 404, { "Cache-Control": "no-store" });

  const deck = /** @type {import("./deck.js").Deck} */ (JSON.parse(paper.content));
  for (const slide of deck.slides) await embedFigure(slide, c.env.PREVIEW_IMAGES);
  const origin = new globalThis.URL(c.req.url).origin;
  const cover = coverFigure(deck);
  const images = deck.slides.filter((slide) => slide.type === "figure").map((slide) => slide.image);
  if (cover) images.push(cover.image);
  const figures = images.flatMap((image) => {
    const url = globalThis.URL.parse(image, c.req.url);
    return url?.origin === origin && url.pathname.startsWith("/figures/") && !url.search
      ? [url.pathname] : [];
  });
  c.header("X-Searxiv-Deck-Title", encodeURIComponent(paper.title));
  c.header("X-Searxiv-Deck-Slides", String(deck.slides.length));
  c.header("X-Searxiv-Deck-Figures", JSON.stringify([...new Set(figures)]));
  return page(c, paper.title, renderDeck(paper, deck), { head: carouselAssets, publicContent: true });
});
