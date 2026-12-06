import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { after, before, test } from "node:test";
import { startGoogleApp } from "./fixtures/google.js";
import { expect, visitorUserAgent, withBrowserPage } from "./local-app.js";

/** @type {Awaited<ReturnType<typeof startGoogleApp>>} */
let app;
before(async () => { app = await startGoogleApp(); });
after(async () => { await app?.close(); });

/** @param {string | URL} path @param {string} [cookie] @param {RequestInit} [init] */
function request(path, cookie, { headers, ...options } = {}) {
  return fetch(new globalThis.URL(path, app.origin), {
    ...options, redirect: "manual",
    headers: {
      "user-agent": visitorUserAgent, "sec-fetch-site": "same-origin", origin: app.origin,
      ...(cookie && { cookie }), ...headers,
    },
  });
}

/** @param {Response} response @param {string} name */
function responseCookie(response, name) {
  const cookie = response.headers.getSetCookie().find((value) => value.startsWith(`${name}=`));
  assert.ok(cookie, `expected a ${name} cookie`);
  return cookie.split(";")[0];
}

/** @param {string} subject */
async function signIn(subject) {
  const guest = responseCookie(await request("/api/me"), "__Host-searxiv-guest");
  const started = await request("/auth/google", guest, { method: "POST" });
  assert.equal(started.status, 303);
  const location = started.headers.get("location");
  assert.ok(location);
  const response = await request(app.authorize(location, { claims: { sub: subject } }), guest);
  assert.equal(response.status, 303);
  return responseCookie(response, "__Host-searxiv-session");
}

/** @param {import("playwright").Page} page @param {string} subject */
async function openSignedInSettings(page, subject) {
  const started = await page.request.post(`${app.origin}/auth/google`, {
    headers: { "sec-fetch-site": "same-origin", origin: app.origin }, maxRedirects: 0,
  });
  assert.equal(started.status(), 303);
  const callback = app.authorize(started.headers().location, { claims: { sub: subject } });
  const finished = await page.request.get(callback.href, { maxRedirects: 0 });
  assert.equal(finished.status(), 303);
  await page.goto(`${app.origin}/settings`);
}

