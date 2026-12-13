import { html } from "hono/html";
import { sha256 } from "hono/utils/crypto";
import { carouselAssets, renderDeck } from "./deck.js";
import { privateScreenAssets } from "./private-screens.js";
import { page } from "./reader-shell.js";

/** @typedef {import("./review.js").ReviewEnv} ReviewEnv */
/** @typedef {{attempt: number, paper: string, title: string, choice: string | null, vote: number | null}} Pair */

const path = "/review/blind";

/** @param {string} title */
export function paperName(title) {
  return title.split(": ", 1)[0] || title;
}

/** @param {string} paper @param {string[]} versions @param {string[]} labels */
export function deckPair(paper, versions, labels) {
  return html`
    <div class="blind-switch" role="group" aria-label="View a deck">
      <label><input type="radio" name="side" value="A" checked>${labels[0]}</label>
      <label><input type="radio" name="side" value="B">${labels[1]}</label>
    </div>
    <div class="blind-pair">
      ${versions.map((version, i) => renderDeck(
        { arxivId: paper, title: labels[i], likeCount: 0 }, JSON.parse(version),
        { preview: true, previewFooter: ({ navigation, counter }) => html`
          <div class="blind-controls"><strong>${labels[i]}</strong>${counter}${navigation}</div>` }
      ))}
    </div>`;
}

/** @param {import("hono").Context<ReviewEnv>} c */
async function session(c) {
  const reviewer = c.get("guest").id;
  const { results } = await c.env.DB.prepare(`
    SELECT p.arxiv_id AS paper, json_extract(p.content, '$.slides[0].originalTitle') AS title,
           a.request_id AS attempt, v.choice, v.rowid AS vote
    FROM published_decks p
    JOIN decks d USING (arxiv_id, paper_version)
    JOIN deck_attempts a ON a.request_id = (
      SELECT max(r.id) FROM review_actions r JOIN deck_attempts t ON t.request_id = r.id
      WHERE r.arxiv_id = p.arxiv_id AND r.paper_version = p.paper_version
    )
    JOIN pipeline_charges current_run ON current_run.id = d.charge_id
    JOIN pipeline_charges previous ON previous.id = a.charge_id
    LEFT JOIN blind_votes v ON v.attempt_id = a.request_id AND v.reviewer_id = ?
    WHERE previous.model = current_run.model AND previous.effort = current_run.effort
      AND previous.model = 'gpt-6.3-astra' AND previous.effort = 'medium'
  `).bind(reviewer).all();
  // Stable across reloads and devices. Keep the assignment bit off the ballot.
  const pairs = await Promise.all(/** @type {Pair[]} */ (results).map(async row => {
    const hash = await sha256(`blind:${reviewer}:${row.attempt}`);
    if (!hash) throw new Error("Could not assign comparison.");
    return { ...row, token: hash.slice(0, 24), earlier: parseInt(hash.slice(-1), 16) % 2 ? "A" : "B" };
  }));
  pairs.sort((a, b) => a.token.localeCompare(b.token));
  const done = pairs.filter(p => p.choice);
  const last = done.sort((a, b) => Number(b.vote) - Number(a.vote))[0];
  return { reviewer, pairs, done, last, current: pairs.find(p => !p.choice) };
}

/** @type {import("hono").Handler<ReviewEnv>} */
export const blindVote = async c => {
  const { token, choice } = await c.req.parseBody();
  const { reviewer, current, last } = await session(c);
  if (last && choice === "undo" && token === last.token) {
    await c.env.DB.prepare("DELETE FROM blind_votes WHERE reviewer_id = ? AND attempt_id = ?")
      .bind(reviewer, last.attempt).run();
  } else if (current && token === current.token && (choice === "A" || choice === "B" || choice === "tie")) {
    await c.env.DB.prepare("INSERT INTO blind_votes (reviewer_id, attempt_id, choice) VALUES (?, ?, ?) ON CONFLICT DO NOTHING")
      .bind(reviewer, current.attempt, choice).run();
  } else {
    return page(c, "Vote not saved", html`<p role="alert">This comparison has changed. Your vote was not saved.</p>
      <a href="${path}">Resume blind test</a>`, { status: 409 });
  }
  return c.redirect(path, 303);
};

/** @type {import("hono").Handler<ReviewEnv>} */
export const blindReview = async c => {
  const { pairs, done, last, current } = await session(c);
  const reveal = !current && c.req.query("results") === "1";
  const earlier = done.filter(p => p.choice === p.earlier).length;
  const ties = done.filter(p => p.choice === "tie").length;
  const header = html`<header class="blind-head">
    <a href="/review">‹ Review queue</a>
    <strong>Blind test · ${done.length} of ${pairs.length} judged</strong>
    ${last && !reveal ? html`<form method="post" action="${path}">
      <input type="hidden" name="token" value="${last.token}">
      <button name="choice" value="undo">Undo last vote</button>
    </form>` : ""}
  </header>`;
  const assets = html`${privateScreenAssets}<link rel="stylesheet" href="/blind-review.css">`;
  if (!current) return page(c, "Blind test", html`
    <section class="private-screen blind">${header}
      ${!done.length ? html`<h1>No pairs available</h1>` : !reveal ? html`
        <h1>All votes saved</h1><p>Your choices are private. The published decks are unchanged.</p>
        <a class="private-button button-primary" href="${path}?results=1">Reveal my results</a>
      ` : html`
        <h1>Your results</h1>
        <p>Earlier ${earlier} · Published ${done.length - earlier - ties} · Ties ${ties}</p>
        <table class="private-table">
          <thead><tr><th>Paper</th><th>Deck A</th><th>Deck B</th><th>Your pick</th></tr></thead>
          <tbody>${pairs.map(p => html`<tr><th scope="row" title="${p.title}">${paperName(p.title)}</th>
            <td>${p.earlier === "A" ? "Earlier" : "Published"}</td>
            <td>${p.earlier === "B" ? "Earlier" : "Published"}</td>
            <td><strong>${p.choice === "tie" ? "Tie" : p.choice}</strong></td></tr>`)}</tbody>
        </table>`}
    </section>`, { head: assets });

  /** @type {{ earlier: string, published: string } | null} */
  const data = await c.env.DB.prepare(`
    SELECT a.content AS earlier, p.content AS published
    FROM deck_attempts a JOIN review_actions r ON r.id = a.request_id
    JOIN published_decks p USING (arxiv_id, paper_version)
    WHERE a.request_id = ?
  `).bind(current.attempt).first();
  if (!data) return c.redirect(path, 303);
  return page(c, "Blind test", html`
    <section class="private-screen blind">${header}
      <h1 title="${current.title}">${paperName(current.title)}</h1>
      ${deckPair(current.paper, current.earlier === "A"
        ? [data.earlier, data.published] : [data.published, data.earlier], ["Deck A", "Deck B"])}
      <form class="blind-vote" method="post" action="${path}">
        <input type="hidden" name="token" value="${current.token}">
        <strong>Which deck explains the paper better?</strong>
        <div><button name="choice" value="A">A wins</button><button name="choice" value="tie">Tie</button>
          <button name="choice" value="B">B wins</button></div>
      </form>
    </section>`, { head: html`${carouselAssets}${assets}` });
};
