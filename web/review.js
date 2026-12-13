import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { html } from "hono/html";
import { renderBoardTile } from "./board-tile.js";
import { blindReview, blindVote } from "./blind-review.js";
import { commentModerationRoutes } from "./comment-moderation.js";
import { carouselAssets, renderDeck } from "./deck.js";
import { fullSlide } from "./cover.js";
import { slideLines } from "./deck-text.js";
import { markFlagsReviewed, readDeckFlags, renderReviewFlags } from "./flags.js";
import { privateNavigation, privateScreenAssets } from "./private-screens.js";
import { sheetIcon } from "./reader-sheets.js";
import { page } from "./reader-shell.js";
import { redesignReview, redesignVote } from "./redesign-review.js";
import { decideDeck, decisionForms, deckDecisions, deckStatus, recordDeckAction, renderReviewHistory } from "./review-actions.js";
import { editSlide, slideEditor } from "./review-editor.js";
import { reviewEvidence } from "./review-evidence.js";
import { reviewSelection } from "./selection.js";

/** @typedef {import("./identity.js").GuestEnv & { Bindings: { REVIEWER_EMAIL_ALLOWLIST?: string } }} ReviewEnv */
/** @typedef {{ arxivId: string, paperVersion: number, title: string, submittedAt: string,
 * returnedAt: string | null }} QueueEntry */
/** @typedef {{ path: string, value?: string | number, status?: "supported" | "suspicious", passage: string | null }} Evidence */
/** @typedef {import("./deck.js").Deck} Deck */
/** @typedef {{ arxivId: string, paperVersion: number, title: string, abstract: string | null,
 * sourceUrl: string }} ReviewPaper */
/** @typedef {{ reviewerId: string, approvedAt: string }} Approval */
/** @typedef {{ paper: ReviewPaper, deck: Deck, evidence: Evidence[], state: import("./review-actions.js").DeckState,
 * isPublic: boolean, returnedForReview: boolean, approval: Approval | null, regenerations: number, regenerationId: number | null,
 * history: import("./review-actions.js").ReviewAction[], flags: import("./flags.js").SlideFlag[] }} ReviewDetail */

const reviewNavigation = privateNavigation("Reviewers only", "Review", "/review", html`<path d="M4 6h16M4 12h16M4 18h10"/>`);
const reviewAssets = html`
  ${privateScreenAssets}
  <link rel="stylesheet" href="/board-tile.css">
  <link rel="stylesheet" href="/review.css">
`;
const costFormat = new Intl.NumberFormat("en", { style: "currency", currency: "USD" });
const detailRoute = "/:arxivId/:paperVersion";

/** @param {Pick<QueueEntry, "arxivId" | "paperVersion">} deck */
function reviewPath({ arxivId, paperVersion }) {
  return `/review/${encodeURIComponent(arxivId)}/${paperVersion}`;
}

/** @param {string} version */
function deckVersion(version) {
  const value = Number(version);
  return /^[1-9]\d*$/.test(version) && Number.isSafeInteger(value) ? value : null;
}

/** @param {ReviewEnv["Bindings"]["DB"]} db */
export async function publicationRevision(db) {
  const latest = await db.prepare("SELECT max(id) AS revision FROM review_actions").first("revision");
  return String(latest ?? 0);
}

/** Queue the published version in the same batch as the flag that reaches the threshold.
 * @param {ReviewEnv["Bindings"]["DB"]} db @param {string} arxivId
 * @param {number} paperVersion @param {number} threshold
 */
export function returnPublishedDeckToReview(db, arxivId, paperVersion, threshold) {
  return db.prepare(`
    UPDATE decks SET returned_to_review_at = current_timestamp
    WHERE changes() = 1 AND arxiv_id = ?1 AND paper_version = ?2
      AND returned_to_review_at IS NULL
      AND paper_version = (SELECT paper_version FROM published_decks WHERE arxiv_id = ?1)
      AND (
        SELECT count(DISTINCT guest_id) FROM slide_flags
        WHERE arxiv_id = ?1 AND paper_version = ?2 AND reviewed = 0
      ) >= ?3
  `).bind(arxivId, paperVersion, threshold);
}

