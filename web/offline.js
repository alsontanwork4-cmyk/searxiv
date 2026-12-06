import { Hono } from "hono";
import { readPublishedDeck } from "./catalogue.js";
import { carouselAssets, renderDeck } from "./deck.js";
import { page } from "./reader-shell.js";

/** @typedef {{ Bindings: { APP_VERSION: import("@cloudflare/workers-types").WorkerVersionMetadata } }} OfflineVersionEnv */

/** @type {Hono<import("./catalogue.js").CatalogueEnv & OfflineVersionEnv>} */
export const offlineRoutes = new Hono();

offlineRoutes.get("/service-worker.js", (c) => c.body(
  `globalThis.searxivRelease = ${JSON.stringify(c.env.APP_VERSION.id)};\nimportScripts("/offline-worker.js");\n`,
  200, { "Content-Type": "text/javascript; charset=UTF-8", "Cache-Control": "no-cache" },
));

// This route runs before guest identity and renders only the published deck.
offlineRoutes.get("/offline/decks/:arxivId", async (c) => {
  /** @type {import("./deck.js").StoredDeck | null} */
  const paper = await readPublishedDeck(c.env.DB, c.req.param("arxivId"));
  if (!paper) return c.text("Published deck not found.", 404, { "Cache-Control": "no-store" });

  const deck = /** @type {import("./deck.js").Deck} */ (JSON.parse(paper.content));
  const origin = new globalThis.URL(c.req.url).origin;
  const figures = deck.slides.flatMap((slide) => {
    if (slide.type !== "figure") return [];
    const url = globalThis.URL.parse(slide.image, c.req.url);
    return url?.origin === origin && url.pathname.startsWith("/figures/") && !url.search
      ? [url.pathname] : [];
  });
  c.header("X-Searxiv-Deck-Title", encodeURIComponent(paper.title));
  c.header("X-Searxiv-Deck-Figures", JSON.stringify([...new Set(figures)]));
  return page(c, paper.title, renderDeck(paper, undefined, deck), { head: carouselAssets, publicContent: true });
});
