import { Hono } from "hono";
import { html } from "hono/html";
import { commentsLabel } from "./post-text.js";
import { commentReportRoutes, reportCommentButton, reportCommentSheet } from "./comment-reports.js";
import { protectGuestWrite } from "./protection.js";
import { readerSheet, sheetIcon } from "./reader-sheets.js";
import { countUsageWrite } from "./usage-figures.js";

/** @typedef {import("./identity.js").GuestEnv} GuestEnv */
/** @typedef {GuestEnv["Bindings"]["DB"]} Database */
/**
 * @typedef {{ id: string, body: string, displayName: string | null, slideIndex: number | null,
 *   parentId: string | null, deleted: boolean, mine: boolean, likes: number, likedByMe: boolean,
 *   createdAt: string }} Comment
 * @typedef {{ likes: number, likedByMe: number }} CommentLikeRow
 * @typedef {Omit<Comment, "id" | "deleted" | "mine" | "likedByMe" | "createdAt">
 *   & { id: string | null, deleted: number, mine: number, likedByMe: number, slideCount: number, createdAt: string | null }} CommentRow
 * @typedef {{ comments: Comment[], slideCount: number }} Discussion
 */

export const commentCount = "(SELECT COUNT(*) FROM comments WHERE arxiv_id = deck.arxiv_id AND deleted_at IS NULL)";
export const commentDeletionFields = "deleted_at = current_timestamp, body = '', slide_index = NULL";
const commentLikeCount = "(SELECT COUNT(*) FROM comment_likes WHERE comment_id = comment.id)";
const commentLikedByGuest = "EXISTS (SELECT 1 FROM comment_likes WHERE comment_id = comment.id AND guest_id = ?)";
const liveComment = `
  FROM comments AS comment JOIN published_decks AS deck ON deck.arxiv_id = comment.arxiv_id
  WHERE comment.id = ? AND comment.deleted_at IS NULL
`;

/** @type {Hono<GuestEnv>} */
export const commentsRoutes = new Hono();
commentsRoutes.route("/", commentReportRoutes);

/** @param {Database} db @param {string} arxivId @param {string} guestId */
export async function readDiscussion(db, arxivId, guestId) {
  /** @type {import("@cloudflare/workers-types").D1Result<CommentRow>} */
  const { results } = await db.prepare(`
    SELECT json_array_length(deck.content, '$.slides') AS slideCount,
           comment.id, comment.body, comment.slide_index AS slideIndex,
           comment.parent_id AS parentId, guest.display_name AS displayName, comment.created_at AS createdAt,
           comment.deleted_at IS NOT NULL AS deleted,
           comment.deleted_at IS NULL AND comment.guest_id = ? AS mine,
           CASE WHEN comment.deleted_at IS NULL THEN ${commentLikeCount} ELSE 0 END AS likes,
           comment.deleted_at IS NULL AND ${commentLikedByGuest} AS likedByMe
    FROM published_decks AS deck
    LEFT JOIN comments AS comment ON comment.arxiv_id = deck.arxiv_id
      AND (comment.deleted_at IS NULL OR comment.guest_id IS NULL OR EXISTS (
        SELECT 1 FROM comments AS reply WHERE reply.parent_id = comment.id
          AND (reply.deleted_at IS NULL OR reply.guest_id IS NULL)
      ))
    LEFT JOIN guests AS guest ON guest.id = comment.guest_id AND comment.deleted_at IS NULL
    WHERE deck.arxiv_id = ?
    ORDER BY comment.created_at, comment.id
  `).bind(guestId, guestId, arxivId).all();
  const [first] = results;
  if (!first) return null;
  const comments = results.flatMap(({ id, body, displayName, slideIndex, parentId, deleted, mine, likes, likedByMe, createdAt }) =>
    id === null || createdAt === null ? [] : [{
      id, body, displayName, slideIndex, parentId, createdAt, deleted: deleted === 1, mine: mine === 1,
      likes, likedByMe: likedByMe === 1,
    }],
  );
  return { comments, slideCount: first.slideCount };
}