/** @param {ReviewEnv["Bindings"]["DB"]} db */
async function readQueue(db, limit = -1) {
  /** @typedef {QueueEntry & { authors: string, primaryTopic: string | null, boardNumber: number | null,
   * slides: number, cost: number | null, checked: number, missing: number }} QueueRow */
  const { results } = await db.prepare(`
    SELECT deck.arxiv_id AS arxivId, deck.paper_version AS paperVersion,
           json_extract(deck.content, '$.slides[0].originalTitle') AS title,
           json_extract(deck.content, '$.slides[0].authors') AS authors,
           json_array_length(deck.content, '$.slides') AS slides,
           json_array_length(deck.evidence) AS checked,
           (SELECT count(*) FROM json_each(deck.evidence) AS evidence
            WHERE json_extract(evidence.value, '$.status') = 'suspicious') AS missing,
           CASE WHEN deck.charge_id IS NOT NULL AND charge.daily_limit_usd_micros IS NULL
             THEN NULL ELSE deck.cost_usd_micros END AS cost, metadata.primary_topic AS primaryTopic, board.board_number AS boardNumber,
           strftime('%Y-%m-%dT%H:%M:%SZ', deck.submitted_at) AS submittedAt,
           strftime('%Y-%m-%dT%H:%M:%SZ', deck.returned_to_review_at) AS returnedAt
    FROM decks AS deck
    LEFT JOIN paper_metadata AS metadata ON (metadata.arxiv_id, metadata.paper_version) = (deck.arxiv_id, deck.paper_version)
    LEFT JOIN pipeline_charges AS charge ON charge.id = deck.charge_id
    LEFT JOIN session_boards AS board ON board.arxiv_id = deck.arxiv_id
    WHERE deck.state = 'in_review'
       OR (deck.returned_to_review_at IS NOT NULL
           AND (deck.arxiv_id, deck.paper_version) IN (SELECT arxiv_id, paper_version FROM published_decks))
    ORDER BY COALESCE(deck.returned_to_review_at, deck.submitted_at), deck.rowid
    LIMIT ?
  `).bind(limit).all();
  return /** @type {QueueRow[]} */ (results);
}

/** @param {ReviewEnv["Bindings"]["DB"]} db */
async function nextReviewPath(db) {
  const [next] = await readQueue(db, 1);
  return next ? reviewPath(next) : "/review";
}

/** @param {ReviewEnv["Bindings"]["DB"]} db */
async function readReviewedDecks(db) {
  const { results } = await db.prepare(`
    SELECT arxiv_id AS arxivId, paper_version AS paperVersion,
           json_extract(content, '$.slides[0].originalTitle') AS title
    FROM decks
    WHERE state IN ('published', 'needs_regeneration', 'rejected', 'unpublished')
    ORDER BY submitted_at DESC, rowid DESC
  `).all();
  return /** @type {Pick<QueueEntry, "arxivId" | "paperVersion" | "title">[]} */ (results);
}

/** @param {ReviewEnv["Bindings"]["DB"]} db @param {string} arxivId @param {string} version
 * @returns {Promise<ReviewDetail | null>} */
