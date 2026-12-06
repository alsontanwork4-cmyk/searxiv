import { Hono } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { html } from "hono/html";
import { secureHeaders } from "hono/secure-headers";

/** @typedef {import("@cloudflare/workers-types").D1Database} D1Database */
/** @typedef {{ arxivId: string, title: string, headline: string }} Card */
/** @typedef {{ Bindings: { DB: D1Database } }} AppEnvironment */

/** @type {Hono<AppEnvironment>} */
const app = new Hono();

app.use(secureHeaders({
  contentSecurityPolicy: {
    defaultSrc: ["'self'"],
    baseUri: ["'none'"],
    frameAncestors: ["'none'"],
    objectSrc: ["'none'"],
    formAction: ["'self'"],
  },
  permissionsPolicy: { camera: [], geolocation: [], microphone: [] },
  xFrameOptions: "DENY",
}));

const selectCard = `
  SELECT papers.arxiv_id AS arxivId, papers.title,
         json_extract(decks.content, '$.slides[0].headline') AS headline
  FROM papers JOIN decks USING (arxiv_id)
`;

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

/** @param {import("hono").Context<AppEnvironment>} c */
function readerTheme(c) {
  const saved = getCookie(c, "theme");
  return isTheme(saved) ? saved : "system";
}

/**
 * @param {import("hono").Context<AppEnvironment>} c
 * @param {string} title
 * @param {ReturnType<typeof html>} content
 * @param {200 | 404} [status]
 */
function page(c, title, content, status = 200) {
  c.header("Cache-Control", "private, no-store");
  return c.html(html`<!doctype html>
    <html lang="en" data-theme="${readerTheme(c)}">
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
        <title>${title} · searxiv</title>
        <link rel="stylesheet" href="/shell.css">
      </head>
      <body>
        <a class="skip-link" href="#main-content">Skip to main content</a>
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
        <main id="main-content" tabindex="-1">${content}</main>
        <aside aria-label="About searxiv">
          <p>Short slide decks explaining AI papers from arXiv.</p>
        </aside>
      </body>
    </html>`, status);
}

app.get("/", async (c) => {
  /** @type {Card | null} */
  const card = await c.env.DB.prepare(`${selectCard} ORDER BY arxivId DESC LIMIT 1`).first();
  return page(c, "Feed", html`
    <h1>Feed</h1>
    ${card ? html`
      <article>
        <h2><a href="/p/${encodeURIComponent(card.arxivId)}">${card.headline}</a></h2>
        <p>${card.title}</p>
      </article>
    ` : html`<p>No decks yet.</p>`}
  `);
});

app.get("/explore", (c) => page(c, "Explore", html`<h1>Explore</h1>`));
app.get("/flow", (c) => page(c, "Flow", html`<h1>Flow</h1>`));
app.get("/library", (c) => page(c, "Library", html`<h1>Library</h1>`));
app.get("/settings", (c) => {
  const selected = readerTheme(c);
  return page(c, "Settings", html`
    <h1>Settings</h1>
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
    <footer class="settings-footer">
      <nav aria-label="Legal">
        <a href="/privacy">Privacy</a>
        <a href="/terms">Terms</a>
      </nav>
    </footer>
  `);
});

app.post("/settings", async (c) => {
  const { theme } = await c.req.parseBody();
  if (!isTheme(theme)) return c.text("Choose Light, Dark, or Match system.", 400);

  setCookie(c, "theme", theme, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    httpOnly: true,
    sameSite: "Lax",
    secure: c.req.url.startsWith("https://"),
  });
  return c.redirect("/settings", 303);
});

app.get("/privacy", (c) => page(c, "Privacy", html`
  <h1>Privacy</h1>
  <p>Placeholder for the owner's review.</p>
`));

app.get("/terms", (c) => page(c, "Terms", html`
  <h1>Terms</h1>
  <p>Placeholder for the owner's review.</p>
`));

app.get("/p/:arxivId", async (c) => {
  /** @type {Card | null} */
  const card = await c.env.DB.prepare(`${selectCard} WHERE papers.arxiv_id = ?`)
    .bind(c.req.param("arxivId"))
    .first();
  if (!card) return c.notFound();

  return page(c, card.title, html`
    <article>
      <h1>${card.headline}</h1>
      <p>${card.title}</p>
    </article>
  `);
});

app.notFound((c) => page(c, "Page not found", html`
  <h1>Page not found</h1>
  <a href="/">Back to the feed</a>
`, 404));

export default app;
