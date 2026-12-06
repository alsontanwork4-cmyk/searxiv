import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { html } from "hono/html";
import { commentModerationRoutes } from "./comment-moderation.js";
import { carouselAssets, renderDeck } from "./deck.js";
import { markFlagsReviewed, readDeckFlags, renderReviewFlags } from "./flags.js";
import { page } from "./reader-shell.js";
import { decideDeck, decisionForms, deckDecisions, deckStatus, recordDeckAction, renderReviewHistory } from "./review-actions.js";
import { editSlide, slideEditor } from "./review-editor.js";

/** @typedef {import("./identity.js").GuestEnv & { Bindings: { REVIEWER_EMAIL_ALLOWLIST?: string } }} ReviewEnv */
/** @typedef {{ arxivId: string, paperVersion: number, title: string, submittedAt: string,
 * returnedAt: string | null }} QueueEntry */
/** @typedef {{ path: string, value?: string, status?: "supported" | "suspicious", passage: string | null }} Evidence */
/** @typedef {import("./deck.js").Deck} Deck */
/** @typedef {{ arxivId: string, paperVersion: number, title: string, abstract: string | null,
 * sourceUrl: string }} ReviewPaper */
/** @typedef {{ reviewerId: string, approvedAt: string }} Approval */
/** @typedef {{ paper: ReviewPaper, deck: Deck, evidence: Evidence[], state: import("./review-actions.js").DeckState,
 * isPublic: boolean, returnedForReview: boolean, approval: Approval | null,
 * history: import("./review-actions.js").ReviewAction[], flags: import("./flags.js").SlideFlag[] }} ReviewDetail */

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
async function readQueue(db) {
  const { results } = await db.prepare(`
    SELECT arxiv_id AS arxivId, paper_version AS paperVersion,
           json_extract(content, '$.slides[0].originalTitle') AS title,
           strftime('%Y-%m-%dT%H:%M:%SZ', submitted_at) AS submittedAt,
           strftime('%Y-%m-%dT%H:%M:%SZ', returned_to_review_at) AS returnedAt
    FROM decks
    WHERE state = 'in_review'
       OR (returned_to_review_at IS NOT NULL
           AND (arxiv_id, paper_version) IN (SELECT arxiv_id, paper_version FROM published_decks))
    ORDER BY COALESCE(returned_to_review_at, submitted_at), rowid
  `).all();
  return /** @type {QueueEntry[]} */ (results);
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

/** @param {ReviewEnv["Bindings"]["DB"]} db @param {string} arxivId @param {string} version */
async function readReviewDeck(db, arxivId, version) {
  const paperVersion = deckVersion(version);
  if (paperVersion === null) return null;
  /** @type {{ content: string, evidence: string, abstract: string | null, state: ReviewDetail["state"],
   * reviewerId: string | null, approvedAt: string | null, isPublic: number,
   * returnedAt: string | null, history: string } | null} */
  const row = await db.prepare(`
    SELECT deck.content, deck.evidence, deck.state, deck.returned_to_review_at AS returnedAt, metadata.abstract,
           approval.reviewer_id AS reviewerId, approval.acted_at AS approvedAt,
           (deck.arxiv_id, deck.paper_version) IN (SELECT arxiv_id, paper_version FROM published_decks) AS isPublic,
           (SELECT json_group_array(json_patch(json_object(
             'action', action_type, 'reviewerId', reviewer_id, 'actedAt', acted_at, 'note', note
           ), json_object('commentId', comment_id)) ORDER BY id)
            FROM review_actions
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
    returnedForReview: row.isPublic === 1 && row.returnedAt !== null,
    approval: row.reviewerId && row.approvedAt ? { reviewerId: row.reviewerId, approvedAt: row.approvedAt } : null,
    flags: await readDeckFlags(db, arxivId, paperVersion),
  };
}

/** @param {ReviewEnv["Bindings"]["DB"]} db @param {string} arxivId @param {string} version @param {string} reviewerId */
async function approveDeck(db, arxivId, version, reviewerId) {
  const paperVersion = deckVersion(version);
  if (paperVersion === null) return null;
  const change = db.prepare(`
    UPDATE decks SET state = 'published', returned_to_review_at = NULL
    WHERE arxiv_id = ? AND paper_version = ?
      AND (state = 'in_review' OR (returned_to_review_at IS NOT NULL
           AND (arxiv_id, paper_version) IN (SELECT arxiv_id, paper_version FROM published_decks)))
  `).bind(arxivId, paperVersion);
  const action = await recordDeckAction(db, change, { arxivId, paperVersion }, reviewerId, "approved", null,
    markFlagsReviewed(db, arxivId, paperVersion));
  return action ? { reviewerId: action.reviewerId, approvedAt: action.actedAt } : null;
}

/** @param {Deck} deck @param {string} pointer */
function evidenceField(deck, pointer) {
  /** @type {unknown} */
  let field = deck;
  for (const segment of pointer.slice(1).split("/")) {
    const key = segment.replaceAll("~1", "/").replaceAll("~0", "~");
    if (!field || typeof field !== "object" || !Object.hasOwn(field, key)) return undefined;
    field = /** @type {Record<string, unknown>} */ (field)[key];
  }
  return typeof field === "string" || typeof field === "number" ? String(field) : undefined;
}

/** @param {ReviewDetail} detail */
function renderEvidence({ paper, deck, evidence }) {
  if (!evidence.length) return html`<p>No number evidence was submitted.</p>`;
  return html`<ul class="review-evidence" aria-labelledby="review-evidence">
    ${evidence.map(({ path, value, status, passage }) => {
      const slide = Number(/^\/slides\/(\d+)\//.exec(path)?.[1]) + 1;
      const onSlide = slide <= deck.slides.length;
      const field = evidenceField(deck, path);
      return html`<li>
        <strong>${value ?? field ?? "Passage"}</strong>
        ${status === "suspicious" ? html`<strong class="review-warning">Suspicious</strong>` : ""}
        ${onSlide ? html`<a href="${reviewPath(paper)}?slide=${slide}#review-deck">Slide ${slide}</a>` : ""}
        ${field && value && field !== value ? html`<p>${field}</p>` : ""}
        ${passage === null ? html`<p>No matching passage found.</p>` : html`<blockquote>${passage}</blockquote>`}
      </li>`;
    })}
  </ul>`;
}

/** @type {import("hono").MiddlewareHandler<ReviewEnv>} */
const requireReviewer = createMiddleware(async (c, next) => {
  c.header("Cache-Control", "private, no-store");
  const allowlist = c.env.REVIEWER_EMAIL_ALLOWLIST?.trim().toLowerCase();
  const guest = c.get("guest");
  if (allowlist && guest.account) {
    const email = await c.env.DB.prepare("SELECT verified_email FROM google_accounts WHERE guest_id = ?")
      .bind(guest.id).first("verified_email");
    if (typeof email === "string" && allowlist.split(/[\s,]+/).includes(email)) return next();
  }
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
reviewRoutes.get("/api/review/decks", async (c) => c.json({ decks: await readQueue(c.env.DB) }));

reviewRoutes.get(`/api/review/decks${detailRoute}`, async (c) => {
  const { arxivId, paperVersion } = c.req.param();
  const detail = await readReviewDeck(c.env.DB, arxivId, paperVersion);
  return detail ? c.json(detail) : c.json({ error: "Deck not found." }, 404);
});

reviewRoutes.post(`/api/review/decks${detailRoute}/approve`, requireReviewOrigin, async (c) => {
  const { arxivId, paperVersion } = c.req.param();
  const approval = await approveDeck(c.env.DB, arxivId, paperVersion, c.get("guest").id);
  if (approval) return c.json({ state: "published", approval });
  const detail = await readReviewDeck(c.env.DB, arxivId, paperVersion);
  return detail ? c.json({ error: "Deck is no longer awaiting approval." }, 409) : c.json({ error: "Deck not found." }, 404);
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
    if (result.status === 200) return c.redirect(url, 303);
    if (result.status === 404) return c.notFound();
    return page(c, decision.title, html`
      <h1>${decision.title}</h1>
      <p role="alert">${result.error}</p>
      <p><a href="${url}">Back to the deck preview</a></p>
    `, { status: 400 });
  });
}

reviewRoutes.get("/review", async (c) => {
  const decks = await readQueue(c.env.DB);
  return page(c, "Review queue", html`
    <h1>Review queue</h1>
    ${decks.length ? html`<ol aria-label="Decks awaiting approval">
      ${decks.map((deck) => html`<li>
        <a href="${reviewPath(deck)}">${deck.title}</a>
        <p>${deck.arxivId}v${deck.paperVersion} · ${deck.returnedAt ? "Returned" : "Submitted"}
          <time datetime="${deck.returnedAt ?? deck.submittedAt}">${(deck.returnedAt ?? deck.submittedAt).slice(0, 10)}</time></p>
      </li>`)}
    </ol>` : html`<p>No decks awaiting approval.</p>`}
    <p><a href="/review/decks">Browse reviewed decks</a></p>
    <p><a href="/review/comments">Reported comments</a></p>
  `);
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

reviewRoutes.get(`/review${detailRoute}`, async (c) => {
  const { arxivId, paperVersion } = c.req.param();
  const detail = await readReviewDeck(c.env.DB, arxivId, paperVersion);
  if (!detail) return c.notFound();
  const { paper, deck } = detail;
  const status = detail.state === "published" && !detail.isPublic
    ? "Deck superseded." : deckStatus[detail.state] ?? "Deck awaiting submission.";
  return page(c, paper.title, html`
    <article class="review-detail">
      <p><a href="/review">Back to the review queue</a></p>
      <h1>${paper.title}</h1>
      ${detail.state === "in_review" || detail.returnedForReview ? html`<form method="post" action="${reviewPath(paper)}/approve">
        <button type="submit" class="button-primary">${detail.returnedForReview ? "Keep published" : "Approve and publish"}</button>
      </form>` : html`<p role="status"><span>${status}</span></p>`}
      ${decisionForms(reviewPath(paper), detail.state, detail.isPublic)}
      <div class="review-columns">
        <section aria-labelledby="review-deck">
          <h2 id="review-deck">Deck preview</h2>
          <p>${deck.summary}</p>
          ${renderDeck({ ...paper, likeCount: 0 }, deck,
            { preview: true, initialSlide: Number(c.req.query("slide")) })}
          ${detail.state === "in_review" ? html`<details>
            <summary>Edit a slide</summary>
            <ol>${deck.slides.map(({ number }) => html`<li>
              <a href="${reviewPath(paper)}/slides/${number}/edit">Edit slide ${number}</a>
            </li>`)}</ol>
          </details>` : ""}
        </section>
        <section aria-labelledby="review-source">
          <h2 id="review-source">Paper source</h2>
          <p><a href="${paper.sourceUrl}">Read on arXiv</a></p>
          <h3>Abstract</h3>
          <p>${paper.abstract ?? "Abstract unavailable."}</p>
          <h3 id="review-evidence">Number evidence</h3>
          ${renderEvidence(detail)}
          ${renderReviewFlags(detail.flags, reviewPath(paper))}
        </section>
      </div>
      ${renderReviewHistory(detail.history)}
    </article>
  `, { head: html`${carouselAssets}<link rel="stylesheet" href="/review.css">` });
});

reviewRoutes.post(`/review${detailRoute}/approve`, requireReviewOrigin, async (c) => {
  const { arxivId, paperVersion } = c.req.param();
  await approveDeck(c.env.DB, arxivId, paperVersion, c.get("guest").id);
  return c.redirect(`/review/${encodeURIComponent(arxivId)}/${encodeURIComponent(paperVersion)}`, 303);
});