async function readReviewDeck(db, arxivId, version) {
  const paperVersion = deckVersion(version);
  if (paperVersion === null) return null;
  /** @type {{ content: string, evidence: string, abstract: string | null, state: ReviewDetail["state"],
   * reviewerId: string | null, approvedAt: string | null, isPublic: number,
   * returnedAt: string | null, history: string, regenerations: number, regenerationId: number | null } | null} */
  const row = await db.prepare(`
    SELECT deck.content, deck.evidence, deck.state, deck.returned_to_review_at AS returnedAt, metadata.abstract,
           approval.reviewer_id AS reviewerId, approval.acted_at AS approvedAt,
           (SELECT count(*) FROM review_actions
            WHERE arxiv_id = deck.arxiv_id AND action_type = 'regeneration_requested') AS regenerations,
           (SELECT max(id) FROM review_actions WHERE arxiv_id = deck.arxiv_id
            AND paper_version = deck.paper_version AND action_type = 'regeneration_requested') AS regenerationId,
           (deck.arxiv_id, deck.paper_version) IN (SELECT arxiv_id, paper_version FROM published_decks) AS isPublic,
           (SELECT json_group_array(json_patch(json_object(
             'action', action_type, 'reviewerId', reviewer_id, 'actedAt', acted_at, 'note', note
           ), json_object('commentId', comment_id, 'attemptId', request_id)) ORDER BY id)
            FROM review_actions LEFT JOIN deck_attempts ON request_id = id
            WHERE arxiv_id = deck.arxiv_id AND paper_version = deck.paper_version) AS history
    FROM decks AS deck
    LEFT JOIN paper_metadata AS metadata
      ON metadata.arxiv_id = deck.arxiv_id AND metadata.paper_version = deck.paper_version
    LEFT JOIN review_actions AS approval ON approval.id = (
      SELECT max(id) FROM review_actions
      WHERE arxiv_id = deck.arxiv_id AND paper_version = deck.paper_version AND action_type = 'approved'
    )
    WHERE deck.arxiv_id = ? AND deck.paper_version = ?
  `).bind(arxivId, paperVersion).first();
  if (!row) return null;

  const deck = /** @type {Deck} */ (JSON.parse(row.content));
  const [cover] = deck.slides;
  if (cover.type !== "cover") return null;
  const evidence = /** @type {Evidence[]} */ (JSON.parse(row.evidence));
  evidence.sort((a, b) => Number(b.status === "suspicious") - Number(a.status === "suspicious"));
  const sourceId = arxivId.split("/").map(encodeURIComponent).join("/");
  return {
    paper: { arxivId, paperVersion, title: cover.originalTitle, abstract: row.abstract,
      sourceUrl: `https://arxiv.org/abs/${sourceId}v${paperVersion}` },
    deck, evidence, state: row.state, isPublic: row.isPublic === 1, history: JSON.parse(row.history),
    regenerations: row.regenerations, regenerationId: row.regenerationId,
    returnedForReview: row.isPublic === 1 && row.returnedAt !== null,
    approval: row.reviewerId && row.approvedAt ? { reviewerId: row.reviewerId, approvedAt: row.approvedAt } : null,
    flags: await readDeckFlags(db, arxivId, paperVersion),
  };
}

/** @param {ReviewEnv["Bindings"]["DB"]} db @param {string} arxivId @param {string} version
 * @param {string} reviewerId @param {string | undefined} attempt */
async function approveDeck(db, arxivId, version, reviewerId, attempt) {
  const paperVersion = deckVersion(version);
  if (paperVersion === null) return null;
  // A stale review tab must never approve the replacement draft.
  const change = db.prepare(`
    UPDATE decks SET state = 'published', returned_to_review_at = NULL
    WHERE arxiv_id = ? AND paper_version = ?
      AND (SELECT max(id) FROM review_actions WHERE arxiv_id = decks.arxiv_id
           AND paper_version = decks.paper_version AND action_type = 'regeneration_requested') IS ?
      AND (state = 'in_review' OR (returned_to_review_at IS NOT NULL
           AND (arxiv_id, paper_version) IN (SELECT arxiv_id, paper_version FROM published_decks)))
  `).bind(arxivId, paperVersion, attempt === undefined ? null : deckVersion(attempt) ?? -1);
  const action = await recordDeckAction(db, change, { arxivId, paperVersion }, reviewerId, "approved", null,
    markFlagsReviewed(db, arxivId, paperVersion));
  return action ? { reviewerId: action.reviewerId, approvedAt: action.actedAt } : null;
}

/** @param {ReviewEnv["Bindings"]} env @param {string | undefined} accountId */
export async function isReviewer(env, accountId) {
  const allowlist = env.REVIEWER_EMAIL_ALLOWLIST?.trim().toLowerCase();
  if (!allowlist || !accountId) return false;
  const email = await env.DB.prepare("SELECT verified_email FROM google_accounts WHERE guest_id = ?")
    .bind(accountId).first("verified_email");
  return typeof email === "string" && allowlist.split(/[\s,]+/).includes(email);
}

/** @type {import("hono").MiddlewareHandler<ReviewEnv>} */
const requireReviewer = createMiddleware(async (c, next) => {
  c.header("Cache-Control", "private, no-store");
  const guest = c.get("guest");
  if (guest.account && await isReviewer(c.env, guest.id)) return next();
  return c.req.path.startsWith("/api/") ? c.json({ error: "Page not found." }, 404) : c.notFound();
});

