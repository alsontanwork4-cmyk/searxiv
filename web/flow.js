import { Hono } from "hono";
import { html } from "hono/html";
import { shortAuthors } from "./post-text.js";
import { boardNumber, renderBoardTile } from "./board-tile.js";
import { paperPath } from "./catalogue.js";
import { collectionPickerButton } from "./collection-controls.js";
import { carouselAssets, renderDeck } from "./deck.js";
import { feedQuery, feedSelection, readFeedPaper } from "./feed.js";
import { dateLabel, readSessionPaper, sessionHref } from "./feed-session.js";
import { renderFlagAction } from "./flags.js";
import { page, shellIcon } from "./reader-shell.js";
import { readerSheet, sheetIcon, sheetRow } from "./reader-sheets.js";

const backIcon = shellIcon(html`<path d="m14 6-6 6 6 6"/>`);
const upIcon = shellIcon(html`<path d="m6 15 6-6 6 6"/>`);
const downIcon = shellIcon(html`<path d="m6 9 6 6 6-6"/>`);
const commentsIcon = shellIcon(html`<path d="M6 4h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7l-5 4v-4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z"/>`);
const speaker = html`<path d="M4 9h4l4-4v14l-4-4H4z"/>`;
const flowMore = "flow-more";

/** @typedef {{ previousHref: string | null, nextHref: string | null, nextBoardNumber?: number | null }} PaperNavigation */

/** @param {PaperNavigation} navigation */
function renderPaperNavigation({ previousHref, nextHref, nextBoardNumber }) {
  return html`
    <div class="flow-paper-nav">
      ${previousHref ? html`
        <a class="flow-button" href="${previousHref}" data-previous-paper aria-label="Previous paper">${upIcon}</a>
      ` : html`<button class="flow-button" type="button" aria-label="Previous paper" disabled>${upIcon}</button>`}
      ${nextHref ? html`
        <a class="flow-button" href="${nextHref}" data-next-paper>
          ${downIcon}
          <span class="flow-visually-hidden">Next paper</span>
          ${nextBoardNumber ? html`<span class="flow-swipe-hint">Swipe up for board ${boardNumber(nextBoardNumber)}</span>`
            : html`<span class="flow-swipe-hint" aria-hidden="true">Next paper</span>`}
        </a>
      ` : html`<button class="flow-button" type="button" aria-label="Next paper" disabled>${downIcon}</button>`}
    </div>
  `;
}

/**
 * @param {import("./catalogue.js").PublishedCard} paper
 * @param {import("./deck.js").Deck} deck
 * @param {PaperNavigation} papers
 * @returns {import("./deck.js").PostChrome}
 */
function flowPost(paper, deck, papers) {
  const href = paperPath(paper.arxivId);
  const arxivHref = `https://arxiv.org/abs/${paper.arxivId}`;
  const arxivLabel = `arXiv:${paper.arxivId}`;
  const readTime = deck.readTimeSeconds < 60
    ? `${deck.readTimeSeconds} sec` : `${Math.ceil(deck.readTimeSeconds / 60)} min`;
  const comments = `${paper.commentCount} ${paper.commentCount === 1 ? "comment" : "comments"}`;

  return {
    likeIcon: sheetIcon("heart"),
    shareIcon: sheetIcon("share"),
    saveIcon: sheetIcon("bookmark"),
    compactLikeCount: true,
    footer: ({ navigation, counter, like, likeCount, save, share }) => html`
      <div class="flow-caption">
        <p class="flow-caption-title">${paper.title}</p>
        <p class="flow-summary">${deck.summary}</p>
        <div class="flow-caption-meta">${counter}<span>· ${readTime} read</span></div>
        <noscript><a href="${arxivHref}">${arxivLabel}</a></noscript>
      </div>
      <div class="flow-actions" role="group" aria-label="Paper actions">
        <div class="flow-counted-action">
          ${like}${likeCount}
        </div>
        <div class="flow-counted-action">
          <a class="flow-button" href="${href}#comments" aria-label="Comments" aria-description="${comments}">${commentsIcon}</a>
          <span aria-hidden="true">${paper.commentCount}</span>
        </div>
        ${save}
        ${share}
      </div>
      <div class="flow-deck-navigation">
        ${navigation}
        ${renderPaperNavigation(papers)}
      </div>
      ${readerSheet(flowMore, "More options", html`
        ${papers.previousHref ? html`
          <a class="sheet-row flow-mobile-previous" href="${papers.previousHref}">${sheetRow("link", "Previous paper")}</a>
        ` : ""}
        <a class="sheet-row" href="${href}">${sheetRow("pdf", "Open paper")}</a>
        <a class="sheet-row" href="${arxivHref}">${sheetRow("link", arxivLabel)}</a>
        ${collectionPickerButton(true)}
        ${renderFlagAction(paper.arxivId)}
      `)}
    `,
  };
}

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
  const cover = deck?.slides[0]?.type === "cover" ? deck.slides[0] : undefined;
  const topic = paper?.primaryTopic ?? "AI";
  return page(c, "Flow", html`
    <div class="flow-screen">
      <header class="flow-controls">
        <h1 class="flow-visually-hidden">Flow</h1>
        <a class="flow-button" href="${feedHref}" aria-label="Back to the feed">${backIcon}</a>
        ${paper?.boardNumber ? html`
          <span role="img" aria-current="true" aria-label="Board ${boardNumber(paper.boardNumber)}">
            ${renderBoardTile(paper.boardNumber, paper.primaryTopic, { size: "flow" })}
          </span>
        ` : ""}
        <div class="flow-byline">
          <strong>${cover?.affiliation || "arXiv"}</strong>
          ${paper ? html`<p>${cover?.authors ? `${shortAuthors(cover.authors)} in ${topic}` : topic}</p>` : ""}
        </div>
        <button class="flow-button" type="button" data-flow-music aria-label="Play ambient music"
          title="Play ambient music" disabled>
          <span class="flow-music-paused">${shellIcon(html`${speaker}<path d="m16 10 4 4m0-4-4 4"/>`)}</span>
          <span class="flow-music-playing">${shellIcon(html`${speaker}<path d="M16 9a4 4 0 0 1 0 6m2-8a7 7 0 0 1 0 10"/>`)}</span>
        </button>
        ${paper ? html`
          <button class="flow-button" type="button" data-show-sheet="${flowMore}" aria-haspopup="dialog"
            aria-label="More options">${sheetIcon("more")}</button>
        ` : ""}
        <span id="flow-music-hint" hidden>Use the music button to turn sound on.</span>
        <audio data-flow-music src="/flow-ambient.mp3" preload="none" loop></audio>
      </header>
      ${paper?.boardNumber && paper.sessionDate ? html`
        <p class="flow-board-position">Board ${boardNumber(paper.boardNumber)} of ${paper.boardTotal} · ${dateLabel(paper.sessionDate)}</p>
      ` : ""}
      ${paper && deck ? renderDeck(paper, deck, {
        paperHref: paperPath(paper.arxivId),
        initialSlide: Number(c.req.query("slide")),
        post: flowPost(paper, deck, { previousHref, nextHref, nextBoardNumber: paper.nextBoardNumber }),
      }) : html`<p class="flow-empty">No decks have been published yet.</p>`}
    </div>
  `, { fullScreen: true, head: html`
    ${carouselAssets}
    <link rel="stylesheet" href="/board-tile.css">
    <link rel="stylesheet" href="/flow.css">
    <script src="/flow-direction.js"></script>
    <script type="module" src="/flow.js"></script>
    <script type="module" src="/flow-music.js"></script>
  ` });
});
