import { Hono } from "hono";
import { html } from "hono/html";
import { protectGuestWrite } from "./protection.js";
import { readerSheet, sheetRow } from "./reader-sheets.js";

const reportSheetId = "report-comment-sheet";
const reasonMaxLength = 500;

/** @type {Hono<import("./identity.js").GuestEnv>} */
export const commentReportRoutes = new Hono();

commentReportRoutes.post("/api/comments/:id/report", protectGuestWrite("comment-reports", 5), async (c) => {
  const input = await c.req.json().catch(() => null);
  const reason = typeof input?.reason === "string" ? input.reason.trim() : "";
  if (!reason || reason.length > reasonMaxLength) {
    return c.json({ error: `Enter a reason between 1 and ${reasonMaxLength} characters.` }, 400);
  }

  const id = c.req.param("id");
  const db = c.env.DB;
  const liveComment = `FROM comments AS comment JOIN published_decks AS deck ON deck.arxiv_id = comment.arxiv_id
    WHERE comment.id = ? AND comment.deleted_at IS NULL`;
  const [saved, visible] = await db.batch([
    db.prepare(`
      INSERT INTO comment_reports (comment_id, guest_id, paper_version, reason)
      SELECT comment.id, ?, deck.paper_version, ? ${liveComment}
      ON CONFLICT (comment_id, guest_id) DO NOTHING
    `).bind(c.get("guest").id, reason, id),
    db.prepare(`SELECT 1 ${liveComment}`).bind(id),
  ]);
  if (!visible.results.length) return c.json({ error: "Comment not found." }, 404);
  return c.json({ reported: true }, saved.meta.changes ? 201 : 200);
});

/** @param {string} id */
export function reportCommentButton(id) {
  return html`<button type="button" aria-haspopup="dialog" data-show-sheet="${reportSheetId}"
    data-report-comment="/api/comments/${encodeURIComponent(id)}/report">Report comment</button>`;
}

export function reportCommentSheet() {
  return readerSheet(reportSheetId, "Report comment", html`
    <form method="post" data-comment-report>
      <label>Reason<br><textarea name="reason" rows="3" maxlength="${reasonMaxLength}" required></textarea></label>
      <button type="submit" class="sheet-row">${sheetRow("check", "Send report")}</button>
      <p class="sheet-note" role="alert"></p>
    </form>
    <p class="sheet-note" role="status" tabindex="-1"></p>
  `);
}