/** @type {import("hono").MiddlewareHandler<ReviewEnv>} */
const requireReviewOrigin = createMiddleware(async (c, next) => {
  const origin = c.req.header("Origin");
  const foreignOrigin = origin && origin !== "null" && origin !== new globalThis.URL(c.req.url).origin;
  if (c.req.header("Sec-Fetch-Site") !== "same-origin" || foreignOrigin) {
    return c.json({ error: "Open searxiv to take review actions." }, 403);
  }
  await next();
});

/** @type {Hono<ReviewEnv>} */
export const reviewRoutes = new Hono();

reviewRoutes.use("/review/*", requireReviewer);
reviewRoutes.use("/api/review/*", requireReviewer);
reviewRoutes.use("/review/comments/:id/*", requireReviewOrigin);
reviewRoutes.use("/api/review/comments/:id/*", requireReviewOrigin);
reviewRoutes.route("/", commentModerationRoutes);
reviewRoutes.get("/review/blind", blindReview);
reviewRoutes.post("/review/blind", requireReviewOrigin, blindVote);
reviewRoutes.get("/review/redesigns", redesignReview);
reviewRoutes.post("/review/redesigns", requireReviewOrigin, redesignVote);
reviewRoutes.get("/review/selection", reviewSelection);
reviewRoutes.get("/review/next", async (c) => c.redirect(await nextReviewPath(c.env.DB), 303));
reviewRoutes.get("/api/review/decks", async (c) => {
  const rows = await readQueue(c.env.DB);
  return c.json({ decks: rows.map(({ arxivId, paperVersion, title, submittedAt, returnedAt }) =>
    ({ arxivId, paperVersion, title, submittedAt, returnedAt })) });
});

reviewRoutes.get(`/api/review/decks${detailRoute}`, async (c) => {
  const { arxivId, paperVersion } = c.req.param();
  const detail = await readReviewDeck(c.env.DB, arxivId, paperVersion);
  return detail ? c.json(detail) : c.json({ error: "Deck not found." }, 404);
});

reviewRoutes.post(`/api/review/decks${detailRoute}/approve`, requireReviewOrigin, async (c) => {
  const { arxivId, paperVersion } = c.req.param();
  const approval = await approveDeck(c.env.DB, arxivId, paperVersion, c.get("guest").id, c.req.query("attempt"));
  if (approval) return c.json({ state: "published", approval });
  const detail = await readReviewDeck(c.env.DB, arxivId, paperVersion);
  return detail ? c.json({ error: "Reopen the current deck before approving." }, 409) : c.json({ error: "Deck not found." }, 404);
});

reviewRoutes.post(`/api/review/decks${detailRoute}/slides/:slide`, requireReviewOrigin, async (c) => {
  const { arxivId, paperVersion: version, slide } = c.req.param();
  const paperVersion = deckVersion(version);
  const number = deckVersion(slide);
  if (!paperVersion || !number) return c.json({ error: "Slide not found." }, 404);
  const { status, ...result } = await editSlide(c.env.DB, { arxivId, paperVersion }, number, c.get("guest").id,
    await c.req.json().catch(() => null));
  return c.json(result, status);
});

const editorRoute = `/review${detailRoute}/slides/:slide/edit`;
reviewRoutes.get(editorRoute, async (c) => {
  const { arxivId, paperVersion, slide } = c.req.param();
  const number = deckVersion(slide);
  const detail = await readReviewDeck(c.env.DB, arxivId, paperVersion);
  if (!number || detail?.state !== "in_review" || !detail.deck.slides[number - 1]) return c.notFound();
  return page(c, `Edit slide ${number}`, await slideEditor(detail.deck, number, reviewPath(detail.paper)));
});

