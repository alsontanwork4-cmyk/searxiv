import { Hono } from "hono";
import { csrf } from "hono/csrf";
import { html } from "hono/html";
import { accountDeletionAssets, accountDeletionControl } from "./account-deletion.js";
import { topicPalette } from "./cover.js";
import { accountControl } from "./google-sign-in.js";
import { displayNameMaxLength, parseGuestUpdate, sortOptions, tabOptions, updateGuest } from "./identity.js";
import { topicChoices } from "./reactions.js";
import { page } from "./reader-shell.js";
import { isReviewer } from "./review.js";
import { sheetIcon } from "./reader-sheets.js";
import { readerTheme, saveTheme, themeOptions } from "./theme.js";

/** @typedef {import("./review.js").ReviewEnv} GuestEnv */

/** @type {Hono<GuestEnv>} */
export const settingsRoutes = new Hono();

const settingsTopicOrder = new Map([
  "Agents", "Reasoning", "Architectures", "Language", "Generative models", "RL & post-training",
  "Training & fine-tuning", "Inference & systems", "Multimodal", "Vision", "Scaling & theory",
  "Alignment", "Interpretability", "Robotics",
].map((topic, index) => [topic, index]));

/**
 * @param {string} name
 * @param {string} legend
 * @param {Record<string, string>} options
 * @param {string} selected
 * @param {boolean} [hideLegend]
 */
function choiceForm(name, legend, options, selected, hideLegend = false) {
  return html`
    <form class="settings-choice" method="post" action="/settings" data-save-choice>
      <input type="hidden" name="choice" value="${name}">
      <fieldset>
        <legend class="${hideLegend ? "settings-visually-hidden" : ""}">${legend}</legend>
        <div class="settings-options">
          ${Object.entries(options).map(([value, label]) => html`
            <label>
              <input id="settings-${name}-${value}" type="radio" name="${name}" value="${value}"
                ${value === selected ? "checked" : ""}>
              <span>${label}</span>
            </label>
          `)}
        </div>
      </fieldset>
      <button type="submit">${name === "theme" ? "Save theme" : "Save settings"}</button>
    </form>
  `;
}

/** @param {import("./reactions.js").TopicChoice[]} topics */
function topicSettings(topics) {
  const ordered = [...topics].sort((a, b) =>
    (settingsTopicOrder.get(a.topic) ?? settingsTopicOrder.size)
    - (settingsTopicOrder.get(b.topic) ?? settingsTopicOrder.size));
  return html`
    <section id="settings-topics" class="settings-section" aria-labelledby="topics-title">
      <h2 id="topics-title">Topics</h2>
      ${topics.length ? html`
        <p>Tap once to follow, again to mute, a third time to clear.</p>
        <div class="settings-topic-legend">
          <span><i aria-hidden="true"></i>Following</span>
          <span><s aria-hidden="true">Abc</s>Muted</span>
        </div>
        <div class="settings-topics">
          ${ordered.map(({ topic, state }) => html`
            <form method="post" action="/feed/topics">
              <input type="hidden" name="returnTo" value="settings">
              <input type="hidden" name="topic" value="${topic}">
              <button id="settings-topic-${encodeURIComponent(topic)}" class="settings-topic"
                name="state" value="${state === "followed" ? "muted" : state === "muted" ? "clear" : "followed"}"
                aria-description="${state === "followed" ? "Following" : state === "muted" ? "Muted" : "Neither followed nor muted"}">
                <span class="settings-topic-face" data-state="${state ?? "clear"}">
                  <span class="cover-topic-square" data-palette="${topicPalette(topic)}" aria-hidden="true"></span>
                  <span>${topic}</span>${state === "followed" ? sheetIcon("check") : ""}
                </span>
              </button>
            </form>
          `)}
        </div>
      ` : html`<p>No topics available yet.</p>`}
    </section>
  `;
}

const settingsSortOptions = { ...sortOptions, default: "Default", trending: "Trending" };

/**
 * @param {import("hono").Context<GuestEnv>} c
 * @param {{ saved?: boolean, error?: string }} [feedback]
 * @param {200 | 400 | 404} [status]
 */
