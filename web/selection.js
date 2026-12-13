import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { html } from "hono/html";
import schema from "../contract/deck.schema.json" with { type: "json" };
import { requireOwner, unlockOwner } from "./owner-access.js";
import { privateNavigation, privateScreenAssets } from "./private-screens.js";
import { page } from "./reader-shell.js";

/** @typedef {import("./ingest.js").IngestEnv} IngestEnv */
/** @typedef {import("./identity.js").GuestEnv & import("./owner-access.js").OwnerAccessEnv} OwnerEnv */
/** @typedef {{ arxivId: string, paperVersion: number, title: string, score: number,
 * reasons: string[], selected: boolean }} Selection */

const arxivIdPattern = new RegExp(schema.properties.arxivId.pattern);

/** @param {unknown} day @returns {day is string} */
export function validDay(day) {
  return typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0, 10) === day;
}

/** @param {Selection} record */
function validRecord(record) {
  return record && typeof record.arxivId === "string" && arxivIdPattern.test(record.arxivId) &&
    Number.isSafeInteger(record.paperVersion) && record.paperVersion > 0 &&
    typeof record.title === "string" && !!record.title.trim() &&
    Number.isSafeInteger(record.score) && typeof record.selected === "boolean" &&
    Array.isArray(record.reasons) && record.reasons.every((reason) => typeof reason === "string" && reason.trim());
}

/** @param {IngestEnv["Bindings"]["DB"]} db */
export async function dailyLimit(db) {
  const limit = await db.prepare("SELECT daily_limit FROM selection_settings WHERE id = 1").first("daily_limit");
  if (typeof limit !== "number") throw new Error("Missing daily selection limit.");
  return limit;
}

/** @param {IngestEnv["Bindings"]["DB"]} db @param {string} day @returns {Promise<Selection[] | null>} */
export async function selectionForDay(db, day) {
  const rows = await db.prepare("SELECT records FROM selection_days WHERE day = ?").bind(day).first("records");
  return typeof rows === "string" ? JSON.parse(rows) : null;
}

/** @type {Hono<IngestEnv>} */
export const selectionIngest = new Hono();

selectionIngest.get("/selection", async (c) => {
  c.header("Cache-Control", "private, no-store");
  return c.json({ limit: await dailyLimit(c.env.DB) });
});

// Store one day atomically within D1's 2 MB row limit.
selectionIngest.post("/selection", bodyLimit({ maxSize: 1_900_000 }), async (c) => {
  const data = await c.req.json().catch(() => null);
  const { day, records } = data ?? {};
  if (!validDay(day) || !Array.isArray(records) || !records.every(validRecord)) {
    return c.json({ error: "Provide a valid listing date and scored papers." }, 422);
  }
  await c.env.DB.prepare(`
    INSERT INTO selection_days (day, records) VALUES (?, ?)
    ON CONFLICT (day) DO UPDATE SET records = excluded.records
  `).bind(day, JSON.stringify(records)).run();
  return c.json({ day });
});

/** @type {Hono<OwnerEnv>} */
export const ownerSelection = new Hono();

ownerSelection.post("/selection", unlockOwner);
ownerSelection.post("/selection/limit", requireOwner, async (c) => {
  const origin = c.req.header("Origin");
  const foreignOrigin = origin && origin !== "null" && origin !== new globalThis.URL(c.req.url).origin;
  if (c.req.header("Sec-Fetch-Site") !== "same-origin" || foreignOrigin) return c.text("Forbidden.", 403);
  const body = await c.req.parseBody().catch(() => null);
  const limit = body?.limit;
  if (typeof limit !== "string" || !/^\d+$/.test(limit) || Number(limit) > 100) {
    return c.text("Enter a whole number from 0 to 100.", 422);
  }
  await c.env.DB.prepare("UPDATE selection_settings SET daily_limit = ? WHERE id = 1").bind(Number(limit)).run();
  return c.redirect("/owner/selection", 303);
});

/** @param {import("hono").Context<import("./identity.js").GuestEnv>} c @param {boolean} owner */
async function selectionPage(c, owner) {
  const db = c.env.DB;
  const limit = owner ? await dailyLimit(db) : null;
  /** @type {[string][]} */
  const days = await db.prepare("SELECT day FROM selection_days ORDER BY day DESC").raw();
  const day = c.req.query("day") ?? days[0]?.[0];
  const records = day === undefined ? [] : await selectionForDay(db, day);
  if (!records) return c.notFound();
  return page(c, "Paper selection", html`
    <section class="private-screen" aria-labelledby="selection-title">
      <header class="private-page-header">
        <h1 id="selection-title">Paper selection</h1>
        <p>${owner ? html`<a href="/owner/pipeline">Pipeline</a> · <a href="/owner/usage">Usage figures</a>`
          : html`<a href="/review">Review queue</a>`}</p>
      </header>
      ${owner ? html`<form method="post" action="/owner/selection/limit">
        <p><label>Papers per day <input type="number" name="limit" min="0" max="100" value="${limit}" required></label>
          <button class="button-primary" type="submit">Save limit</button></p>
        <p role="status">The next run will select up to ${limit} ${limit === 1 ? "paper" : "papers"}.</p>
      </form>` : ""}
      ${day ? html`
        <form method="get">
          <p><label>Listing date <select name="day">
            ${days.map(([date]) => html`<option${date === day ? " selected" : ""}>${date}</option>`)}
          </select></label>
            <button type="submit">View day</button></p>
        </form>
        ${records.length ? html`
          <div class="private-table-scroll" role="region" aria-label="Daily paper scores" tabindex="0">
            <table class="private-table selection-table">
              <caption>Paper scores for ${day}</caption>
              <thead><tr>
                <th scope="col">Paper</th><th scope="col" class="private-number">Score</th>
                <th scope="col">Decision</th><th scope="col">Reasons</th>
              </tr></thead>
              <tbody>${records.map(({ arxivId, paperVersion, title, score, reasons, selected }) => html`
                <tr>
                  <th scope="row">
                    <a href="https://arxiv.org/abs/${arxivId}v${paperVersion}">
                      ${title === "[redacted]" ? "" : html`${title}<br>`}${arxivId}v${paperVersion}
                    </a>
                  </th>
                  <td class="private-number">${score}</td>
                  <td>${selected ? "Selected" : "Skipped"}</td>
                  <td>${reasons.join(" ")}</td>
                </tr>`)}
              </tbody>
            </table>
          </div>` : html`<p>No papers were listed on ${day}.</p>`}
      ` : html`<p>No listings yet.</p>`}
    </section>
  `, {
    head: privateScreenAssets,
    privateNavigation: privateNavigation(owner ? "Owner only" : "Reviewers only", "Paper selection", c.req.path,
      html`<path d="M4 6h16M4 12h16M4 18h10"/>`),
  });
}

ownerSelection.get("/selection", requireOwner, (c) => selectionPage(c, true));

/** @type {import("hono").Handler<import("./review.js").ReviewEnv>} */
export const reviewSelection = (c) => selectionPage(c, false);