reviewRoutes.post(editorRoute, requireReviewOrigin, async (c) => {
  const { arxivId, paperVersion: version, slide } = c.req.param();
  const number = deckVersion(slide);
  const paperVersion = deckVersion(version);
  if (!number || !paperVersion) return c.notFound();
  /** @type {Record<string, string | File>} */
  const values = await c.req.parseBody().catch(() => ({}));
  const { note, revision, ...fields } = values;
  const key = { arxivId, paperVersion };
  const result = await editSlide(c.env.DB, key, number, c.get("guest").id, { fields, note, revision });
  const url = reviewPath(key);
  if (result.status === 200) return c.redirect(`${url}?slide=${number}#review-deck`, 303);
  const detail = await readReviewDeck(c.env.DB, arxivId, version);
  if (detail?.state !== "in_review" || !detail.deck.slides[number - 1]) return c.text(result.error, result.status);
  return page(c, `Edit slide ${number}`, await slideEditor(detail.deck, number, url, result,
    result.status === 422 ? { ...fields, note } : {}), { status: 400 });
});

for (const [name, decision] of Object.entries(deckDecisions)) {
  reviewRoutes.post(`/api/review/decks${detailRoute}/${name}`, requireReviewOrigin, async (c) => {
    const { arxivId, paperVersion: version } = c.req.param();
    const paperVersion = deckVersion(version);
    if (!paperVersion) return c.json({ error: "Deck not found." }, 404);
    const input = await c.req.json().catch(() => null);
    const { status, ...result } = await decideDeck(c.env.DB, { arxivId, paperVersion }, c.get("guest").id, decision, input?.note);
    return c.json(result, status);
  });
  reviewRoutes.post(`/review${detailRoute}/${name}`, requireReviewOrigin, async (c) => {
    const { arxivId, paperVersion: version } = c.req.param();
    const paperVersion = deckVersion(version);
    if (!paperVersion) return c.notFound();
    const key = { arxivId, paperVersion };
    const url = reviewPath(key);
    /** @type {Record<string, string | File>} */
    const input = await c.req.parseBody().catch(() => ({}));
    const result = await decideDeck(c.env.DB, key, c.get("guest").id, decision, input.note);
    if (result.status === 200) {
      const fromQueue = decision.from === "in_review" || c.req.query("queue") === "1";
      return c.redirect(fromQueue ? await nextReviewPath(c.env.DB) : url, 303);
    }
    if (result.status === 404) return c.notFound();
    return page(c, decision.title, html`
      <h1>${decision.title}</h1>
      <p role="alert">${result.error}</p>
      <p><a href="${url}">Back to the deck preview</a></p>
      <p><a href="/review/next">Review the next deck</a></p>
    `, { status: 400 });
  });
}

reviewRoutes.get("/review", async (c) => {
  const decks = await readQueue(c.env.DB);
  return page(c, "Review queue", html`
    <section class="private-screen review-queue" aria-labelledby="review-queue-title">
      <header class="private-page-header review-queue-header">
        <div>
          <h1 id="review-queue-title">Review queue</h1>
          <p>${decks.length === 1 ? "One deck is waiting." : `${decks.length} decks are waiting.`}
            New decks publish after approval.</p>
        </div>
        ${decks[0] ? html`<a class="private-button button-primary" href="${reviewPath(decks[0])}">Review the next deck</a>` : ""}
      </header>
      <nav class="review-queue-nav" aria-label="Review views">
        <a href="/review" aria-current="page">Waiting ${decks.length}</a>
        <a href="/review/blind">Blind test</a>
        <a href="/review/redesigns">Redesigns</a>
        <a href="/review/decks">Browse reviewed decks</a>
        <a href="/review/comments">Reported comments</a>
        <a href="/review/selection">Paper selection</a>
      </nav>
      ${decks.length ? html`<div class="private-table-scroll" role="region" aria-label="Review queue table" tabindex="0">
        <table class="private-table review-queue-table" aria-label="Decks awaiting approval">
          <thead><tr>
            <th scope="col">Board</th><th scope="col">Paper</th><th scope="col">Automatic checks</th>
            <th scope="col" class="private-number">Slides</th><th scope="col" class="private-number">Cost</th>
            <th scope="col">Action</th>
          </tr></thead>
          <tbody>${decks.map((deck, index) => html`<tr>
            <td>${deck.boardNumber === null ? "—" : renderBoardTile(deck.boardNumber, deck.primaryTopic, { label: true })}</td>
            <th scope="row">
              <a href="${reviewPath(deck)}" aria-labelledby="queue-paper-${index}">
                <strong id="queue-paper-${index}">${deck.title}</strong>
                <small>${[deck.authors, deck.primaryTopic].filter(Boolean).join(" · ")}</small>
                <small>${deck.arxivId}v${deck.paperVersion} · ${deck.returnedAt ? "Returned" : "Submitted"}
                  <time datetime="${deck.returnedAt ?? deck.submittedAt}">${(deck.returnedAt ?? deck.submittedAt).slice(0, 10)}</time></small>
              </a>
            </th>
            <td>${deck.missing ? html`<span class="review-warning">${deck.missing} of ${deck.checked} numbers not found</span>`
              : deck.checked ? html`<span class="review-passed">${sheetIcon("check")}
                ${deck.checked === 1 ? "1 number found" : `All ${deck.checked} numbers found`}</span>`
              : "No number evidence"}</td>
            <td class="private-number">${deck.slides}</td>
            <td class="private-number">${deck.cost === null ? "Subscription" : costFormat.format(deck.cost / 1_000_000)}</td>
            <td><a class="private-button review-row-action" href="${reviewPath(deck)}" aria-describedby="queue-paper-${index}">Review</a></td>
          </tr>`)}</tbody>
        </table>
      </div>` : html`<p>No decks awaiting approval.</p>`}
    </section>
  `, { head: reviewAssets, privateNavigation: reviewNavigation });
});

