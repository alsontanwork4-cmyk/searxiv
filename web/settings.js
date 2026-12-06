import { Hono } from "hono";
import { csrf } from "hono/csrf";
import { html } from "hono/html";
import { accountDeletionAssets, accountDeletionControl } from "./account-deletion.js";
import { accountControl } from "./google-sign-in.js";
import { displayNameMaxLength, parseGuestUpdate, sortOptions, tabOptions, updateGuest } from "./identity.js";
import { page } from "./reader-shell.js";
import { saveTheme, themeForm } from "./theme.js";

/** @typedef {import("./identity.js").GuestEnv} GuestEnv */

/** @type {Hono<GuestEnv>} */
export const settingsRoutes = new Hono();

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
 * @param {import("hono").Context<GuestEnv>} c
 * @param {{ saved?: boolean, error?: string }} [feedback]
 */
function guestSettingsForm(c, { saved = false, error } = {}) {
  const guest = c.get("guest");
  return html`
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
      <button class="button-primary" type="submit">Save settings</button>
    </form>
  `;
}

/**
 * @param {import("hono").Context<GuestEnv>} c
 * @param {{ saved?: boolean, error?: string }} [feedback]
 * @param {200 | 400 | 404} [status]
 */
async function settingsPage(c, feedback, status = 200) {
  return page(c, "Settings", html`
    <h1>Settings</h1>
    ${accountControl(c)}
    ${await accountDeletionControl(c)}
    ${themeForm(c)}
    ${guestSettingsForm(c, feedback)}
    <p><button type="button" data-show-shortcuts aria-haspopup="dialog" hidden>Keyboard shortcuts</button></p>
    <footer class="settings-footer">
      <nav aria-label="Legal">
        <a href="/privacy">Privacy</a>
        <a href="/terms">Terms</a>
      </nav>
    </footer>
  `, { status, head: c.get("guest").account ? accountDeletionAssets : undefined });
}

settingsRoutes.get("/settings", (c) => settingsPage(c, { saved: c.req.query("saved") === "1" }));

settingsRoutes.post("/settings", csrf(), async (c) => {
  c.header("Cache-Control", "private, no-store");
  const body = await c.req.parseBody().catch(() => null);
  if (body && Object.hasOwn(body, "theme")) return saveTheme(c, body.theme, body.returnTo);
  const { update, error } = parseGuestUpdate({
    displayName: body?.displayName ?? "",
    preferences: { defaultTab: body?.defaultTab ?? "", defaultSort: body?.defaultSort ?? "" },
  });
  if (!update) return settingsPage(c, { error }, 400);

  const updated = await updateGuest(c.env.DB, c.get("guest").id, update);
  if (!updated) return settingsPage(c, { error: "Guest profile not found." }, 404);
  return c.redirect("/settings?saved=1", 303);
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
  <p>Placeholder for the owner's review.</p>
`));
