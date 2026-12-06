import { Hono } from "hono";
import { csrf } from "hono/csrf";
import { html } from "hono/html";
import { secureHeaders } from "hono/secure-headers";
import {
  displayNameMaxLength, guestProfile, identifyGuest, parseGuestUpdate, sortOptions, tabOptions, updateGuest,
} from "./identity.js";

/** @typedef {{ arxivId: string, title: string, headline: string }} Card */

/** @type {Hono<import("./identity.js").GuestEnv>} */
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

const selectCard = `
  SELECT papers.arxiv_id AS arxivId, papers.title,
         json_extract(decks.content, '$.slides[0].headline') AS headline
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
      </head>
      <body>
        <header>
          <nav aria-label="Main navigation">
            <a href="/">searxiv</a>
            <a href="/settings">Settings</a>
          </nav>
        </header>
        <main>${content}</main>
      </body>
    </html>`;
}

/**
 * @param {Record<string, string>} options
 * @param {string} selected
 */
function selectOptions(options, selected) {
  return Object.entries(options).map(([value, label]) => html`
    <option value="${value}" ${value === selected ? "selected" : ""}>${label}</option>
  `);
}

/**
 * @param {import("./identity.js").Guest} guest
 * @param {{ saved?: boolean, error?: string }} [feedback]
 */
function settingsPage(guest, { saved = false, error } = {}) {
  return page("Settings", html`
    <h1>Settings</h1>
    ${saved ? html`<p role="status">Settings saved.</p>` : ""}
    ${error ? html`<p role="alert">${error}</p>` : ""}
    <form action="/settings" method="post">
      <p>
        <label for="display-name">Display name</label>
        <input id="display-name" name="displayName" value="${guest.displayName}"
          required maxlength="${displayNameMaxLength}">
      </p>
      <p>
        <label for="default-tab">Default tab</label>
        <select id="default-tab" name="defaultTab">${selectOptions(tabOptions, guest.defaultTab)}</select>
      </p>
      <p>
        <label for="default-sort">Default order</label>
        <select id="default-sort" name="defaultSort">${selectOptions(sortOptions, guest.defaultSort)}</select>
      </p>
      <button type="submit">Save settings</button>
    </form>
  `);
}

app.get("/settings", (c) => {
  c.header("Cache-Control", "private, no-store");
  return c.html(settingsPage(c.get("guest"), { saved: c.req.query("saved") === "1" }));
});

app.post("/settings", csrf(), async (c) => {
  c.header("Cache-Control", "private, no-store");
  const guest = c.get("guest");
  const body = await c.req.parseBody().catch(() => null);
  const { update, error } = parseGuestUpdate({
    displayName: body?.displayName ?? "",
    preferences: { defaultTab: body?.defaultTab ?? "", defaultSort: body?.defaultSort ?? "" },
  });
  if (!update) return c.html(settingsPage(guest, { error }), 400);

  const updated = await updateGuest(c.env.DB, guest.id, update);
  if (!updated) return c.html(settingsPage(guest, { error: "Guest profile not found." }), 404);
  return c.redirect("/settings?saved=1", 303);
});

app.get("/api/me", (c) => {
  c.header("Cache-Control", "private, no-store");
  return c.json(guestProfile(c.get("guest")));
});

app.patch("/api/me", async (c) => {
  c.header("Cache-Control", "private, no-store");
  const contentType = c.req.header("content-type")?.split(";")[0].trim().toLowerCase();
  if (contentType !== "application/json") return c.json({ error: "Expected JSON." }, 415);
  const { update, error } = parseGuestUpdate(await c.req.json().catch(() => null));
  if (!update) return c.json({ error }, 400);

  const guest = await updateGuest(c.env.DB, c.get("guest").id, update);
  if (!guest) return c.json({ error: "Guest profile not found." }, 404);
  return c.json(guestProfile(guest));
});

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
  const card = await c.env.DB.prepare(`${selectCard} WHERE papers.arxiv_id = ?`)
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