reviewRoutes.get("/review/decks", async (c) => {
  const decks = await readReviewedDecks(c.env.DB);
  return page(c, "Reviewed decks", html`
    <p><a href="/review">Back to the review queue</a></p>
    <h1>Reviewed decks</h1>
    ${decks.length ? html`<ul>${decks.map((deck) => html`<li>
      <a href="${reviewPath(deck)}">${deck.title}</a>
      <p>${deck.arxivId}v${deck.paperVersion}</p>
    </li>`)}</ul>` : html`<p>No reviewed decks.</p>`}
  `);
});

reviewRoutes.get("/review/attempts/:requestId", async (c) => {
  const requestId = deckVersion(c.req.param("requestId"));
  if (!requestId) return c.notFound();
  /** @type {{ arxivId: string, paperVersion: number, content: string, evidence: string } | null} */
  const row = await c.env.DB.prepare(`
    SELECT arxiv_id AS arxivId, paper_version AS paperVersion, content, evidence
    FROM deck_attempts JOIN review_actions ON request_id = id WHERE request_id = ?
  `).bind(requestId).first();
  if (!row) return c.notFound();
  const deck = /** @type {Deck} */ (JSON.parse(row.content));
  const evidence = /** @type {Evidence[]} */ (JSON.parse(row.evidence));
  return page(c, "Earlier draft", html`
    <article class="private-screen">
      <a href="${reviewPath(row)}">Back to current deck</a>
      <h1>Earlier draft of ${row.arxivId}v${row.paperVersion}</h1>
      <p>${deck.summary}</p>
      ${deck.slides.map((slide) => html`<h2>Slide ${slide.number}</h2>
        ${slideLines(slide).filter(Boolean).map((line) => html`<p>${line}</p>`)}`)}
      <h2>Number evidence</h2>
      ${evidence.map(({ path, value, passage }) => html`
        <p>${path} ${value}</p><blockquote>${passage ?? "No matching passage found."}</blockquote>`)}
    </article>
  `, { head: reviewAssets, privateNavigation: reviewNavigation });
});

