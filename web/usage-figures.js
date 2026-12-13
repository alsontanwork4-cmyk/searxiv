import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { html } from "hono/html";
import { requireOwner, unlockOwner } from "./owner-access.js";
import { privateNavigation, privateScreenAssets } from "./private-screens.js";
import { isAutomatedClient } from "./protection.js";
import { page } from "./reader-shell.js";

/** @typedef {import("./identity.js").GuestEnv} GuestEnv */
/** @typedef {GuestEnv["Bindings"]["DB"]} D1Database */
/** @typedef {GuestEnv & import("./owner-access.js").OwnerAccessEnv} UsageEnv */
/** @typedef {{ Variables: { usageDeck?: string } }} UsageVisitEnv */
/** @typedef {{ day: string, salt: string }} DaySalt */

const encoder = new globalThis.TextEncoder();

/** @param {string} salt @param {string} guestId @param {string} [arxivId] */
async function usageFingerprint(salt, guestId, arxivId) {
  // Each deck uses a different fingerprint from the visitor count and from other decks.
  const input = encoder.encode(JSON.stringify([salt, guestId, arxivId ?? null]));
  const digest = await globalThis.crypto.subtle.digest("SHA-256", input);
  return globalThis.btoa(String.fromCharCode(...new Uint8Array(digest)));
}

/** @param {D1Database} db @param {string} guestId @param {string} [arxivId] */
export async function recordUsage(db, guestId, arxivId) {
  try {
    const scope = await db.prepare("SELECT day, salt FROM usage_day_salts WHERE day = date('now')").first()
      ?? await db.prepare(`
        INSERT INTO usage_day_salts (day, salt) VALUES (date('now'), hex(randomblob(32)))
        ON CONFLICT (day) DO UPDATE SET day = excluded.day
        RETURNING day, salt
      `).first();
    const { day, salt } = /** @type {DaySalt} */ (scope);
    const visitor = db.prepare(`
      INSERT INTO usage_visitor_marks (day, fingerprint)
      SELECT ?1, ?2 WHERE EXISTS (SELECT 1 FROM usage_day_salts WHERE day = ?1)
      ON CONFLICT (day, fingerprint) DO NOTHING
    `).bind(day, await usageFingerprint(salt, guestId));
    if (!arxivId) {
      await visitor.run();
      return;
    }
    const opened = db.prepare(`
      INSERT INTO usage_deck_marks (day, fingerprint, arxiv_id)
      SELECT ?1, ?2, ?3 WHERE EXISTS (SELECT 1 FROM usage_day_salts WHERE day = ?1)
      ON CONFLICT (day, fingerprint) DO NOTHING
    `).bind(day, await usageFingerprint(salt, guestId, arxivId), arxivId);
    await db.batch([visitor, opened]);
  } catch {
    globalThis.console.error("Could not record usage figures.");
  }
}

/** @type {import("hono").MiddlewareHandler<GuestEnv & UsageVisitEnv>} */
export const recordUsageVisits = createMiddleware(async (c, next) => {
  await next();
  const arxivId = c.get("usageDeck");
  if (c.req.method !== "GET" || c.res.status !== 200 ||
      (!arxivId && !c.res.headers.get("Content-Type")?.startsWith("text/html")) ||
      c.req.header("Sec-Fetch-Mode") !== "navigate" || c.req.header("Sec-Fetch-Dest") !== "document" ||
      c.req.header("Sec-Purpose")?.includes("prefetch") || c.req.header("Purpose") === "prefetch" ||
      isAutomatedClient(c.req)) return;

  await recordUsage(c.env.DB, c.get("guest").id, arxivId);
});

/** @param {D1Database} db @param {"likes" | "comments"} kind */
export function countUsageWrite(db, kind) {
  // Run immediately after the reader's INSERT in the same D1 batch.
  return db.prepare(`
    INSERT INTO usage_days (day, ${kind})
    SELECT date('now'), 1 WHERE changes() = 1
    ON CONFLICT (day) DO UPDATE SET ${kind} = ${kind} + 1
  `);
}

/** @param {D1Database} db @param {string} guestId @param {string} arxivId
 * @param {number} paperVersion @param {number} slide */