commentsRoutes.get("/api/papers/:arxivId/comments", async (c) => {
  c.header("Cache-Control", "private, no-store");
  const discussion = await readDiscussion(c.env.DB, c.req.param("arxivId"), c.get("guest").id);
  if (!discussion) return c.json({ error: "Paper not found." }, 404);
  return c.json({
    comments: discussion.comments.map(({ id, body, displayName, slideIndex, parentId, deleted, mine, likes, likedByMe }) =>
      ({ id, body, displayName, slideIndex, parentId, deleted, mine, likes, likedByMe })),
  });
});

const commentMaxLength = 1_000;

/** @param {import("hono").Context<GuestEnv>} c @param {string} arxivId @param {object} result @param {200 | 201} status */
async function commentWriteResponse(c, arxivId, result, status) {
  if (c.req.header("Accept") !== "text/html") return c.json(result, status);
  const discussion = await readDiscussion(c.env.DB, arxivId, c.get("guest").id);
  const thread = discussion ? renderCommentList(discussion, arxivId) : html`<p>Comments unavailable.</p>`;
  return c.html(thread, status);
}

commentsRoutes.post("/api/papers/:arxivId/comments", protectGuestWrite("comment-posts", 5), async (c) => {
  const input = await c.req.json().catch(() => null);
  const body = typeof input?.body === "string" ? input.body.trim() : "";
  if (!body || body.length > commentMaxLength) {
    return c.json({ error: `Enter a comment between 1 and ${commentMaxLength} characters.` }, 400);
  }

  const slideIndex = input?.slideIndex ?? null;
  if (slideIndex !== null && (!Number.isSafeInteger(slideIndex) || slideIndex < 1)) {
    return c.json({ error: "Choose a slide in this deck." }, 400);
  }

  const parentId = input?.parentId ?? null;
  if (parentId !== null && (typeof parentId !== "string" || !parentId)) {
    return c.json({ error: "Choose a top-level comment to reply to." }, 400);
  }

  const arxivId = c.req.param("arxivId");
  const guest = c.get("guest");
  const db = c.env.DB;
  const id = globalThis.crypto.randomUUID();
  const createComment = db.prepare(`
    INSERT INTO comments (id, arxiv_id, guest_id, body, slide_index, parent_id)
    SELECT ?, deck.arxiv_id, ?, ?, ?, ? FROM published_decks AS deck
    WHERE deck.arxiv_id = ? AND COALESCE(?, 1) <= json_array_length(deck.content, '$.slides')
      AND (? IS NULL OR EXISTS (
        SELECT 1 FROM comments AS parent
        WHERE parent.id = ? AND parent.arxiv_id = deck.arxiv_id AND parent.parent_id IS NULL
          AND parent.deleted_at IS NULL
      ))
  `).bind(id, guest.id, body, slideIndex, parentId, arxivId, slideIndex, parentId, parentId);
  const [created] = await db.batch([createComment, countUsageWrite(db, "comments")]);
  if (created.meta.changes === 0) {
    const slideCount = await db.prepare(`
      SELECT json_array_length(content, '$.slides') AS slideCount
      FROM published_decks WHERE arxiv_id = ?
    `).bind(arxivId).first("slideCount");
    if (slideCount === null) return c.json({ error: "Paper not found." }, 404);
    return c.json({
      error: (slideIndex ?? 1) > Number(slideCount)
        ? "Choose a slide in this deck." : "Choose a top-level comment to reply to.",
    }, 400);
  }
  const comment = {
    id, body, displayName: guest.displayName, slideIndex, parentId,
    deleted: false, mine: true, likes: 0, likedByMe: false,
  };
  return commentWriteResponse(c, arxivId, comment, 201);
});

