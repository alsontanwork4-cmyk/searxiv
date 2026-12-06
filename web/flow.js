import { Hono } from "hono";
import { html } from "hono/html";
import { carouselAssets, renderDeck } from "./deck.js";
import { feedQuery, feedSelection, readFeedPaper } from "./feed.js";
import { page } from "./reader-shell.js";

/** @type {Hono<import("./identity.js").GuestEnv>} */
export const flowRoutes = new Hono();

const palettes = ["blue", "green", "amber", "violet"];

/** @param {string | null} topic */
function paletteForTopic(topic) {
  const name = topic?.trim().toLowerCase() || "ai";
  let hash = 0;
  for (const letter of name) hash = Math.imul(hash, 31) + letter.charCodeAt(0);
  return palettes[(hash >>> 0) % palettes.length];
}

flowRoutes.get("/flow", async (c) => {
  const arxivId = c.req.query("id") ?? null;
  const selection = feedSelection(c.req.query());
  const { paper, cursor } = await readFeedPaper(c.env.DB, selection, c.get("guest").id, arxivId, c.req.query("cursor"));
  if (arxivId !== null && !paper) return c.notFound();

  const query = feedQuery(selection);
  if (selection.tab === "for-you") query.delete("tab");
  const feedHref = query.size ? `/?${query}` : "/";
  if (cursor) query.set("cursor", cursor);

  /** @param {string | null | undefined} id */
  function flowHref(id) {
    if (!id) return null;
    const destination = new globalThis.URLSearchParams(query);
    destination.set("id", id);
    return `/flow?${destination}`;
  }

  const previousHref = flowHref(paper?.previousArxivId);
  const nextHref = flowHref(paper?.nextArxivId);

  const deck = paper ? /** @type {import("./deck.js").Deck} */ (JSON.parse(paper.content)) : null;
  return page(c, "Flow", html`
    <div class="flow-screen" data-flow-palette="${paper ? paletteForTopic(paper.primaryTopic) : ""}">
      <header class="flow-controls">
        <a href="${feedHref}">Back to the feed</a>
        <h1>Flow</h1>
        ${previousHref ? html`<a href="${previousHref}" data-previous-paper>Previous paper</a>` : ""}
        ${nextHref ? html`<a href="${nextHref}" data-next-paper>Next paper</a>` : ""}
      </header>
      ${paper && deck ? renderDeck(paper, deck, {
        paperHref: `/p/${encodeURIComponent(paper.arxivId)}`,
        initialSlide: Number(c.req.query("slide")),
      }) : html`<p>No decks have been published yet.</p>`}
    </div>
  `, { fullScreen: true, head: html`
    ${carouselAssets}
    <link rel="stylesheet" href="/flow.css">
    <script type="module" src="/flow.js"></script>
  ` });
});
