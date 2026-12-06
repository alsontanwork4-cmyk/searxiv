import { html } from "hono/html";
import { shortcutDialogs } from "./shortcuts.js";
import { readerTheme } from "./theme.js";

/** @typedef {import("hono").Context} ReaderContext */

const primaryLinks = [
  ["/", "Feed", "▤"],
  ["/explore", "Explore", "⌕"],
  ["/flow", "Flow", "▷"],
  ["/library", "Library", "▥"],
  ["/settings", "Settings", "⚙︎"],
];

/**
 * @param {ReaderContext} c
 * @param {string} title
 * @param {ReturnType<typeof html>} content
 * @param {{
 *   status?: 200 | 400 | 404,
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
        ${shortcutDialogs(c, publicContent)}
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