commentsRoutes.delete("/api/comments/:id", protectGuestWrite("comment-deletions", 20), async (c) => {
  const db = c.env.DB;
  const id = c.req.param("id");
  const deleted = await db.prepare(`
    UPDATE comments SET ${commentDeletionFields}
    WHERE id = ? AND guest_id = ? AND deleted_at IS NULL
      AND arxiv_id IN (SELECT arxiv_id FROM published_decks)
    RETURNING arxiv_id AS arxivId
  `).bind(id, c.get("guest").id).first("arxivId");
  if (typeof deleted === "string") return commentWriteResponse(c, deleted, { deleted: true }, 200);

  const visible = await db.prepare(`SELECT 1 ${liveComment}`).bind(id).first();
  return visible ? c.json({ error: "You can only delete your own comments." }, 403)
    : c.json({ error: "Comment not found." }, 404);
});

commentsRoutes.on(["PUT", "DELETE"], "/api/comments/:id/like", protectGuestWrite("comment-likes", 20), async (c) => {
  const db = c.env.DB;
  const id = c.req.param("id");
  const guestId = c.get("guest").id;
  const mutation = c.req.method === "PUT" ? db.prepare(`
    INSERT INTO comment_likes (guest_id, comment_id)
    SELECT ?, comment.id ${liveComment}
    ON CONFLICT (comment_id, guest_id) DO NOTHING
  `) : db.prepare(`
    DELETE FROM comment_likes WHERE guest_id = ? AND comment_id IN (SELECT comment.id ${liveComment})
  `);
  const state = db.prepare(`
    SELECT ${commentLikeCount} AS likes, ${commentLikedByGuest} AS likedByMe ${liveComment}
  `);
  const [, result] = await db.batch([mutation.bind(guestId, id), state.bind(guestId, id)]);
  const [row] = /** @type {CommentLikeRow[]} */ (result.results);
  if (!row) return c.json({ error: "Comment not found." }, 404);
  return c.json({ likes: row.likes, likedByMe: row.likedByMe === 1 });
});

/** @param {string} arxivId @param {number} slideCount @param {string} [parentId] */
function commentForm(arxivId, slideCount, parentId) {
  return html`
    <form class="comment-form" action="/api/papers/${encodeURIComponent(arxivId)}/comments" method="post">
      ${parentId ? html`<input type="hidden" name="parentId" value="${parentId}">` : ""}
      <div class="comment-entry">
        <textarea name="body" aria-label="${parentId ? "Reply" : "Comment"}" rows="1" required
          placeholder="${parentId ? "Add a reply" : "Add a comment"}" maxlength="${commentMaxLength}"></textarea>
        <button type="submit" class="button-primary" aria-label="${parentId ? "Post reply" : "Post comment"}" disabled>
          ${parentId ? "Reply" : "Post"}
        </button>
      </div>
      <label class="comment-attachment">Attach to slide
        <select name="slideIndex">
          <option value="">Whole paper</option>
          ${Array.from({ length: slideCount }, (_, i) => html`<option value="${i + 1}">Slide ${i + 1}</option>`)}
        </select>
      </label>
      <p role="alert"></p>
    </form>
  `;
}

const relativeTime = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

/** @param {string} createdAt */
function commentTime(createdAt) {
  const iso = createdAt.replace(" ", "T") + "Z";
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 60_000));
  const text = minutes < 60 ? relativeTime.format(-minutes, "minute")
    : minutes < 1440 ? relativeTime.format(-Math.floor(minutes / 60), "hour")
      : relativeTime.format(-Math.floor(minutes / 1440), "day");
  return html`<time datetime="${iso}">${text}</time>`;
}

