import { deleteCookie, getCookie, setCookie } from "hono/cookie";

/** @typedef {import("hono").Context} ReaderContext */

export const themeOptions = { system: "Match system", light: "Light", dark: "Dark" };

/**
 * @param {unknown} value
 * @returns {value is keyof typeof themeOptions}
 */
function isTheme(value) {
  return typeof value === "string" && Object.hasOwn(themeOptions, value);
}

/** @param {ReaderContext} c */
function themeCookieOptions(c) {
  return /** @type {const} */ ({
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "Lax",
    secure: c.req.url.startsWith("https://"),
  });
}

/** @param {ReaderContext} c */
export function deviceTheme(c) {
  const saved = getCookie(c, "theme");
  return isTheme(saved) ? saved : "system";
}

/** @param {ReaderContext} c */
export function clearDeviceTheme(c) {
  deleteCookie(c, "theme", { path: "/" });
  deleteCookie(c, "offline-theme", { path: "/" });
}

/** @param {ReaderContext} c */
export function readerTheme(c) {
  const accountTheme = c.get("guest")?.theme;
  return isTheme(accountTheme) ? accountTheme : deviceTheme(c);
}

/** @param {ReaderContext} c @param {keyof typeof themeOptions} theme */
export function syncOfflineTheme(c, theme) {
  if (getCookie(c, "offline-theme") !== theme) setCookie(c, "offline-theme", theme, themeCookieOptions(c));
}

/**
 * @param {import("hono").Context<import("./identity.js").GuestEnv>} c
 * @param {unknown} theme
 * @param {unknown} returnTo
 */
export async function saveTheme(c, theme, returnTo) {
  if (!isTheme(theme)) return c.text("Choose Light, Dark, or Match system.", 400);

  const cookieOptions = themeCookieOptions(c);
  const guest = c.get("guest");
  if (guest.account) {
    await c.env.DB.prepare("UPDATE google_accounts SET theme = ? WHERE guest_id = ?").bind(theme, guest.id).run();
  } else {
    setCookie(c, "theme", theme, { ...cookieOptions, httpOnly: true });
  }
  setCookie(c, "offline-theme", theme, cookieOptions);
  const current = new globalThis.URL(c.req.url);
  const target = typeof returnTo === "string" && returnTo.startsWith("/")
    ? globalThis.URL.parse(returnTo, current) : null;
  return c.redirect(target?.origin === current.origin ? target.href : "/settings", 303);
}
