import { Hono } from "hono";
import { html } from "hono/html";
import { clearAccountSessionCookie, readSessionToken } from "./account.js";
import { sha256 } from "./google-oauth.js";
import { clearGuestCookie } from "./identity.js";
import { clearDeviceTheme } from "./theme.js";

/** @typedef {import("./identity.js").GuestEnv} GuestEnv */

export const accountDeletionAssets = html`
  <link rel="stylesheet" href="/account-deletion.css">
  <script type="module" src="/account-deletion.js"></script>
`;

/** @param {string} session */
function confirmationFor(session) {
  // Use a different digest from the one stored as the session's lookup key.
  return sha256(`delete-account:${session}`);
}

/** @param {import("hono").Context<GuestEnv>} c */
export async function accountDeletionControl(c) {
  const session = readSessionToken(c);
  if (!c.get("guest").account || !session) return "";
  return html`
    <p><button type="button" class="account-delete-button" data-open-account-deletion aria-haspopup="dialog" hidden>
      Delete account
    </button></p>
    <dialog id="account-deletion" aria-labelledby="account-deletion-title" aria-describedby="account-deletion-message">
      <h2 id="account-deletion-title">Delete account?</h2>
      <p id="account-deletion-message">Your account and activity will be permanently deleted.
        Your comments will be shown as deleted. You will return as a guest.</p>
      <form action="/api/me" method="post" data-confirm-account-deletion>
        <input type="hidden" name="confirmation" value="${await confirmationFor(session)}">
        <button type="submit" formmethod="dialog" autofocus>Cancel</button>
        <button type="submit" class="account-delete-button">Permanently delete account</button>
        <p role="alert"></p>
      </form>
    </dialog>
  `;
}

/** @type {Hono<GuestEnv>} */
export const accountDeletionRoutes = new Hono();

accountDeletionRoutes.delete("/", async (c) => {
  c.header("Cache-Control", "private, no-store");
  if (c.req.header("Sec-Fetch-Site") !== "same-origin" ||
      c.req.header("Origin") !== new globalThis.URL(c.req.url).origin) {
    return c.json({ error: "Open Settings on searxiv to delete your account." }, 403);
  }
  const session = readSessionToken(c);
  if (!session) return c.json({ error: "Sign in to delete your account." }, 401);

  const contentType = c.req.header("Content-Type")?.split(";")[0].trim().toLowerCase();
  if (contentType !== "application/json") return c.json({ error: "Expected JSON." }, 415);
  const { confirmation } = await c.req.json().catch(() => null) ?? {};
  const subtle = /** @type {import("@cloudflare/workers-types").SubtleCrypto} */ (globalThis.crypto.subtle);
  const encoder = new globalThis.TextEncoder();
  if (typeof confirmation !== "string" || !/^[\w-]{43}$/.test(confirmation) ||
      !subtle.timingSafeEqual(encoder.encode(confirmation), encoder.encode(await confirmationFor(session)))) {
    return c.json({ error: "Confirm deletion in Settings." }, 403);
  }

  const deleted = await c.env.DB.prepare(`
    DELETE FROM guests WHERE id = (
      SELECT guest_id FROM account_sessions WHERE token_hash = ? AND expires_at > unixepoch()
    )
  `).bind(await sha256(session)).run();
  if (!deleted.meta.changes) return c.json({ error: "Sign in to delete your account." }, 401);

  clearAccountSessionCookie(c);
  clearGuestCookie(c);
  clearDeviceTheme(c);
  return c.body(null, 204);
});
