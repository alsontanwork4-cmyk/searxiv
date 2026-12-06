import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { html } from "hono/html";
import { carouselAssets, renderDeck } from "./deck.js";
import { markFlagsReviewed, readDeckFlags, renderReviewFlags } from "./flags.js";
import { page } from "./reader-shell.js";

/** @typedef {import("./identity.js").GuestEnv & { Bindings: { REVIEWER_EMAIL_ALLOWLIST?: string } }} ReviewEnv */
/** @typedef {{ arxivId: string, paperVersion: number, title: string, submittedAt: string, returnedAt: string | null }} QueueEntry */
/** @typedef {{ path: string, value?: string, status?: "supported" | "suspicious", passage: string | null }} Evidence */
/** @typedef {import("./deck.js").Deck} Deck */
/** @typedef {{ arxivId: string, paperVersion: number, title: string, abstract: string | null,
 * sourceUrl: string }} ReviewPaper */
/** @typedef {{ reviewerId: string, approvedAt: string }} Approval */
/** @typedef {{ paper: ReviewPaper, deck: Deck, evidence: Evidence[], state: "in_review" | "published",
 * approval: Approval | null, flags: import("./flags.js").SlideFlag[] }} ReviewDetail */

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

/** @param {ReviewEnv["Bindings"]["DB"]} db */
async function readQueue(db) {
  const { results } = await db.prepare(`
    SELECT arxiv_id AS arxivId, paper_version AS paperVersion,
           json_extract(content, '$.slides[0].originalTitle') AS title,
           strftime('%Y-%m-%dT%H:%M:%SZ', submitted_at) AS submittedAt,
           strftime('%Y-%m-%dT%H:%M:%SZ', flagged_at) AS returnedAt
    FROM decks
    WHERE state = 'in_review' OR (state = 'published' AND flagged_at IS NOT NULL)
    ORDER BY coalesce(flagged_at, submitted_at), rowid
  `).all();
  return /** @type {QueueEntry[]} */ (results);
}