test("Settings offers account deletion and cancelling leaves the account signed in", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${app.origin}/settings`);
    await expect(page.getByRole("button", { name: "Delete account", exact: true })).toHaveCount(0);

    await openSignedInSettings(page, "cancel-deletion");
    await expect(page.getByText("Signed in with Google.")).toBeVisible();
    const open = page.getByRole("button", { name: "Delete account", exact: true });
    await expect(open).toBeVisible();
    await open.click();
    const confirmation = page.getByRole("dialog", { name: "Delete account?" });
    await expect(confirmation).toBeVisible();
    const cancel = confirmation.getByRole("button", { name: "Cancel" });
    await expect(cancel).toBeFocused();
    await cancel.press("Enter");
    await expect(confirmation).toBeHidden();
    await expect(open).toBeFocused();
    await expect(page.getByText("Signed in with Google.")).toBeVisible();
    assert.equal((await (await page.request.get(`${app.origin}/api/me`)).json()).account, true);
  });
});

test("confirming deletion revokes every session and returns Settings to a fresh guest", async () => {
  const subject = "confirm-deletion";
  const otherSession = await signIn(subject);
  const account = await (await request("/api/me", otherSession)).json();
  await withBrowserPage(async (page) => {
    await page.goto(`${app.origin}/settings`);
    await page.getByRole("radio", { name: "Dark", exact: true }).check();
    await page.getByRole("button", { name: "Save theme" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await openSignedInSettings(page, subject);
    await page.getByRole("radio", { name: "Dark", exact: true }).check();
    await page.getByRole("button", { name: "Save theme" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

    await page.getByRole("button", { name: "Delete account", exact: true }).click();
    const confirm = page.getByRole("dialog", { name: "Delete account?" })
      .getByRole("button", { name: "Permanently delete account" });
    await expect(confirm).toBeVisible();
    await confirm.click();

    await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "system");
    await expect(page.getByRole("textbox", { name: "Display name" })).toHaveValue(/^Guest [0-9a-f]{8}$/);
    const profile = await (await page.request.get(`${app.origin}/api/me`)).json();
    assert.notEqual(profile.id, account.id);
    assert.equal(profile.account, undefined);
    assert.ok(!(await page.context().cookies(app.origin)).some(({ name }) => name === "__Host-searxiv-session"));
  }, { viewport: { width: 390, height: 844 } });

  const oldSession = await (await request("/api/me", otherSession)).json();
  assert.equal(oldSession.account, undefined);
  const newAccount = await (await request("/api/me", await signIn(subject))).json();
  assert.equal(newAccount.account, true);
  assert.notEqual(newAccount.id, account.id);
});

/** @param {string} session */
async function deletionConfirmation(session) {
  const settings = await request("/settings", session);
  assert.match(settings.headers.get("cache-control") ?? "", /no-store/);
  const field = (await settings.text()).match(/name="confirmation" value="([\w-]+)"/);
  assert.ok(field, "signed-in Settings provides a deletion confirmation");
  return field[1];
}

/** @param {string} session @param {string} [confirmation] @param {Record<string, string>} [headers] */
function deleteAccount(session, confirmation, headers = {}) {
  return request("/api/me", session, {
    method: "DELETE", headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify({ confirmation }),
  });
}

test("deletion rejects cross-origin requests and confirmation from a different session", async () => {
  const subject = "protect-account-deletion";
  const session = await signIn(subject);
  const secondSession = await signIn(subject);
  const confirmation = await deletionConfirmation(session);
  assert.equal((await deleteAccount(session, confirmation, {
    origin: "https://elsewhere.invalid", "sec-fetch-site": "cross-site",
  })).status, 403);
  assert.equal((await deleteAccount(session, confirmation, { origin: "https://elsewhere.invalid" })).status, 403);
  assert.equal((await deleteAccount(session)).status, 403);
  assert.equal((await deleteAccount(secondSession, confirmation)).status, 403);
  const guest = responseCookie(await request("/api/me"), "__Host-searxiv-guest");
  assert.equal((await deleteAccount(guest, confirmation)).status, 401);
  assert.equal((await (await request("/api/me", session)).json()).account, true);
  assert.equal((await (await request("/api/me", secondSession)).json()).account, true);
});

test("deleting an account removes its activity and leaves empty comments with the discussion intact", async () => {
  const subject = "delete-reader-activity";
  const session = await signIn(subject);
  const other = responseCookie(await request("/api/me"), "__Host-searxiv-guest");
  const paper = "2612.00001";
  const comments = `/api/papers/${paper}/comments`;
  const like = `/api/reactions/likes/${paper}`;
  const json = { "Content-Type": "application/json" };
  const profile = await request("/api/me", session, {
    method: "PATCH", headers: json,
    body: JSON.stringify({ displayName: "Old account name", preferences: { defaultTab: "topics", defaultSort: "longest" } }),
  });
  assert.equal(profile.status, 200);
  assert.equal((await request(like, other, { method: "PUT" })).status, 200);
  assert.deepEqual(await (await request(like, session, { method: "PUT" })).json(),
    { arxivId: paper, liked: true, count: 2 });
  const reading = await request(`/api/telemetry/reading/${paper}`, session, {
    method: "POST", headers: json, body: JSON.stringify({ paperVersion: 2, slide: 3 }),
  });
  assert.equal(reading.status, 204);
  assert.equal((await (await request("/api/library/recently-read", session)).json()).items[0].furthestSlide, 3);

  const followed = await request("/feed/topics", session, {
    method: "POST", body: new globalThis.URLSearchParams({ topic: "Efficient inference", state: "followed" }),
  });
  assert.equal(followed.status, 303);
  const topics = "/api/feed/personal?tab=topics";
  assert.equal((await (await request(topics, session)).json()).items[0].arxivId, paper);
  assert.equal((await request(`/api/reactions/hides/${paper}`, session, { method: "PUT" })).status, 200);
  assert.deepEqual((await (await request(topics, session)).json()).items, []);

  const posted = await request(comments, session, {
    method: "POST", headers: json, body: JSON.stringify({ body: "Account text to erase", slideIndex: 2 }),
  });
  assert.equal(posted.status, 201);
  const { id } = await posted.json();
  assert.equal((await request(comments, session, {
    method: "POST", headers: json, body: JSON.stringify({ body: "Another comment to erase" }),
  })).status, 201);
  const replied = await request(comments, other, {
    method: "POST", headers: json, body: JSON.stringify({ body: "A reply by another reader", parentId: id }),
  });
  assert.equal(replied.status, 201);
  const reply = await replied.json();
  assert.deepEqual(await (await request(`/api/comments/${reply.id}/like`, session, { method: "PUT" })).json(),
    { likes: 1, likedByMe: true });

  const confirmation = await deletionConfirmation(session);
  const deleted = await deleteAccount(session, confirmation);
  assert.equal(deleted.status, 204, await deleted.text());
  assert.equal((await deleteAccount(session, confirmation)).status, 401);

  const newSession = await signIn(subject);
  const fresh = await (await request("/api/me", newSession)).json();
  assert.match(fresh.displayName, /^Guest [0-9a-f]{8}$/);
  assert.deepEqual(fresh.preferences, { defaultTab: "for-you", defaultSort: "default" });
  assert.deepEqual(await (await request("/api/library/liked", newSession)).json(), { items: [] });
  assert.deepEqual(await (await request("/api/library/recently-read", newSession)).json(), { items: [] });
  assert.deepEqual((await (await request(topics, newSession)).json()).items, []);
  assert.equal((await (await request("/api/feed/personal", newSession)).json()).items[0].arxivId, paper);
  const { items } = await (await request(`/api/reactions/likes?paper=${paper}`, other)).json();
  assert.deepEqual(items, [{ arxivId: paper, liked: true, count: 1 }]);

  const discussion = await (await request(comments, other)).json();
  const tombstones = discussion.comments.filter(/** @param {{deleted: boolean}} comment */ (comment) => comment.deleted);
  assert.equal(tombstones.length, 2);
  assert.deepEqual(tombstones.find(/** @param {{id: string}} comment */ (comment) => comment.id === id), {
    id, body: "", displayName: null, slideIndex: null, parentId: null,
    deleted: true, mine: false, likes: 0, likedByMe: false,
  });
  assert.deepEqual(discussion.comments.find(/** @param {{id: string}} comment */ (comment) => comment.id === reply.id),
    { ...reply, likes: 0 });

  await withBrowserPage(async (page) => {
    await page.goto(`${app.origin}/p/${paper}#comments`);
    await expect(page.getByText("Comment deleted", { exact: true })).toHaveCount(2);
    await expect(page.getByRole("list", { name: "Replies" }).getByText("A reply by another reader")).toBeVisible();
    await expect(page.getByText("Old account name", { exact: true })).toHaveCount(0);
  });
});

