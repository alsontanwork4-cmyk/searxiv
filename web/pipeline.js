import { Hono } from "hono";
import { html } from "hono/html";
import { dateLabel } from "./feed-session.js";
import { requireOwner, unlockOwner } from "./owner-access.js";
import { privateNavigation, privateScreenAssets } from "./private-screens.js";
import { page } from "./reader-shell.js";
import { dailyLimit, selectionForDay, validDay } from "./selection.js";

/** @typedef {import("./identity.js").GuestEnv & import("./owner-access.js").OwnerAccessEnv} OwnerEnv */
/** @typedef {{day: string, cost: number, reserved: number, submitted: number}} Day */
/** @typedef {{run_id: string, outcome: string, message: string | null, reported_at: string}} Report */
/** @typedef {{arxiv_id: string, paper_version: number, title: string | null, cost: number, settled: number, submitted: number, cap: number | null, model: string | null, effort: string | null, tokens: number | null}} Charge */

const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 6 });
/** @param {number} micros */
function usd(micros) {
  return dollars.format(micros / 1_000_000);
}

// Include failed attempts and unsettled reservations. A deck paid for by a charge counts only once.
const costs = `
  SELECT c.created_at, c.arxiv_id, c.paper_version, c.cost_usd_micros AS cost,
         c.settled, c.daily_limit_usd_micros AS cap, c.model, c.effort, c.input_tokens + c.output_tokens AS tokens,
         (EXISTS (SELECT 1 FROM decks d WHERE d.charge_id = c.id)
          OR EXISTS (SELECT 1 FROM deck_attempts a WHERE a.charge_id = c.id)) AS submitted
  FROM pipeline_charges c
  UNION ALL
  SELECT submitted_at, arxiv_id, paper_version, cost_usd_micros, 1, NULL, NULL, NULL, NULL, 1
  FROM decks WHERE charge_id IS NULL
  UNION ALL
  SELECT submitted_at, arxiv_id, paper_version, cost_usd_micros, 1, NULL, NULL, NULL, NULL, 1
  FROM deck_attempts JOIN review_actions ON review_actions.id = deck_attempts.request_id
  WHERE charge_id IS NULL
`;

/** @param {string} day @param {Report[]} reports @param {string} today */
function runStatus(day, reports, today) {
  const scheduled = reports.filter((report) => report.run_id.startsWith(`weekday:${day}:`));
  const finished = scheduled.find((report) => report.outcome === "succeeded");
  if (finished) return html`<span class="run-ok">Finished ${finished.reported_at.slice(11, 16)}</span>`;
  if (!scheduled.length && [0, 6].includes(new Date(day).getUTCDay())) return "Weekend";
  if (!scheduled.length && day === today) return "No report yet";
  return html`<span class="run-missing">No successful run</span>`;
}

/** @type {Hono<OwnerEnv>} */
export const pipelineRoutes = new Hono();