/** @param {ReviewEnv["Bindings"]["DB"]} db @param {string} arxivId @param {string} version */
async function readReviewDeck(db, arxivId, version) {
  const paperVersion = deckVersion(version);
  if (paperVersion === null) return null;
  /** @type {{ content: string, evidence: string, abstract: string | null, state: ReviewDetail["state"],
   * reviewerId: string | null, approvedAt: string | null } | null} */
  const row = await db.prepare(`
    SELECT deck.content, deck.evidence,
           CASE WHEN deck.flagged_at IS NOT NULL THEN 'in_review' ELSE deck.state END AS state,
           metadata.abstract,
           approval.reviewer_id AS reviewerId, approval.acted_at AS approvedAt
    FROM decks AS deck
    LEFT JOIN paper_metadata AS metadata
      ON metadata.arxiv_id = deck.arxiv_id AND metadata.paper_version = deck.paper_version
    LEFT JOIN review_actions AS approval ON approval.id = (
      SELECT max(id) FROM review_actions
      WHERE arxiv_id = deck.arxiv_id AND paper_version = deck.paper_version AND action_type = 'approved'
    )
    WHERE deck.arxiv_id = ? AND deck.paper_version = ?
      AND (deck.state = 'in_review' OR
           (deck.state = 'published' AND (approval.id IS NOT NULL OR deck.flagged_at IS NOT NULL)))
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
    deck, evidence, state: row.state,
    approval: row.reviewerId && row.approvedAt ? { reviewerId: row.reviewerId, approvedAt: row.approvedAt } : null,
    flags: await readDeckFlags(db, arxivId, paperVersion),
  };
}

/** @param {ReviewEnv["Bindings"]["DB"]} db @param {string} arxivId @param {string} version @param {string} reviewerId */
async function approveDeck(db, arxivId, version, reviewerId) {
  const paperVersion = deckVersion(version);
  if (paperVersion === null) return null;
  // Record exactly the transition made by the preceding statement in this transaction.
  const [, recorded] = await db.batch([
    db.prepare(`
      UPDATE decks SET state = 'published', flagged_at = NULL
      WHERE arxiv_id = ? AND paper_version = ?
        AND (state = 'in_review' OR (state = 'published' AND flagged_at IS NOT NULL))
    `).bind(arxivId, paperVersion),
    db.prepare(`
      INSERT INTO review_actions (arxiv_id, paper_version, reviewer_id, action_type)
      SELECT ?, ?, ?, 'approved' WHERE changes() = 1
      RETURNING reviewer_id AS reviewerId, acted_at AS approvedAt
    `).bind(arxivId, paperVersion, reviewerId),
    markFlagsReviewed(db, arxivId, paperVersion),
  ]);
  return /** @type {Approval | undefined} */ (recorded.results[0]) ?? null;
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
const requireApprovalOrigin = createMiddleware(async (c, next) => {
  const origin = c.req.header("Origin");
  const foreignOrigin = origin && origin !== "null" && origin !== new globalThis.URL(c.req.url).origin;
  if (c.req.header("Sec-Fetch-Site") !== "same-origin" || foreignOrigin) {
    return c.json({ error: "Open searxiv to approve a deck." }, 403);
  }
  await next();
});

/** @type {Hono<ReviewEnv>} */
export const reviewRoutes = new Hono();

reviewRoutes.use("/review/*", requireReviewer);
reviewRoutes.use("/api/review/*", requireReviewer);
reviewRoutes.get("/api/review/decks", async (c) => c.json({ decks: await readQueue(c.env.DB) }));

reviewRoutes.get(`/api/review/decks${detailRoute}`, async (c) => {
  const { arxivId, paperVersion } = c.req.param();
  const detail = await readReviewDeck(c.env.DB, arxivId, paperVersion);
  return detail ? c.json(detail) : c.json({ error: "Deck not found." }, 404);
});

reviewRoutes.post(`/api/review/decks${detailRoute}/approve`, requireApprovalOrigin, async (c) => {
  const { arxivId, paperVersion } = c.req.param();
  const approval = await approveDeck(c.env.DB, arxivId, paperVersion, c.get("guest").id);
  if (approval) return c.json({ state: "published", approval });
  const detail = await readReviewDeck(c.env.DB, arxivId, paperVersion);
  return detail ? c.json({ error: "Deck is no longer awaiting approval." }, 409) : c.json({ error: "Deck not found." }, 404);
});

reviewRoutes.get("/review", async (c) => {
  const decks = await readQueue(c.env.DB);
  return page(c, "Review queue", html`
    <h1>Review queue</h1>
    ${decks.length ? html`<ol aria-label="Decks awaiting approval">
      ${decks.map((deck) => {
        const queuedAt = deck.returnedAt ?? deck.submittedAt;
        return html`<li>
          <a href="${reviewPath(deck)}">${deck.title}</a>
          <p>${deck.arxivId}v${deck.paperVersion} · ${deck.returnedAt ? "Flagged" : "Submitted"}
            <time datetime="${queuedAt}">${queuedAt.slice(0, 10)}</time></p>
        </li>`;
      })}
    </ol>` : html`<p>No decks awaiting approval.</p>`}
  `);
});

reviewRoutes.get(`/review${detailRoute}`, async (c) => {
  const { arxivId, paperVersion } = c.req.param();
  const detail = await readReviewDeck(c.env.DB, arxivId, paperVersion);
  if (!detail) return c.notFound();
  const { paper, deck } = detail;
  return page(c, paper.title, html`
    <article class="review-detail">
      <p><a href="/review">Back to the review queue</a></p>
      <h1>${paper.title}</h1>
      ${detail.state === "in_review" ? html`<form method="post" action="${reviewPath(paper)}/approve">
        <button type="submit" class="button-primary">Approve and publish</button>
      </form>` : html`<p role="status"><span>Deck published.</span></p>`}
      <div class="review-columns">
        <section aria-labelledby="review-deck">
          <h2 id="review-deck">Deck preview</h2>
          <p>${deck.summary}</p>
          ${renderDeck({ ...paper, likeCount: 0 }, deck,
            { preview: true, initialSlide: Number(c.req.query("slide")) })}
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
    </article>
  `, { head: html`${carouselAssets}<link rel="stylesheet" href="/review.css">` });
});

reviewRoutes.post(`/review${detailRoute}/approve`, requireApprovalOrigin, async (c) => {
  const { arxivId, paperVersion } = c.req.param();
  await approveDeck(c.env.DB, arxivId, paperVersion, c.get("guest").id);
  return c.redirect(`/review/${encodeURIComponent(arxivId)}/${encodeURIComponent(paperVersion)}`, 303);
});