/** @param {Comment} comment @param {string} arxivId @param {number} slideCount */
function renderComment({ id, body, displayName, slideIndex, parentId, deleted, mine, likes, likedByMe, createdAt }, arxivId, slideCount) {
  if (deleted) return html`<p>Comment deleted</p>`;
  return html`
    <div class="comment">
      <span class="comment-avatar" aria-hidden="true">${[...(displayName ?? "")][0]?.toUpperCase() ?? ""}</span>
      <div class="comment-copy">
        <div class="comment-meta">
          <strong>${displayName}</strong>
          ${commentTime(createdAt)}
          ${slideIndex ? html`<span class="comment-slide">${slideIndex <= slideCount
            ? html`<a href="/p/${encodeURIComponent(arxivId)}/${slideIndex}">Slide ${slideIndex}</a>`
            : `Slide ${slideIndex} (unavailable)`}</span>` : ""}
        </div>
        <p class="comment-body">${body}</p>
        <div class="comment-actions">
          ${parentId === null ? html`
            <details>
              <summary>Reply</summary>
              ${commentForm(arxivId, slideCount, id)}
            </details>
          ` : ""}
          ${mine ? html`
            <form action="/api/comments/${id}" method="post" data-method="DELETE">
              <button type="submit" disabled>Delete</button>
              <p role="alert"></p>
            </form>
          ` : ""}
          ${reportCommentButton(id)}
        </div>
      </div>
      <form action="/api/comments/${id}/like" method="post" data-comment-like>
        <button type="submit" disabled aria-label="Like comment" aria-pressed="${String(likedByMe)}"
          aria-description="${likes} ${likes === 1 ? "like" : "likes"}">
          ${sheetIcon("heart")}
          <span data-comment-likes aria-live="polite">${likes}</span>
        </button>
        <p role="alert"></p>
      </form>
    </div>
  `;
}

/** @param {Discussion} discussion @param {string} arxivId */
function renderCommentList({ comments, slideCount }, arxivId) {
  if (!comments.length) return html`<p data-comment-count="0">No comments yet.</p>`;

  /** @type {Map<string, Comment[]>} */
  const replies = new Map();
  for (const comment of comments) {
    if (comment.parentId === null) continue;
    const group = replies.get(comment.parentId) ?? [];
    group.push(comment);
    replies.set(comment.parentId, group);
  }

  return html`
    <ul aria-label="Comment thread" data-comment-count="${comments.filter(({ deleted }) => !deleted).length}">
      ${comments.filter((comment) => comment.parentId === null).map((comment) => {
        const children = replies.get(comment.id);
        return html`
          <li>
            ${renderComment(comment, arxivId, slideCount)}
            ${children ? html`
              <ul aria-label="Replies">
                ${children.map((reply) => html`<li>${renderComment(reply, arxivId, slideCount)}</li>`)}
              </ul>
            ` : ""}
          </li>
        `;
      })}
    </ul>
  `;
}

export const commentAssets = html`
  <link rel="stylesheet" href="/comments.css">
  <script type="module" src="/comments.js"></script>
`;

/** @param {Discussion} discussion @param {string} arxivId @param {string} displayName */
export function renderComments(discussion, arxivId, displayName) {
  const count = discussion.comments.filter(({ deleted }) => !deleted).length;
  const list = renderCommentList(discussion, arxivId);
  return html`
    <div id="comments">
      <button type="button" data-comment-summary data-show-sheet="comments-sheet" aria-haspopup="dialog">
        ${commentsLabel(count)}
      </button>
      ${readerSheet("comments-sheet", `Comments (${count})`, html`
        <div data-comment-thread>${list}</div>
        <div class="comment-composer">
          ${commentForm(arxivId, discussion.slideCount)}
          <p><span>Posting as ${displayName}</span> · <a href="/settings#display-name">Change your name</a></p>
        </div>
      `)}
      ${reportCommentSheet()}
      <noscript>
        <section aria-labelledby="comments-heading">
          <h2 id="comments-heading">Comments</h2>
          ${list}
        </section>
      </noscript>
    </div>
  `;
}
