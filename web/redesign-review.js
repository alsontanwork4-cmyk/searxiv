import { html } from "hono/html";
import { deckPair, paperName } from "./blind-review.js";
import { carouselAssets } from "./deck.js";
import { privateScreenAssets } from "./private-screens.js";
import { page } from "./reader-shell.js";

/** @typedef {import("./review.js").ReviewEnv} ReviewEnv */
const path = "/review/redesigns";
const choices = ["Redesign", "Tie", "Published"];
const available = `
  FROM deck_redesigns r
  JOIN decks d ON d.charge_id = r.original_id
  JOIN published_decks p USING (arxiv_id, paper_version)
`;

/** @type {import("hono").Handler<ReviewEnv>} */
export const redesignVote = async c => {
  const { id, choice } = await c.req.parseBody();
  if (typeof id !== "string" || typeof choice !== "string" || !choices.includes(choice)) {
    return c.text("Select a version or a tie.", 400);
  }
  const result = await c.env.DB.prepare(`
    INSERT INTO redesign_votes (reviewer_id, charge_id, choice)
    SELECT ?, r.charge_id, ? ${available} WHERE r.charge_id = ?
    ON CONFLICT (reviewer_id, charge_id) DO UPDATE SET choice = excluded.choice
  `).bind(c.get("guest").id, choice, id).run();
  if (!result.meta.changes) return page(c, "Preview changed", html`
    <p role="alert">That preview is no longer available. Your pick was not saved.</p>
    <a href="${path}">Resume review</a>`, { status: 409 });
  return c.redirect(path, 303);
};

/** @type {import("hono").Handler<ReviewEnv>} */
export const redesignReview = async c => {
  /** @type {{ results: { id: string, paper: string, title: string, choice: string | null }[] }} */
  const { results: papers } = await c.env.DB.prepare(`
    SELECT r.charge_id AS id, p.arxiv_id AS paper,
           json_extract(p.content, '$.slides[0].originalTitle') AS title, v.choice
    ${available}
    LEFT JOIN redesign_votes v ON v.charge_id = r.charge_id AND v.reviewer_id = ?
    ORDER BY p.arxiv_id
  `).bind(c.get("guest").id).all();
  const pending = papers.filter(p => !p.choice);
  const selected = c.req.query("paper");
  const current = selected ? papers.find(p => p.paper === selected) : pending[0];
  const index = html`<h1>Redesigns</h1><p>Your picks are private. Voting leaves published papers unchanged.</p>
    <table class="private-table"><thead><tr><th>Paper</th><th>Your pick</th></tr></thead>
      <tbody>${papers.map(p => html`<tr>
        <th scope="row"><a href="${path}?paper=${encodeURIComponent(p.paper)}">${paperName(p.title)}</a></th>
        <td>${p.choice ?? "Waiting"}</td></tr>`)}
      </tbody>
    </table>`;
  const header = html`<header class="blind-head"><a href="/review">‹ Review queue</a>
    <strong>Private · ${papers.length - pending.length} of ${papers.length} checked</strong>
    ${current ? html`<a href="${path}?paper=all">All papers</a>` : pending.length ? html`<a href="${path}">Resume</a>` : ""}
  </header>`;
  let body = papers.length ? index : html`<h1>Redesigns</h1><p>No previews waiting.</p>`;
  if (current) {
    /** @type {{draft: string, published: string} | null} */
    const data = await c.env.DB.prepare(`
      SELECT r.content AS draft, p.content AS published ${available} WHERE r.charge_id = ?
    `).bind(current.id).first();
    if (!data) return c.redirect(path, 303);
    body = html`<h1 title="${current.title}">${paperName(current.title)}</h1>
      ${deckPair(current.paper, [data.draft, data.published], ["Redesign", "Published"])}
      <form class="blind-vote" method="post" action="${path}">
        <input type="hidden" name="id" value="${current.id}">
        <strong>Which reads better? Your pick stays private.</strong>
        <div>${choices.map(label => html`<button name="choice" value="${label}"
          aria-pressed="${String(current.choice === label)}">${label}</button>`)}</div>
      </form>`;
  }
  return page(c, "Redesigns", html`<section class="private-screen blind">${header}${body}</section>`,
    { head: html`${privateScreenAssets}${carouselAssets}<link rel="stylesheet" href="/blind-review.css">` });
};
