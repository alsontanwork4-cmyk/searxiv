import { Hono } from "hono";
import { getCookie } from "hono/cookie";
import { html } from "hono/html";
import { closeAccountSession, openAccount } from "./account.js";
import { exchangeGoogleCode, googleClient, startGoogleAuthorization } from "./google-oauth.js";
import { clearGuestCookie, findGuest, guestCookieName } from "./identity.js";
import { sheetIcon } from "./reader-sheets.js";
import { clearDeviceTheme } from "./theme.js";

/** @typedef {import("./identity.js").GuestEnv} GuestEnv */

/** @param {import("hono").Context} c @param {string} [buttonClass] @param {boolean} [savePaper]
 * @param {ReturnType<typeof html>} [icon] */
export function googleSignInControl(c, buttonClass = "", savePaper = false, icon) {
  return googleClient(c.env) ? html`
    <form action="/auth/google" method="post">
      ${savePaper ? html`<input type="hidden" name="savePaper">` : ""}
      <button class="${buttonClass}" type="submit">${icon ?? ""}Continue with Google</button>
    </form>
  ` : html`<p>Google sign-in is not configured.</p>`;
}

/** @param {import("hono").Context<GuestEnv>} c */
export function accountControl(c) {
  const guest = c.get("guest");
  return guest.account ? html`
    <div class="settings-account-summary">
      <span class="settings-account-initial" aria-hidden="true">${[...guest.displayName][0]?.toUpperCase()}</span>
      <p>Signed in with Google.</p>
      <form action="/auth/sign-out" method="post"><button type="submit">Sign out</button></form>
    </div>
  ` : googleSignInControl(c, "button-primary", false, sheetIcon("account"));
}

/** @type {Hono<GuestEnv>} */
export const googleSignInRoutes = new Hono();

googleSignInRoutes.use("*", async (c, next) => {
  c.header("Cache-Control", "private, no-store");
  const origin = c.req.header("Origin");
  // Same-origin forms can send a null Origin under the reader shell's no-referrer policy.
  const foreignOrigin = origin && origin !== "null" && origin !== new globalThis.URL(c.req.url).origin;
  if (c.req.method === "POST" && (c.req.header("Sec-Fetch-Site") !== "same-origin" || foreignOrigin)) {
    return c.text("Open searxiv to change sign-in.", 403);
  }
  await next();
});

/** @param {import("hono").Context<GuestEnv>} c */
function callbackUrl(c) {
  return new globalThis.URL("/auth/google/callback", c.req.url).href;
}

/** @param {import("hono").Context<GuestEnv>} c */
function signInFailed(c) {
  return c.html(html`<!doctype html>
    <html lang="en">
      <meta charset="utf-8"><title>Google sign-in · searxiv</title>
      <main>
        <h1>Google sign-in could not be completed</h1>
        <p><a href="/settings">Return to Settings to try again</a>.</p>
      </main>
    </html>`, 400);
}

googleSignInRoutes.post("/google", async (c) => {
  const client = googleClient(c.env);
  if (!client) return c.text("Google sign-in is not configured.", 503);
  const guest = await findGuest(c);
  if (!guest || guest.account) return signInFailed(c);

  const { savePaper } = await c.req.parseBody();
  const { url, state, verifier, nonce } = await startGoogleAuthorization(client.id, callbackUrl(c));
  await c.env.DB.prepare(`
    INSERT INTO google_sign_ins (guest_id, state, verifier, nonce, expires_at, save_arxiv_id)
    VALUES (?, ?, ?, ?, unixepoch() + 600, (SELECT arxiv_id FROM published_decks WHERE arxiv_id = ?))
    ON CONFLICT (guest_id) DO UPDATE SET state = excluded.state, verifier = excluded.verifier,
        nonce = excluded.nonce, expires_at = excluded.expires_at, save_arxiv_id = excluded.save_arxiv_id
  `).bind(guest.id, state, verifier, nonce, typeof savePaper === "string" ? savePaper : null).run();
  return c.redirect(url.href, 303);
});

googleSignInRoutes.get("/google/callback", async (c) => {
  const client = googleClient(c.env);
  if (!client) return c.text("Google sign-in is not configured.", 503);
  const guest = await findGuest(c);
  const guestToken = getCookie(c, guestCookieName);
  const { state, code, error } = c.req.query();
  if (!guest || guest.account || !guestToken || !state) return signInFailed(c);

  /** @type {{ verifier: string, nonce: string, savePaper: string | null } | null} */
  const attempt = await c.env.DB.prepare(`
    DELETE FROM google_sign_ins
    WHERE guest_id = ? AND state = ? AND expires_at > unixepoch()
    RETURNING verifier, nonce, save_arxiv_id AS savePaper
  `).bind(guest.id, state).first();
  if (!attempt || !code || error) return signInFailed(c);
  const identity = await exchangeGoogleCode(client, callbackUrl(c), code, attempt);
  if (!identity) return signInFailed(c);

  if (!await openAccount(c, guest.id, guestToken, identity, attempt.savePaper)) return signInFailed(c);
  clearGuestCookie(c);
  return c.redirect(attempt.savePaper ? `/p/${encodeURIComponent(attempt.savePaper)}` : "/settings", 303);
});

googleSignInRoutes.post("/sign-out", async (c) => {
  await closeAccountSession(c);
  clearGuestCookie(c);
  clearDeviceTheme(c);
  return c.redirect("/settings", 303);
});