export function countFirstFinish(db, guestId, arxivId, paperVersion, slide) {
  // Run before updating reading progress in the same D1 batch.
  return db.prepare(`
    INSERT INTO usage_days (day, finished)
    SELECT date('now'), 1 FROM decks
    WHERE arxiv_id = ?2 AND paper_version = ?3 AND state = 'published'
      AND arxiv_id IN (SELECT arxiv_id FROM published_decks)
      AND ?4 = json_array_length(content, '$.slides')
      AND NOT EXISTS (
        SELECT 1 FROM reading_progress WHERE guest_id = ?1 AND arxiv_id = ?2 AND finished = 1
      )
    ON CONFLICT (day) DO UPDATE SET finished = finished + 1
  `).bind(guestId, arxivId, paperVersion, slide);
}

/** @type {Hono<UsageEnv>} */
export const usageRoutes = new Hono();

usageRoutes.get("/usage", requireOwner, async (c) => {
  /** @type {import("@cloudflare/workers-types").D1Result<{
   *   day: string, visitors: number, likes: number, comments: number, finished: number
   * }>} */
  const { results: days } = await c.env.DB.prepare(`
    WITH days AS (
      SELECT date('now') AS day
      UNION SELECT day FROM usage_days WHERE day >= date('now', '-29 days')
    )
    SELECT day, coalesce(visitors, 0) AS visitors,
           coalesce(likes, 0) AS likes, coalesce(comments, 0) AS comments,
           coalesce(finished, 0) AS finished
    FROM days LEFT JOIN usage_days USING (day) ORDER BY day DESC
  `).all();
  /** @type {import("@cloudflare/workers-types").D1Result<{ arxiv_id: string, title: string, opens: number }>} */
  const { results: decks } = await c.env.DB.prepare(`
    SELECT arxiv_id, title, sum(opens) AS opens
    FROM usage_deck_days JOIN papers USING (arxiv_id)
    WHERE day >= date('now', '-29 days')
    GROUP BY arxiv_id, title ORDER BY opens DESC, arxiv_id LIMIT 10
  `).all();
  return page(c, "Usage figures", html`
    <section class="private-screen usage-screen" aria-labelledby="usage-title">
      <header class="private-page-header">
        <h1 id="usage-title">Usage figures</h1>
        <nav aria-label="Owner tools">
          <a href="/owner/pipeline">Pipeline</a> · <a href="/owner/selection">Paper selection</a>
        </nav>
      </header>
      <div class="usage-grid">
        <div class="private-table-scroll" role="region" aria-label="Daily usage table" tabindex="0">
          <table class="private-table usage-daily-table">
            <caption>Daily usage (UTC, last 30 days)</caption>
            <thead><tr>
              <th scope="col">Date</th><th scope="col" class="private-number">Visitors</th>
              <th scope="col" class="private-number">Likes added</th><th scope="col" class="private-number">Comments posted</th>
              <th scope="col" class="private-number">Decks finished</th>
            </tr></thead>
            <tbody>${days.map(({ day, visitors, likes, comments, finished }) => html`
              <tr><th scope="row"><time datetime="${day}">${day}</time></th>
                <td class="private-number">${visitors}</td><td class="private-number">${likes}</td>
                <td class="private-number">${comments}</td><td class="private-number">${finished}</td></tr>
            `)}</tbody>
          </table>
        </div>
        <table class="private-table usage-deck-table">
          <caption>Most-opened decks (last 30 days)</caption>
          <thead><tr><th scope="col">Paper</th><th scope="col" class="private-number">Opens</th></tr></thead>
          <tbody>${decks.map(({ arxiv_id, title, opens }) => html`
            <tr><th scope="row"><a href="/p/${encodeURIComponent(arxiv_id)}">${title}</a></th>
              <td class="private-number">${opens}</td></tr>
          `)}</tbody>
        </table>
      </div>
    </section>
  `, {
    head: html`${privateScreenAssets}<link rel="stylesheet" href="/usage-figures.css">`,
    privateNavigation: privateNavigation("Owner only", "Usage figures", "/owner/usage",
      html`<path d="M4 4v16h16M8 16v-3m4 3V9m4 7V6"/>`),
  });
});
usageRoutes.post("/usage", unlockOwner);
