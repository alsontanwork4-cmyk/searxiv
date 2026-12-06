import { secureHeaders } from "hono/secure-headers";
import { createMiddleware } from "hono/factory";

export const protectionHeaders = secureHeaders({
  contentSecurityPolicy: {
    defaultSrc: ["'self'"],
    baseUri: ["'none'"],
    frameAncestors: ["'none'"],
    objectSrc: ["'none'"],
    formAction: ["'self'"],
  },
  permissionsPolicy: { camera: [], geolocation: [], microphone: [] },
  xFrameOptions: "DENY",
});

export const requireReaderRequest = createMiddleware(async (c, next) => {
  c.header("Cache-Control", "private, no-store");
  const userAgent = c.req.header("User-Agent");
  if (c.req.header("Sec-Fetch-Site") !== "same-origin" || !userAgent
    || /bot\b|crawler|spider|headless|playwright|puppeteer|selenium|phantomjs|curl|wget/i.test(userAgent)) {
    return c.json({ error: "Reading events require a same-origin reader request." }, 403);
  }
  await next();
});
