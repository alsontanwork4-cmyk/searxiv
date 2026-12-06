import { Hono } from "hono";
import { html } from "hono/html";
import { secureHeaders } from "hono/secure-headers";
import { renderDeck } from "./deck.js";

/** @typedef {import("@cloudflare/workers-types").D1Database} D1Database */
/** @typedef {import("./deck.js").StoredDeck} StoredDeck */

/** @type {Hono<{ Bindings: { DB: D1Database } }>} */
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

const selectDeck = `
  SELECT papers.arxiv_id AS arxivId, papers.title, decks.content
  FROM papers JOIN decks USING (arxiv_id)
`;

/**
 * @param {string} title
 * @param {ReturnType<typeof html>} content
 */
function page(title, content) {
  return html`<!doctype html>
    <html lang="en">
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>${title} · searxiv</title>
        <link rel="stylesheet" href="/carousel.css">
        <script type="module" src="/carousel.js"></script>
      </head>
      <body>
        <header><a href="/">searxiv</a></header>
        <main>${content}</main>
      </body>
    </html>`;
}

app.get("/", async (c) => {
  /** @type {StoredDeck | null} */
  const paper = await c.env.DB.prepare(`${selectDeck} ORDER BY arxivId DESC LIMIT 1`).first();
  return c.html(page("Feed", html`
    <h1>Feed</h1>
    ${paper ? renderDeck(paper, `/p/${encodeURIComponent(paper.arxivId)}`) : html`<p>No decks yet.</p>`}
  `));
});

app.get("/p/:arxivId", async (c) => {
  /** @type {StoredDeck | null} */
  const paper = await c.env.DB.prepare(`${selectDeck} WHERE papers.arxiv_id = ?`)
    .bind(c.req.param("arxivId"))
    .first();
  if (!paper) return c.notFound();

  return c.html(page(paper.title, renderDeck(paper)));
});

app.notFound((c) => c.html(page("Page not found", html`
  <h1>Page not found</h1>
  <a href="/">Back to the feed</a>
`), 404));

export default app;