pipelineRoutes.post("/pipeline", unlockOwner);
pipelineRoutes.get("/pipeline", requireOwner, async (c) => {
  const db = c.env.DB;
  const today = new Date().toISOString().slice(0, 10);
  const day = c.req.query("day") ?? today;
  if (!validDay(day) || day > today || day < "0001-01-01") return c.text("Invalid day.", 400);

  /** @type {import("@cloudflare/workers-types").D1Result<Day>} */
  const { results: days } = await db.prepare(`
    SELECT date(created_at) AS day, sum(cost) AS cost, sum(submitted) AS submitted,
           sum(CASE WHEN settled = 0 THEN cost ELSE 0 END) AS reserved
    FROM (${costs})
    WHERE created_at >= min(date(?1, 'start of month'), date(?1, '-6 days'))
      AND created_at < date(?1, 'start of month', '+1 month')
    GROUP BY date(created_at)
  `).bind(day).all();
  const month = days.filter((row) => row.day.startsWith(day.slice(0, 7)));
  const current = days.find((row) => row.day === day);
  /** @type {import("@cloudflare/workers-types").D1Result<Charge>} */
  const { results: charges } = await db.prepare(`
    SELECT entries.*, papers.title FROM (${costs}) entries LEFT JOIN papers USING (arxiv_id)
    WHERE created_at >= ?1 AND created_at < date(?1, '+1 day') ORDER BY created_at DESC
  `).bind(day).all();
  /** @type {import("@cloudflare/workers-types").D1Result<Report>} */
  const { results: reports } = await db.prepare(`
    SELECT * FROM pipeline_runs
    WHERE (reported_at >= date(?1, '-6 days') AND reported_at < date(?1, '+1 day'))
       OR (run_id LIKE 'weekday:%' AND substr(run_id, 9, 10) BETWEEN date(?1, '-6 days') AND ?1)
    ORDER BY reported_at DESC
  `).bind(day).all();
  const selection = await selectionForDay(db, day);
  const picked = selection?.filter((paper) => paper.selected) ?? [];
  const cap = charges.find((row) => row.cap)?.cap;
  const subscription = charges.some((row) => row.model && row.cap === null);
  const week = Array.from({ length: 7 }, (_, i) =>
    new Date(Date.parse(day) - i * 86_400_000).toISOString().slice(0, 10));
  const failures = reports.filter((report) => report.outcome !== "succeeded");

  return page(c, "Pipeline", html`
    <section class="private-screen pipeline-screen" aria-labelledby="pipeline-title">
      <header class="private-page-header">
        <h1 id="pipeline-title">Pipeline</h1>
        <p>The weekday run selects arXiv papers, writes decks and submits them for review. All times are UTC.</p>
      </header>
      <div class="pipeline-grid">
        <div class="pipeline-main">
          <section class="pipeline-summary">
            <h2>${day === today ? "Today’s run" : "Run"}, ${dateLabel(day)} ${runStatus(day, reports, today)}</h2>
            <dl>
              <div><dt>In the listing</dt><dd>${selection?.length ?? "—"}</dd></div>
              <div><dt>Selected</dt><dd>${selection ? picked.length : "—"}</dd></div>
              <div><dt>Submitted</dt><dd>${current?.submitted ?? 0}</dd></div>
              <div><dt>Daily cost</dt><dd>${usd(current?.cost ?? 0)}</dd></div>
            </dl>
            ${cap ? html`<progress aria-label="Daily spending limit" value="${current?.cost ?? 0}" max="${cap}"></progress>` : ""}
          </section>
          ${failures.length ? html`<section>
            <h2>Failed and stopped runs</h2>
            ${failures.map(({ run_id, reported_at, outcome, message }) => html`
              <p><strong class="run-missing">${reported_at.slice(0, 16)} · ${run_id.split(":")[0]} · ${outcome}</strong>
                ${message ? html`<span>${message}</span>` : ""}</p>
            `)}
          </section>` : ""}
          ${picked.length ? html`<table class="private-table">
            <caption>Why these papers</caption>
            <thead><tr><th scope="col">Paper</th><th scope="col" class="private-number">Score</th><th scope="col">Reasons</th></tr></thead>
            <tbody>${picked.slice(0, 5).map(({ arxivId, paperVersion, title, score, reasons }) => html`
              <tr><th scope="row">${title === "[redacted]" ? `${arxivId}v${paperVersion}` : title}</th><td class="private-number">${score}</td>
                <td>${reasons.map((reason) => html`<span class="pipeline-reason">${reason}</span>`)}</td></tr>
            `)}</tbody>
          </table>` : ""}
          <table class="private-table">
            <caption>Recent runs</caption>
            <thead><tr><th scope="col">Day</th><th scope="col">Weekday run</th>
              <th scope="col" class="private-number">Submitted</th><th scope="col" class="private-number">Cost</th></tr></thead>
            <tbody>${week.map((date) => {
              const row = days.find((item) => item.day === date);
              return html`<tr><th scope="row"><a href="?day=${date}"><time datetime="${date}">${dateLabel(date)}</time></a></th>
                <td>${runStatus(date, reports, today)}</td><td class="private-number">${row?.submitted ?? 0}</td>
                <td class="private-number">${usd(row?.cost ?? 0)}</td></tr>`;
            })}</tbody>
          </table>
          <table class="private-table">
            <caption>Deck costs</caption>
            <thead><tr><th scope="col">Paper</th><th scope="col">Status</th><th scope="col" class="private-number">Cost</th></tr></thead>
            <tbody>${charges.map((row) => html`
              <tr><th scope="row">${row.title}<small>${row.arxiv_id}v${row.paper_version}</small>
                ${row.model ? html`<small>${[row.model, row.effort].filter(Boolean).join(" · ")}</small>` : ""}</th>
                <td>${!row.settled ? "Reserved" : row.submitted ? "Submitted" : "No deck submitted"}</td>
                <td class="private-number">${row.model && row.cap === null ? "Subscription" : usd(row.cost)}
                  ${row.tokens !== null ? html`<small>${row.tokens} tokens</small>` : ""}</td></tr>
            `)}${!charges.length ? html`<tr><td colspan="3">No charges on this day.</td></tr>` : ""}</tbody>
          </table>
        </div>
        <div class="pipeline-controls">
          <h2>Controls</h2>
          <p>Papers per day · ${await dailyLimit(db)}</p>
          <a class="private-button" href="${selection ? `/owner/selection?day=${day}` : "/owner/selection"}">Paper selection</a>
          <h2>Spending</h2>
          <p>Daily limit · ${cap ? usd(cap) : subscription ? "None (subscription)" : "No reservation recorded"}</p>
          ${subscription ? html`<p>Dollar totals exclude subscription fees.</p>` : ""}
          <p>Monthly total for ${day.slice(0, 7)} <strong>${usd(month.reduce((sum, row) => sum + row.cost, 0))}</strong></p>
          <p>Totals include unsettled reservations. This month has ${usd(month.reduce((sum, row) => sum + row.reserved, 0))} reserved.</p>
          <form method="get"><label>View a day <input type="date" name="day" max="${today}" value="${day}" required></label>
            <button type="submit">Show</button></form>
          <a href="/owner/usage">Usage figures</a>
        </div>
      </div>
    </section>
  `, {
    head: html`${privateScreenAssets}<link rel="stylesheet" href="/pipeline.css">`,
    privateNavigation: privateNavigation("Owner only", "Pipeline", "/owner/pipeline",
      html`<circle cx="12" cy="12" r="9"/><path d="M15 9c-1-3-6-2-6 1s6 1 6 4-5 4-6 1m3-10v2m0 10v2"/>`),
  });
});
