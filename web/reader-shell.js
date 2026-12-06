import { getCookie, setCookie } from "hono/cookie";
import { html } from "hono/html";
import { shortcutDialogs } from "./shortcuts.js";

/** @typedef {import("hono").Context} ReaderContext */

const primaryLinks = [
  ["/", "Feed", "▤"],
  ["/explore", "Explore", "⌕"],
  ["/flow", "Flow", "▷"],
  ["/library", "Library", "▥"],
  ["/settings", "Settings", "⚙︎"],
];

const themeOptions = { light: "Light", dark: "Dark", system: "Match system" };

/**
 * @param {unknown} value
 * @returns {value is keyof typeof themeOptions}
 */
function isTheme(value) {
  return typeof value === "string" && Object.hasOwn(themeOptions, value);
}

/** @param {ReaderContext} c */
function readerTheme(c) {
  const saved = getCookie(c, "theme");
  return isTheme(saved) ? saved : "system";
}

/**
 * @param {ReaderContext} c
 * @param {string} title
 * @param {ReturnType<typeof html>} content
 * @param {{
 *   status?: 200 | 400 | 401 | 404,
 *   head?: ReturnType<typeof html>,
 *   publicContent?: boolean,
 *   fullScreen?: boolean,
 * }} [options]
 */
export function page(c, title, content, { status = 200, head, publicContent = false, fullScreen = false } = {}) {
  c.header("Cache-Control", publicContent ? "public, max-age=0, must-revalidate" : "private, no-store");
  return c.html(html`<!doctype html>
    <html lang="en" data-theme="${publicContent ? "system" : readerTheme(c)}">
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
        <title>${title} · searxiv</title>
        <link rel="manifest" href="/manifest.webmanifest">
        <link rel="apple-touch-icon" href="/icons/searxiv-192.png">
        <link rel="stylesheet" href="/shell.css">
        <script type="module" src="/offline.js"></script>
        <script type="module" src="/shortcuts.js"></script>
        ${head}
      </head>
      <body class="${fullScreen ? "reader-full-screen" : ""}">
        <a class="skip-link" href="#main-content">Skip to main content</a>
        ${fullScreen ? "" : html`
          <header><a href="/">searxiv</a></header>
          <nav class="primary-nav" aria-label="Main">
            ${primaryLinks.map(([href, label, icon]) => html`
              <a href="${href}" aria-label="${label}" title="${label}"
                aria-current="${href === c.req.path ? "page" : "false"}">
                <span class="nav-icon" aria-hidden="true">${icon}</span>
                <span class="nav-label">${label}</span>
              </a>
            `)}
          </nav>
        `}
        <main id="main-content" tabindex="-1">
          <p role="status" data-offline-feedback></p>
          ${content}
        </main>
        ${fullScreen ? "" : html`
          <aside aria-label="About searxiv">
            <p>Short slide decks explaining AI papers from arXiv.</p>
          </aside>
        `}
        ${shortcutDialogs}
      </body>
    </html>`, status);
}

/** @param {ReaderContext} c */
export function notFoundPage(c) {
  return page(c, "Page not found", html`
    <h1>Page not found</h1>
    <a href="/">Back to the feed</a>
  `, { status: 404 });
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
 * @param {ReaderContext} c
 * @param {unknown} theme
 */
export function saveTheme(c, theme) {
  if (!isTheme(theme)) return c.text("Choose Light, Dark, or Match system.", 400);

  setCookie(c, "theme", theme, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    httpOnly: true,
    sameSite: "Lax",
    secure: c.req.url.startsWith("https://"),
  });
  return c.redirect("/settings", 303);
}