test("deleting an account removes its Reading List and leaves another account's saves intact", async () => {
  const subject = "delete-reading-list";
  const session = await signIn(subject);
  const other = await signIn("keep-reading-list");
  const paper = "2612.00001";
  const saves = `/api/library/saves?paper=${paper}`;
  for (const account of [session, other]) {
    assert.equal((await request(`/api/library/saves/${paper}`, account, { method: "PUT" })).status, 204);
    assert.deepEqual(await (await request(saves, account)).json(), { account: true, saved: [paper] });
  }

  const deleted = await deleteAccount(session, await deletionConfirmation(session));
  assert.equal(deleted.status, 204, await deleted.text());
  assert.deepEqual(await (await request(saves, session)).json(), { account: false, saved: [] });
  assert.deepEqual(await (await request(saves, await signIn(subject))).json(), { account: true, saved: [] });
  assert.deepEqual(await (await request(saves, other)).json(), { account: true, saved: [paper] });
});

// Account ownership inventory. New reference columns need a deletion policy.
const accountOwnership = {
  "account_sessions.guest_id": "CASCADE",
  "collections.guest_id": "CASCADE", // Collection saves cascade through their collection.
  "comment_likes.guest_id": "CASCADE",
  "comment_reports.guest_id": "CASCADE",
  "comments.guest_id": "NO ACTION", // The deletion trigger empties comments and detaches the author.
  "google_accounts.guest_id": "CASCADE",
  "google_sign_ins.guest_id": "CASCADE",
  "guest_write_limits.guest_id": "CASCADE",
  "guests.id": "root",
  "likes.guest_id": "NO ACTION", // The deletion trigger removes legacy likes.
  "paper_hides.guest_id": "CASCADE",
  "paper_likes.guest_id": "CASCADE",
  "reading_list_saves.guest_id": "CASCADE",
  "reading_progress.guest_id": "CASCADE",
  "slide_flags.guest_id": "CASCADE",
  "topic_preferences.guest_id": "CASCADE",
};

/** @type {Record<string, string>} */
const exemptAccountReferences = {}; // Reference column to reason it can outlive deletion.

test("every account reference in the migrations has a deletion policy", async () => {
  const directory = new globalThis.URL("../migrations/", import.meta.url);
  using schema = new DatabaseSync(":memory:");
  for (const name of (await readdir(directory)).filter((name) => name.endsWith(".sql")).sort()) {
    schema.exec(await readFile(new globalThis.URL(name, directory), "utf8"));
  }

  const columns = schema.prepare(`
    SELECT t.name AS tableName, c.name AS columnName, fk."table" AS parent, fk.on_delete AS onDelete
    FROM sqlite_schema AS t JOIN pragma_table_info(t.name) AS c
    LEFT JOIN pragma_foreign_key_list(t.name) AS fk ON fk."from" = c.name
    WHERE t.type = 'table'
  `).all();
  const observed = Object.fromEntries(columns.flatMap(({ tableName, columnName, parent, onDelete }) => {
    const reference = `${tableName}.${columnName}`;
    if (reference === "guests.id") return [[reference, "root"]];
    if (parent === "guests" || parent === "google_accounts" || /(?:^|_)(?:guest|account)_id$/i.test(String(columnName))) {
      return [[reference, onDelete ?? "no foreign key"]];
    }
    return [];
  }));
  for (const [reference, reason] of Object.entries(exemptAccountReferences)) {
    assert.ok(reason.trim() && Object.hasOwn(observed, reference), `Explain why ${reference} is exempt`);
    delete observed[reference];
  }
  assert.deepEqual(observed, accountOwnership, "Update account deletion for every new account or guest reference");
});