async function settingsPage(c, feedback, status = 200) {
  const guest = c.get("guest");
  const [topics, totals, deleteAccount] = await Promise.all([
    topicChoices(c.env.DB, guest.id),
    c.env.DB.prepare(`
      SELECT (SELECT count(*) FROM reading_progress WHERE guest_id = ?1 AND finished = 1) AS read,
        (SELECT count(*) FROM likes WHERE guest_id = ?1) AS liked,
        (SELECT count(*) FROM reading_list_saves WHERE guest_id = ?1) AS saved
    `).bind(guest.id).first(),
    accountDeletionControl(c),
  ]);
  return page(c, "Settings", html`
    <div class="settings">
      <header class="settings-heading">
        <h1>Settings</h1>
        <p>${totals?.read ?? 0} read, ${totals?.liked ?? 0} liked${guest.account
          ? html`, ${totals?.saved ?? 0} saved. Your library follows you to any device you sign in on.`
          : ". Your reading stays on this device's guest profile."}</p>
      </header>
      <section id="account" class="settings-section settings-account" aria-labelledby="account-title">
        <h2 id="account-title">Account</h2>
        ${guest.account ? "" : html`<p>Sign in to save papers and download slides. Your likes, comments and history on this device move to your account.</p>`}
        ${accountControl(c)}
        ${guest.account && await isReviewer(c.env, guest.id)
          ? html`<p><a href="/review">Open review queue</a></p>` : ""}
      </section>
      <section class="settings-section" aria-labelledby="name-title">
        <h2 id="name-title">Your name</h2>
        <p>Shown on your comments.</p>
        <form class="settings-name" method="post" action="/settings" data-display-name>
          <label class="settings-visually-hidden" for="display-name">Display name</label>
          <input id="display-name" name="displayName" value="${guest.displayName}"
            required maxlength="${displayNameMaxLength}">
          <button type="submit">Save</button>
        </form>
        ${feedback?.error ? html`<p role="alert">${feedback.error}</p>` : ""}
        ${feedback?.saved ? html`<p role="status">Settings saved.</p>` : ""}
      </section>
      ${topicSettings(topics)}
      <section id="settings-feed" class="settings-section" aria-labelledby="feed-title">
        <h2 id="feed-title">Feed</h2>
        ${choiceForm("defaultTab", "Open the app on", tabOptions, guest.defaultTab)}
        ${choiceForm("defaultSort", "Default order", settingsSortOptions, guest.defaultSort)}
        <form method="post" action="/settings">
          <button class="settings-switch" id="settings-hide-read" type="submit" role="switch"
            aria-checked="${String(guest.hideRead === 1)}" aria-labelledby="hide-read-label" aria-describedby="hide-read-description"
            name="hideRead" value="${guest.hideRead === 1 ? "false" : "true"}">
            <span>
              <span id="hide-read-label">Hide papers I've read</span>
              <small id="hide-read-description">Papers leave your feed once you read past slide 1.</small>
            </span>
            <span class="settings-switch-track" aria-hidden="true"></span>
          </button>
        </form>
      </section>
      <section id="appearance" class="settings-section" aria-labelledby="appearance-title">
        <h2 id="appearance-title">Appearance</h2>
        ${choiceForm("theme", "Theme", themeOptions, readerTheme(c), true)}
      </section>
      <section class="settings-section" aria-labelledby="offline-title">
        <h2 id="offline-title">Offline</h2>
        <button class="settings-switch" type="button" role="switch" aria-checked="true" disabled
          aria-labelledby="offline-label" aria-describedby="offline-description" data-offline-switch>
          <span>
            <span id="offline-label">Keep recent decks on this device</span>
            <small id="offline-description">Up to ten recent decks stay readable without a connection.</small>
          </span>
          <span class="settings-switch-track" aria-hidden="true"></span>
        </button>
        <p role="alert" data-offline-switch-error hidden></p>
      </section>
      ${guest.account ? html`
        <section class="settings-section" aria-labelledby="delete-title">
          <h2 id="delete-title">Delete account</h2>
          <p>Removes your account, saves, collections and comments. This cannot be undone.</p>
          ${deleteAccount}
        </section>
      ` : ""}
      <footer class="settings-footer settings-section">
        <div class="settings-footer-actions">
          <nav aria-label="Legal">
            <a href="/privacy">Privacy</a>
            <a href="/terms">Terms</a>
          </nav>
          <button type="button" data-show-shortcuts aria-haspopup="dialog" hidden>Keyboard shortcuts</button>
        </div>
        <p>searxiv is an independent project. It is not affiliated with or endorsed by arXiv or Cornell University.</p>
      </footer>
    </div>
  `, { status, head: html`
    <meta name="referrer" content="same-origin">
    <link rel="stylesheet" href="/cover.css">
    <link rel="stylesheet" href="/settings.css">
    <script type="module" src="/settings.js"></script>
    ${guest.account ? accountDeletionAssets : ""}
  ` });
}

