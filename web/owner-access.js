import { getSignedCookie, setSignedCookie } from "hono/cookie";
import { createMiddleware } from "hono/factory";
import { html } from "hono/html";
import { page } from "./reader-shell.js";

/** @typedef {{ Bindings: { OWNER_ACCESS_SECRET?: string } }} OwnerAccessEnv */

const cookieName = "searxiv-owner";
const sessionLifetime = 8 * 60 * 60;
const encoder = new globalThis.TextEncoder();

/** @param {import("hono").Context<OwnerAccessEnv>} c @param {boolean} [invalid] */
function accessForm(c, invalid = false) {
  return page(c, "Owner access", html`
    <h1>Owner access</h1>
    ${invalid ? html`<p role="alert">Invalid owner access secret.</p>` : ""}
    <form method="post" action="${c.req.path.split("/").slice(0, 3).join("/")}">
      <p>
        <label for="owner-secret">Owner access secret</label>
        <input id="owner-secret" name="secret" type="password" autocomplete="current-password" required>
      </p>
      <button type="submit">Unlock</button>
    </form>
  `, { status: 401 });
}

/** @type {import("hono").MiddlewareHandler<OwnerAccessEnv>} */
export const requireOwner = createMiddleware(async (c, next) => {
  c.header("Cache-Control", "private, no-store");
  const secret = c.env.OWNER_ACCESS_SECRET;
  if (!secret?.trim()) return c.text("Page not found.", 404);
  const expires = Number(await getSignedCookie(c, secret, cookieName, "host"));
  if (!Number.isSafeInteger(expires) || expires <= Date.now()) return accessForm(c);
  await next();
});

/** @type {import("hono").Handler<OwnerAccessEnv>} */
export async function unlockOwner(c) {
  c.header("Cache-Control", "private, no-store");
  const secret = c.env.OWNER_ACCESS_SECRET;
  if (!secret?.trim()) return c.text("Page not found.", 404);
  if (c.req.header("Sec-Fetch-Site") !== "same-origin" &&
      c.req.header("Origin") !== new globalThis.URL(c.req.url).origin) return c.text("Forbidden.", 403);

  const body = await c.req.parseBody().catch(() => null);
  if (typeof body?.secret !== "string") return accessForm(c, true);
  const subtle = /** @type {import("@cloudflare/workers-types").SubtleCrypto} */ (globalThis.crypto.subtle);
  const [enteredHash, secretHash] = await Promise.all([body.secret, secret].map((value) =>
    subtle.digest("SHA-256", encoder.encode(value))));
  if (!subtle.timingSafeEqual(enteredHash, secretHash)) return accessForm(c, true);

  await setSignedCookie(c, cookieName, String(Date.now() + sessionLifetime * 1000), secret, {
    prefix: "host", httpOnly: true, sameSite: "Strict", maxAge: sessionLifetime,
  });
  return c.redirect(c.req.path, 303);
}
