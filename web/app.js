import { Hono } from "hono";
import { html } from "hono/html";
import { secureHeaders } from "hono/secure-headers";
import { identifyGuest, profileRoutes } from "./identity.js";
import { page } from "./reader-shell.js";
import { settingsRoutes } from "./settings.js";

/** @typedef {{ arxivId: string, title: string, headline: string }} Card */
/** @typedef {import("./identity.js").GuestEnv} AppEnvironment */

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
app.use(identifyGuest);
app.route("/api/me", profileRoutes);
app.route("/", settingsRoutes);

const selectCard = `
  SELECT papers.arxiv_id AS arxivId, papers.title,
         json_extract(decks.content, '$.slides[0].headline') AS headline
  FROM papers JOIN decks USING (arxiv_id)
`;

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
