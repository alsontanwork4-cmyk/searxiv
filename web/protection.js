import { createMiddleware } from "hono/factory";
import { secureHeaders } from "hono/secure-headers";

export const protectionHeaders = secureHeaders({
  contentSecurityPolicy: {
    defaultSrc: ["'self'"],
    imgSrc: ["'self'", "data:"],
    baseUri: ["'none'"],
    frameAncestors: ["'none'"],
    objectSrc: ["'none'"],
    formAction: ["'self'", "https://accounts.google.com"],
  },
  permissionsPolicy: { camera: [], geolocation: [], microphone: [] },
  xFrameOptions: "DENY",
});

const automatedAgent = /bot\b|crawler|spider|headless|playwright|puppeteer|selenium|phantomjs|curl|wget/i;

/** @param {import("hono").HonoRequest} request */
export function isAutomatedClient(request) {
  const userAgent = request.header("User-Agent");
  const { cf } = /** @type {Request & {
    cf?: Partial<import("@cloudflare/workers-types").IncomingRequestCfPropertiesBotManagement>
  }} */ (request.raw);
  return !userAgent || automatedAgent.test(userAgent) || cf?.botManagement?.verifiedBot === true;
}

/**
 * Protect a reader mutation after guest identification. Use the same action for routes sharing a quota.
 * @param {string} action
 * @param {number} limit
 * @returns {import("hono").MiddlewareHandler<import("./identity.js").GuestEnv>}
 */
export function protectGuestWrite(action, limit) {
  return createMiddleware(async (c, next) => {
    c.header("Cache-Control", "private, no-store");
    if (isAutomatedClient(c.req) ||
        c.req.header("Sec-Fetch-Site") !== "same-origin" ||
        c.req.header("Origin") !== new globalThis.URL(c.req.url).origin) {
      return c.json({ error: "Open searxiv in a browser to make changes." }, 403);
    }
    if (!c.get("hasValidGuestCookie")) {
      return c.json({ error: "Reload searxiv with cookies enabled to make changes." }, 403);
    }

    const guestId = c.get("guest").id;
    const db = c.env.DB;
    const reserved = await db.prepare(`
      INSERT INTO guest_write_limits (guest_id, write_kind, expires_at, attempts)
      VALUES (?, ?, unixepoch() + 60, 1)
      ON CONFLICT (guest_id, write_kind) DO UPDATE SET
        attempts = CASE WHEN expires_at <= unixepoch() THEN 1 ELSE attempts + 1 END,
        expires_at = CASE WHEN expires_at <= unixepoch() THEN excluded.expires_at ELSE expires_at END
      WHERE expires_at <= unixepoch() OR attempts < ?
      RETURNING attempts
    `).bind(guestId, action, limit).first();
    if (!reserved) {
      const retryAfter = await db.prepare(`
        SELECT MAX(1, expires_at - unixepoch()) AS retry_after
        FROM guest_write_limits WHERE guest_id = ? AND write_kind = ?
      `).bind(guestId, action).first("retry_after");
      c.header("Retry-After", String(retryAfter ?? 1));
      return c.json({ error: "Too many changes. Wait a moment and try again." }, 429);
    }

    await next();
  });
}