reviewRoutes.get(`/review${detailRoute}`, async (c) => {
  const { arxivId, paperVersion } = c.req.param();
  const detail = await readReviewDeck(c.env.DB, arxivId, paperVersion);
  if (!detail) return c.notFound();
  const { paper, deck } = detail;
  const pending = detail.state === "in_review" || detail.returnedForReview;
  const status = detail.returnedForReview ? "Returned for review" : detail.state === "in_review" ? "In review"
    : detail.state === "published" && !detail.isPublic ? "Deck superseded."
      : deckStatus[detail.state] ?? "Deck awaiting submission.";
  const url = reviewPath(paper);
  const attempt = detail.regenerationId;
  const requested = deckVersion(c.req.query("slide") ?? "");
  const currentSlide = requested && requested <= deck.slides.length ? requested : 1;
  const evidence = reviewEvidence(deck, detail.evidence, url, currentSlide, deckVersion(c.req.query("evidence") ?? ""));
  return page(c, paper.title, html`
    <article class="private-screen review-detail">
      <a class="review-queue-back" href="/review">‹ Back to the review queue</a>
      <header class="review-detail-head">
        <div>
          <h1>${paper.title}</h1>
          <p class="review-deck-meta">
            <span${pending ? "" : html` role="status"`}><span>${status}</span></span>
            <span>arXiv ${paper.arxivId}v${paper.paperVersion}</span></p>
          ${detail.state === "in_review" && attempt && !detail.history.some((entry) => entry.attemptId === attempt)
            ? html`<p role="alert">Regeneration failed. Check the previous draft and reviewer note before approving.</p>` : ""}
        </div>
        <div class="review-action-bar">
          ${decisionForms(url, detail.state, detail.isPublic, detail.regenerations, detail.returnedForReview)}
        </div>
      </header>
      <div class="review-columns">
        <section class="review-preview" aria-labelledby="review-deck">
          <h2 id="review-deck" class="review-visually-hidden">Deck preview</h2>
          ${renderDeck({ ...paper, likeCount: 0 }, deck, {
            preview: true, initialSlide: currentSlide,
            previewFooter: ({ navigation, counter }) => html`
              <nav class="review-thumbnails" aria-label="Slides">
                ${deck.slides.map(({ number }) => html`
                  <a href="${url}?slide=${number}#review-deck" aria-label="Slide ${number}" data-review-slide="${number}"
                    aria-current="${number === currentSlide ? "step" : "false"}">${number}</a>
                `)}
              </nav>
              <div class="review-preview-tools">
                ${detail.state === "in_review" && !fullSlide(deck.slides[currentSlide - 1]) ? html`<a class="private-button"
                  href="${url}/slides/${currentSlide}/edit" data-review-edit>Edit this slide's text</a>` : ""}
                ${navigation}
                ${counter}
              </div>
            `,
          })}
          ${detail.state === "in_review" ? html`<details class="review-edit-list">
            <summary>Edit a slide</summary>
            <ol>${deck.slides.map(({ number }) => html`<li>
              <a href="${url}/slides/${number}/edit">Edit slide ${number}</a>
            </li>`)}</ol>
          </details>` : ""}
        </section>
        <section class="review-evidence-panel" aria-labelledby="review-evidence">
          <h2 id="review-evidence">Number evidence</h2>
          ${evidence.list}
          ${renderReviewFlags(detail.flags, url)}
        </section>
        <section id="review-source" class="review-source" aria-labelledby="review-source-title" tabindex="-1">
          <header><h2 id="review-source-title">Paper source</h2>
            <a href="${paper.sourceUrl}">Read on arXiv</a></header>
          ${evidence.source}
          <h3>Abstract</h3>
          <p>${paper.abstract ?? "Abstract unavailable."}</p>
        </section>
      </div>
      ${renderReviewHistory(detail.history)}
      ${pending ? html`<form class="review-approval" method="post" action="${url}/approve${attempt ? `?attempt=${attempt}` : ""}">
        <span>${paper.title}</span>
        <button type="submit" class="button-primary">${sheetIcon("check")}
          ${detail.returnedForReview ? "Keep published" : "Approve and publish"}</button>
      </form>` : html`<div class="review-approval">
        <span>${status}</span>
        <a class="private-button button-primary" href="/review/next">Review the next deck →</a>
      </div>`}
    </article>
  `, { head: html`${carouselAssets}${reviewAssets}<script type="module" src="/review-preview.js"></script>`,
    privateNavigation: reviewNavigation });
});

reviewRoutes.post(`/review${detailRoute}/approve`, requireReviewOrigin, async (c) => {
  const { arxivId, paperVersion } = c.req.param();
  const approval = await approveDeck(c.env.DB, arxivId, paperVersion, c.get("guest").id, c.req.query("attempt"));
  if (!approval) return page(c, "Review changed", html`
    <h1>Review changed</h1>
    <p role="alert">Reopen the current deck before approving.</p>
    <p><a href="${reviewPath({ arxivId, paperVersion: Number(paperVersion) })}">Reopen this deck</a></p>
    <p><a href="/review/next">Review the next deck</a></p>
  `, { status: 409 });
  return c.redirect(await nextReviewPath(c.env.DB), 303);
});
