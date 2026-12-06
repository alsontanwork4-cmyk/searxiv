import { Hono } from "hono";
import { html } from "hono/html";
import { carouselAssets, renderDeck } from "./deck.js";
import { feedQuery, feedSelection, readFeedPaper } from "./feed.js";
import { readSessionPaper, sessionHref } from "./feed-session.js";
import { page } from "./reader-shell.js";

/** @type {Hono<import("./identity.js").GuestEnv & import("./usage-figures.js").UsageVisitEnv>} */
export const flowRoutes = new Hono();

flowRoutes.get("/flow", async (c) => {
  const arxivId = c.req.query("id") ?? null;
  const guest = c.get("guest");
  const selection = feedSelection(c.req.query(), guest);
  const session = c.req.query("session");
  const { paper, cursor } = session
    ? await readSessionPaper(c.env.DB, guest.id, session, arxivId)
    : await readFeedPaper(c.env.DB, selection, guest.id, arxivId, c.req.query("cursor"));
  if (arxivId !== null && !paper) return c.notFound();
  c.set("usageDeck", paper?.arxivId);

  const query = feedQuery(selection);
  const backQuery = new globalThis.URLSearchParams(query);
  if (selection.tab === guest.defaultTab) backQuery.delete("tab");
  if (selection.sort === guest.defaultSort) backQuery.delete("sort");
  const feedHref = session ? sessionHref(session) : backQuery.size ? `/?${backQuery}` : "/";
  if (cursor) query.set("cursor", cursor);
  if (session) query.set("session", session);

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
    <div class="flow-screen">
      <header class="flow-controls">
        <a href="${feedHref}">Back to the feed</a>
        <h1>Flow</h1>
        ${previousHref ? html`<a href="${previousHref}" data-previous-paper>Previous paper</a>` : ""}
        ${nextHref ? html`<a href="${nextHref}" data-next-paper>Next paper</a>` : ""}
        <button type="button" data-flow-music disabled>Play ambient music</button>
        <span id="flow-music-hint" hidden>Use the music button to turn sound on.</span>
        <audio data-flow-music src="/flow-ambient.mp3" preload="none" loop></audio>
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
    <script type="module" src="/flow-music.js"></script>
  ` });
});
