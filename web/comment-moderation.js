import { Hono } from "hono";
import { html } from "hono/html";
import { commentDeletionFields } from "./comments.js";
import { page } from "./reader-shell.js";
import { recordDeckAction } from "./review-actions.js";

/** @typedef {import("./review.js").ReviewEnv} ReviewEnv */
/** @typedef {ReviewEnv["Bindings"]["DB"]} Database */
/** @typedef {{ reason: string, reportedAt: string }} Report */
/** @typedef {{ id: string, body: string, displayName: string, createdAt: string, slideIndex: number | null,
 *   arxivId: string, paperVersion: number, title: string, parentId: string | null, parentBody: string | null,
 *   parentDisplayName: string | null, reportCount: number, reports: Report[] }} ReportedComment */

const queuePath = "/review/comments";
const decisions = { remove: "comment_removed", dismiss: "comment_reports_dismissed" };

// Mounted behind the reviewer's allowlist in review.js.
/** @type {Hono<ReviewEnv>} */
export const commentModerationRoutes = new Hono();

/** @param {Database} db */
async function readReportedComments(db) {
  const { results } = await db.prepare(`
    WITH pending AS (
      SELECT comment_id, min(paper_version) AS paper_version, min(reported_at) AS first_reported_at,
             count(*) AS report_count,
             json_group_array(json_object('reason', reason, 'reportedAt', reported_at)
               ORDER BY reported_at, rowid) AS reports
      FROM comment_reports WHERE dismissed = 0 GROUP BY comment_id
    )
    SELECT comment.id, comment.body, guest.display_name AS displayName, comment.slide_index AS slideIndex,
           strftime('%Y-%m-%dT%H:%M:%SZ', comment.created_at) AS createdAt,
           comment.arxiv_id AS arxivId, pending.paper_version AS paperVersion,
           json_extract(deck.content, '$.slides[0].originalTitle') AS title,
           parent.id AS parentId, parent.body AS parentBody, parent_author.display_name AS parentDisplayName,
           pending.report_count AS reportCount, pending.reports
    FROM pending
    JOIN comments AS comment ON comment.id = pending.comment_id
    JOIN decks AS deck ON deck.arxiv_id = comment.arxiv_id AND deck.paper_version = pending.paper_version
    JOIN guests AS guest ON guest.id = comment.guest_id
    LEFT JOIN comments AS parent ON parent.id = comment.parent_id
    LEFT JOIN guests AS parent_author ON parent_author.id = parent.guest_id AND parent.deleted_at IS NULL
    WHERE comment.deleted_at IS NULL
    ORDER BY pending.first_reported_at, comment.id
  `).all();
  return /** @type {(Omit<ReportedComment, "reports"> & { reports: string })[]} */ (results)
    .map(({ reports, ...comment }) => ({ ...comment, reports: /** @type {Report[]} */ (JSON.parse(reports)) }));
}

commentModerationRoutes.get(`/api${queuePath}`, async (c) => c.json({ comments: await readReportedComments(c.env.DB) }));

/** @param {Database} db @param {string} id @param {string} reviewerId @param {keyof typeof decisions} decision */
async function decideComment(db, id, reviewerId, decision) {
  /** @type {{arxivId: string, paperVersion: number | null} | null} */
  const deck = await db.prepare(`
    SELECT comment.arxiv_id AS arxivId, min(report.paper_version) AS paperVersion
    FROM comments AS comment
    LEFT JOIN comment_reports AS report ON report.comment_id = comment.id AND report.dismissed = 0
    WHERE comment.id = ? GROUP BY comment.id
  `).bind(id).first();
  if (!deck) return { status: /** @type {const} */ (404), error: "Comment not found." };
  const { arxivId, paperVersion } = deck;
  if (paperVersion !== null) {
    const pending = "SELECT 1 FROM comment_reports WHERE comment_id = ? AND paper_version = ? AND dismissed = 0";
    const change = decision === "remove" ? db.prepare(`
      UPDATE comments SET ${commentDeletionFields}
      WHERE id = ? AND deleted_at IS NULL AND EXISTS (${pending})
    `).bind(id, id, paperVersion) : db.prepare(`
      UPDATE comment_reports SET dismissed = 1
      WHERE comment_id = ? AND dismissed = 0 AND EXISTS (${pending})
        AND EXISTS (SELECT 1 FROM comments WHERE id = ? AND deleted_at IS NULL)
    `).bind(id, id, paperVersion, id);
    const action = await recordDeckAction(db, change, { arxivId, paperVersion, commentId: id }, reviewerId, decisions[decision], null);
    if (action) return { status: /** @type {const} */ (200), action };
  }
  return { status: /** @type {const} */ (409), error: "This comment has no pending reports." };
}

for (const decision of /** @type {const} */ (["remove", "dismiss"])) {
  commentModerationRoutes.post(`/api${queuePath}/:id/${decision}`, async (c) => {
    const { status, ...result } = await decideComment(c.env.DB, c.req.param("id"), c.get("guest").id, decision);
    return c.json(result, status);
  });
  commentModerationRoutes.post(`${queuePath}/:id/${decision}`, async (c) => {
    const result = await decideComment(c.env.DB, c.req.param("id"), c.get("guest").id, decision);
    return result.status === 200 ? c.redirect(queuePath, 303) : c.text(result.error, result.status);
  });
}

/** @param {ReportedComment} comment */
function renderReportedComment(comment) {
  const deckPath = `/review/${encodeURIComponent(comment.arxivId)}/${comment.paperVersion}`;
  const commentPath = `${queuePath}/${encodeURIComponent(comment.id)}`;
  const { displayName, createdAt, slideIndex, parentId, parentDisplayName, parentBody, reportCount, reports } = comment;
  return html`<article>
    <h2><a href="${deckPath}">${comment.title}</a></h2>
    <p><strong>${displayName}</strong> · <time datetime="${createdAt}">${createdAt.slice(0, 10)}</time>
      ${slideIndex ? html` · <a href="${deckPath}?slide=${slideIndex}#review-deck">Slide ${slideIndex}</a>` : ""}</p>
    <blockquote>${comment.body}</blockquote>
    ${parentId ? html`<p>${parentDisplayName ? `Reply to ${parentDisplayName}` : "Parent comment"}</p>
      <blockquote>${parentBody || "Comment deleted"}</blockquote>` : ""}
    <h3>${reportCount} ${reportCount === 1 ? "report" : "reports"}</h3>
    <ul>${reports.map(({ reason }) => html`<li>${reason}</li>`)}</ul>
    <form method="post" action="${commentPath}/remove">
      <button type="submit">Remove comment</button>
      <button type="submit" formaction="${commentPath}/dismiss">Dismiss reports</button>
    </form>
  </article>`;
}

commentModerationRoutes.get(queuePath, async (c) => {
  const comments = await readReportedComments(c.env.DB);
  return page(c, "Reported comments", html`
    <p><a href="/review">Back to the review queue</a></p>
    <h1>Reported comments</h1>
    ${comments.length ? html`<ol>${comments.map((comment) => html`<li>${renderReportedComment(comment)}</li>`)}</ol>`
      : html`<p>No comments awaiting moderation.</p>`}
  `);
});
