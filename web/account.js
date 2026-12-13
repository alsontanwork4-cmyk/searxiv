import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { randomToken, sha256 } from "./google-oauth.js";
import { saveAfterSignIn } from "./reading-list.js";
import { deviceTheme } from "./theme.js";

/** @typedef {import("./identity.js").GuestEnv} GuestEnv */

const sessionCookie = "__Host-searxiv-session";
const sessionLifetime = 30 * 24 * 60 * 60;
const sessionOptions = /** @type {const} */ ({ httpOnly: true, secure: true, sameSite: "Lax", path: "/" });

/** @template {GuestEnv} T @param {import("hono").Context<T>} c */
export function readSessionToken(c) {
  const token = getCookie(c, sessionCookie);
  return token && /^[\w-]{43}$/.test(token) ? token : null;
}

/** @template {GuestEnv} T @param {import("hono").Context<T>} c @returns {Promise<import("./identity.js").Guest | null>} */
export async function findAccount(c) {
  const token = readSessionToken(c);
  return token ? c.env.DB.prepare(`
    SELECT guests.id, display_name AS displayName, default_tab AS defaultTab,
           default_sort AS defaultSort, hide_read AS hideRead, google_accounts.theme
    FROM account_sessions
    JOIN google_accounts ON google_accounts.guest_id = account_sessions.guest_id
    JOIN guests ON guests.id = account_sessions.guest_id
    WHERE token_hash = ? AND expires_at > unixepoch()
  `).bind(await sha256(token)).first() : null;
}

/** @param {import("hono").Context<GuestEnv>} c */
export function clearAccountSessionCookie(c) {
  deleteCookie(c, sessionCookie, sessionOptions);
}

/** @param {import("hono").Context<GuestEnv>} c */
export async function closeAccountSession(c) {
  const token = readSessionToken(c);
  if (token) {
    await c.env.DB.prepare("DELETE FROM account_sessions WHERE token_hash = ?").bind(await sha256(token)).run();
  }
  clearAccountSessionCookie(c);
}

/**
 * @param {GuestEnv["Bindings"]["DB"]} db
 * @param {string} subject
 * @param {string} rotatedGuestToken
 */
function mergeGuestActivity(db, subject, rotatedGuestToken) {
  const account = "(SELECT guest_id FROM google_accounts WHERE google_subject = ?1)";
  const guest = "(SELECT id FROM guests WHERE cookie_token = ?2)";
  const incoming = `WHERE guest_id = ${guest} AND guest_id <> ${account}`;

  return [
    `INSERT INTO likes (guest_id, arxiv_id, liked_at)
     SELECT ${account}, arxiv_id, liked_at FROM likes ${incoming}
     ON CONFLICT (guest_id, arxiv_id) DO UPDATE SET liked_at = max(likes.liked_at, excluded.liked_at)`,
    `INSERT INTO paper_likes (guest_id, arxiv_id, created_at)
     SELECT ${account}, arxiv_id, created_at FROM paper_likes ${incoming}
     ON CONFLICT (guest_id, arxiv_id) DO UPDATE SET created_at = max(paper_likes.created_at, excluded.created_at)`,
    `UPDATE comments SET guest_id = ${account} ${incoming}`,
    `INSERT INTO comment_likes (comment_id, guest_id)
     SELECT comment_id, ${account} FROM comment_likes ${incoming}
     ON CONFLICT (comment_id, guest_id) DO NOTHING`,
    `INSERT INTO comment_reports (comment_id, guest_id, paper_version, reason, reported_at, dismissed)
     SELECT comment_id, ${account}, paper_version, reason, reported_at, dismissed FROM comment_reports ${incoming}
     ON CONFLICT (comment_id, guest_id) DO NOTHING`,
    `UPDATE OR IGNORE slide_flags SET guest_id = ${account} ${incoming}`,
    `INSERT INTO reading_progress (guest_id, arxiv_id, furthest_slide, finished, last_seen_at, last_read_at)
     SELECT ${account}, arxiv_id, furthest_slide, finished, last_seen_at, last_read_at
     FROM reading_progress ${incoming}
     ON CONFLICT (guest_id, arxiv_id) DO UPDATE SET
       furthest_slide = max(reading_progress.furthest_slide, excluded.furthest_slide),
       finished = max(reading_progress.finished, excluded.finished),
       last_seen_at = max(reading_progress.last_seen_at, excluded.last_seen_at),
       last_read_at = coalesce(max(reading_progress.last_read_at, excluded.last_read_at),
                               reading_progress.last_read_at, excluded.last_read_at)`,
    `INSERT INTO topic_preferences (guest_id, topic, state)
     SELECT ${account}, topic, state FROM topic_preferences ${incoming}
     ON CONFLICT (guest_id, topic) DO NOTHING`,
    `INSERT INTO paper_hides (guest_id, arxiv_id)
     SELECT ${account}, arxiv_id FROM paper_hides ${incoming}
     ON CONFLICT (guest_id, arxiv_id) DO NOTHING`,
    `DELETE FROM likes ${incoming}`,
    `DELETE FROM comment_likes ${incoming}`,
    `DELETE FROM guests WHERE id = ${guest} AND id <> ${account}`,
  ].map((sql) => db.prepare(sql).bind(subject, rotatedGuestToken));
}

/**
 * @param {import("hono").Context<GuestEnv>} c
 * @param {string} guestId
 * @param {string} guestToken
 * @param {import("./google-oauth.js").GoogleIdentity} identity
 * @param {string | null} [savePaper]
 */
export async function openAccount(c, guestId, guestToken, { subject, verifiedEmail }, savePaper = null) {
  const db = c.env.DB;
  const token = randomToken();
  const rotatedGuestToken = randomToken();
  // Rotate and claim the guest inside the same transaction as promotion, transfer and session creation.
  const [rotation] = await db.batch([
    db.prepare(`
      UPDATE guests SET cookie_token = ? WHERE id = ? AND cookie_token = ?
      AND NOT EXISTS (SELECT 1 FROM google_accounts WHERE guest_id = guests.id)
    `).bind(rotatedGuestToken, guestId, guestToken),
    db.prepare(`
      INSERT INTO google_accounts (google_subject, guest_id, theme, verified_email)
      SELECT ?, id, ?, ? FROM guests WHERE cookie_token = ?
      ON CONFLICT (google_subject) DO UPDATE SET verified_email = excluded.verified_email
    `).bind(subject, deviceTheme(c), verifiedEmail, rotatedGuestToken),
    db.prepare(`
      INSERT INTO account_sessions (token_hash, guest_id, expires_at)
      SELECT ?, guest_id, unixepoch() + ? FROM google_accounts WHERE google_subject = ?
      AND EXISTS (SELECT 1 FROM guests WHERE cookie_token = ?)
    `).bind(await sha256(token), sessionLifetime, subject, rotatedGuestToken),
    ...(savePaper ? [saveAfterSignIn(db, savePaper, subject, rotatedGuestToken)] : []),
    ...mergeGuestActivity(db, subject, rotatedGuestToken),
  ]);
  if (!rotation.meta.changes) return false;
  setCookie(c, sessionCookie, token, { ...sessionOptions, maxAge: sessionLifetime });
  return true;
}