settingsRoutes.get("/settings", (c) => settingsPage(c, { saved: c.req.query("saved") === "1" }));

settingsRoutes.post("/settings", csrf(), async (c) => {
  c.header("Cache-Control", "private, no-store");
  const body = await c.req.parseBody().catch(() => null);
  if (body && Object.hasOwn(body, "theme")) {
    const returnTo = body.returnTo ?? (body.choice === "theme" ? `/settings#settings-theme-${body.theme}` : undefined);
    return saveTheme(c, body.theme, returnTo);
  }
  if (body?.hideRead === "true" || body?.hideRead === "false") {
    await c.env.DB.prepare("UPDATE guests SET hide_read = ? WHERE id = ?")
      .bind(body.hideRead === "true" ? 1 : 0, c.get("guest").id).run();
    return c.redirect("/settings#settings-hide-read", 303);
  }
  const { update, error } = parseGuestUpdate({
    displayName: body?.displayName,
    preferences: body && ("defaultTab" in body || "defaultSort" in body)
      ? { defaultTab: body.defaultTab, defaultSort: body.defaultSort } : undefined,
  });
  if (!update) return settingsPage(c, { error }, 400);

  const updated = await updateGuest(c.env.DB, c.get("guest").id, update);
  if (!updated) return settingsPage(c, { error: "Guest profile not found." }, 404);
  const target = body?.choice === "defaultTab" ? `#settings-defaultTab-${updated.defaultTab}`
    : body?.choice === "defaultSort" ? `#settings-defaultSort-${updated.defaultSort}` : "";
  return c.redirect(`/settings?saved=1${target}`, 303);
});

settingsRoutes.get("/privacy", (c) => page(c, "Privacy", html`
  <h1>Privacy</h1>
  <h2>Guest cookie</h2>
  <p>searxiv uses a guest cookie to keep your settings, likes and reading history available in this
    browser and to associate your comments with your display name.</p>
  <h2>Usage figures</h2>
  <p>searxiv counts daily visitors, deck opens, likes added, comments posted and first recorded deck
    completions. The owner sees aggregate daily totals and the most-opened decks.</p>
  <p>searxiv uses the guest cookie to count a browser once per UTC day and each deck it opens once
    that day. The usage records use temporary, day-specific fingerprints for these counts. Recording
    activity on a new UTC day replaces the previous fingerprints. Browser and request signals help
    filter automated traffic.</p>
`));

settingsRoutes.get("/terms", (c) => page(c, "Terms", html`
  <h1>Terms</h1>
  <p>searxiv explains research papers using AI-assisted summaries and illustrations.
    Check the linked paper for the original findings. Use the flag control to report errors.</p>
  <h2>Sources and credits</h2>
  <p>Paper titles, authors and abstracts come from <a href="https://arxiv.org/">arXiv</a>.
    Authors and other rights holders retain their rights in the papers and figures.</p>
  <p>Thank you to arXiv for use of its open access interoperability. This service was not reviewed
    or approved by, nor does it necessarily express or reflect the policies or opinions of, arXiv.</p>
`));
