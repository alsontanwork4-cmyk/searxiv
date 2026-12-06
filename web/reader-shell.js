import { getCookie, setCookie } from "hono/cookie";
import { html } from "hono/html";
import { notFoundContent, offlineBand, quietStateStyles, retryToast } from "./quiet-states.js";
import { sheetAssets } from "./reader-sheets.js";
import { shortcutDialogs } from "./shortcuts.js";

/** @typedef {import("hono").Context} ReaderContext */

/** @type {Array<[string, string, ReturnType<typeof html>]>} */
const primaryLinks = [
  ["/", "Feed", html`<rect x="5" y="3.5" width="14" height="17" rx="2"/><path d="M9 8.5h6M9 12h6M9 15.5h3.5"/>`],
  ["/explore", "Explore", html`
    <rect x="4" y="4" width="6.5" height="6.5" rx="1.2"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.2"/>
    <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.2"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.2"/>
  `],
  ["/flow", "Flow", html`<rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M10 10.2l2-2 2 2M10 13.8l2 2 2-2"/>`],
  ["/library", "Library", html`<path d="M5 4.5v15m4.5-15v15m4.1-13.9 4.4 13.6M3.5 19.5h17"/>`],
  ["/settings", "Settings", html`
    <circle cx="12" cy="12" r="2.6"/><circle cx="12" cy="12" r="6.4"/>
    <circle cx="12" cy="12" r="8.7" stroke-width="2.6" stroke-linecap="butt" stroke-dasharray="2.9 3.933"/>
  `],
];

/** @param {ReturnType<typeof html>} shape */
function shellIcon(shape) {
  return html`<svg class="shell-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shape}</svg>`;
}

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

const searchIcon = shellIcon(html`<circle cx="11" cy="11" r="6.4"/><path d="m15.8 15.8 4.4 4.4"/>`);
const shortcutsIcon = shellIcon(html`
  <rect x="2.5" y="6" width="19" height="12" rx="2.4"/>
  <path d="M6.5 10h.01M10.2 10h.01M13.8 10h.01M17.5 10h.01M7.5 14h9"/>
`);
const moonIcon = shellIcon(html`<path d="M19.8 14.6A8.4 8.4 0 0 1 9.4 4.2a8.4 8.4 0 1 0 10.4 10.4z"/>`);
const sunIcon = shellIcon(html`
  <circle cx="12" cy="12" r="3.8"/>
  <path d="M12 2.8V5m0 14v2.2M2.8 12H5m14 0h2.2M5.5 5.5 7 7m10 10 1.5 1.5m-13 0L7 17M17 7l1.5-1.5"/>
`);

/** @param {URL} address */
function themeToggle(address) {
  return html`
    <form method="post" action="/settings">
      <input type="hidden" name="returnTo" value="${address.pathname}${address.search}">
      <button class="shell-action theme-to-dark" name="theme" value="dark" aria-label="Dark mode">
        ${moonIcon}<span>Dark mode</span>
      </button>
      <button class="shell-action theme-to-light" name="theme" value="light" aria-label="Light mode">
        ${sunIcon}<span>Light mode</span>
      </button>
    </form>
  `;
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
  const themeSwitch = fullScreen ? "" : themeToggle(new globalThis.URL(c.req.url));
  return c.html(html`<!doctype html>
    <html lang="en" data-theme="${publicContent ? "system" : readerTheme(c)}">
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
        <title>${title} · searxiv</title>
        <link rel="manifest" href="/manifest.webmanifest">
        <link rel="icon" href="/icons/searxiv.svg" type="image/svg+xml">
        <link rel="apple-touch-icon" href="/icons/searxiv-192.png">
        ${publicContent ? html`<script src="/offline-theme.js"></script>` : ""}
        <link rel="stylesheet" href="/shell.css">
        ${sheetAssets}
        ${quietStateStyles}
        <script type="module" src="/offline.js"></script>
        <script type="module" src="/shortcuts.js"></script>
        ${head}
      </head>
      <body class="${fullScreen ? "reader-full-screen" : ""}">
        <a class="skip-link" href="#main-content">Skip to main content</a>
        ${fullScreen ? "" : html`
          <header class="reader-chrome">
            <a class="shell-brand" href="/"><img src="/icons/searxiv.svg" alt="">searxiv</a>
            <div class="shell-phone-actions">
              ${themeSwitch}
              <a class="shell-action" href="/explore#paper-search" aria-label="Search">${searchIcon}</a>
            </div>
            <nav class="primary-nav" aria-label="Main">
              ${primaryLinks.map(([href, label, icon]) => html`
                <a href="${href}" aria-current="${href === c.req.path ? "page" : "false"}">
                  <span class="nav-icon">${shellIcon(icon)}</span>
                  <span>${label}</span>
                </a>
              `)}
            </nav>
            <div class="shell-rail-actions">
              <button class="shell-action" type="button" data-show-shortcuts aria-haspopup="dialog" hidden>
                ${shortcutsIcon} Shortcuts
              </button>
              ${themeSwitch}
            </div>
          </header>
        `}
        <main id="main-content" tabindex="-1">
          ${offlineBand}
          ${content}
        </main>
        ${fullScreen ? "" : html`
          <aside aria-label="About searxiv">
            <p>Short slide decks explaining AI papers from arXiv.</p>
          </aside>
        `}
        ${shortcutDialogs}
        ${retryToast}
      </body>
    </html>`, status);
}

/** @param {ReaderContext} c */
export function notFoundPage(c) {
  const { title, content } = notFoundContent(new globalThis.URL(c.req.url).pathname);
  return page(c, title, content, { status: 404 });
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
export function saveTheme(c, theme, /** @type {unknown} */ returnTo) {
  if (!isTheme(theme)) return c.text("Choose Light, Dark, or Match system.", 400);

  const cookieOptions = /** @type {const} */ ({
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "Lax",
    secure: c.req.url.startsWith("https://"),
  });
  setCookie(c, "theme", theme, { ...cookieOptions, httpOnly: true });
  setCookie(c, "offline-theme", theme, cookieOptions);
  const current = new globalThis.URL(c.req.url);
  const target = typeof returnTo === "string" && returnTo.startsWith("/")
    ? globalThis.URL.parse(returnTo, current) : null;
  return c.redirect(target?.origin === current.origin ? target.href : "/settings", 303);
}
