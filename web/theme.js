import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { html } from "hono/html";

/** @typedef {import("hono").Context} ReaderContext */

const themeOptions = { light: "Light", dark: "Dark", system: "Match system" };

/**
 * @param {unknown} value
 * @returns {value is keyof typeof themeOptions}
 */
function isTheme(value) {
  return typeof value === "string" && Object.hasOwn(themeOptions, value);
}

/** @param {ReaderContext} c */
export function deviceTheme(c) {
  const saved = getCookie(c, "theme");
  return isTheme(saved) ? saved : "system";
}

/** @param {ReaderContext} c */
export function clearDeviceTheme(c) {
  deleteCookie(c, "theme", { path: "/" });
}

/** @param {ReaderContext} c */
export function readerTheme(c) {
  const accountTheme = c.get("guest")?.theme;
  return isTheme(accountTheme) ? accountTheme : deviceTheme(c);
}

/** @param {ReaderContext} c */
export function themeForm(c) {
  const selected = readerTheme(c);
  return html`
    <form method="post" action="/settings">
      <fieldset>
        <legend>Theme</legend>
        ${Object.entries(themeOptions).map(([value, label]) => html`
          <div><label><input type="radio" name="theme" value="${value}"
            ${value === selected ? "checked" : ""}> ${label}</label></div>
        `)}
      </fieldset>
      <button type="submit">Save theme</button>
    </form>
  `;
}

/**
 * @param {import("hono").Context<import("./identity.js").GuestEnv>} c
 * @param {unknown} theme
 */
export async function saveTheme(c, theme) {
  if (!isTheme(theme)) return c.text("Choose Light, Dark, or Match system.", 400);

  const guest = c.get("guest");
  if (guest.account) {
    await c.env.DB.prepare("UPDATE google_accounts SET theme = ? WHERE guest_id = ?").bind(theme, guest.id).run();
    return c.redirect("/settings", 303);
  }

  setCookie(c, "theme", theme, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    httpOnly: true,
    sameSite: "Lax",
    secure: c.req.url.startsWith("https://"),
  });
  return c.redirect("/settings", 303);
}
