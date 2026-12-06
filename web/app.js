import { Hono } from "hono";
import { html } from "hono/html";
import { secureHeaders } from "hono/secure-headers";
import { ingest } from "./ingest.js";

/** @typedef {import("@cloudflare/workers-types").D1Database} D1Database */
/** @typedef {{ arxivId: string, title: string, headline: string }} Card */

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

app.route("/api/ingest", ingest);

const selectCard = `
  SELECT arxiv_id AS arxivId,
         json_extract(content, '$.slides[0].originalTitle') AS title,
         json_extract(content, '$.slides[0].headline') AS headline
  FROM published_decks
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
      </head>
      <body>
        <header><a href="/">searxiv</a></header>
        <main>${content}</main>
      </body>
    </html>`;
}

app.get("/", async (c) => {
  /** @type {Card | null} */
  const card = await c.env.DB.prepare(`${selectCard} ORDER BY arxivId DESC LIMIT 1`).first();
  return c.html(page("Feed", html`
    <h1>Feed</h1>
    ${card ? html`
      <article>
        <h2><a href="/p/${encodeURIComponent(card.arxivId)}">${card.headline}</a></h2>
        <p>${card.title}</p>
      </article>
    ` : html`<p>No decks yet.</p>`}
  `));
});

app.get("/p/:arxivId", async (c) => {
  /** @type {Card | null} */
  const card = await c.env.DB.prepare(`${selectCard} WHERE arxiv_id = ?`)
    .bind(c.req.param("arxivId"))
    .first();
  if (!card) return c.notFound();

  return c.html(page(card.title, html`
    <article>
      <h1>${card.headline}</h1>
      <p>${card.title}</p>
    </article>
  `));
});

app.notFound((c) => c.html(page("Page not found", html`
  <h1>Page not found</h1>
  <a href="/">Back to the feed</a>
`), 404));

export default app;
