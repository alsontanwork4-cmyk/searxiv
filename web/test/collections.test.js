import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { startGoogleApp } from "./fixtures/google.js";
import { expect, visitorUserAgent, withBrowserPage } from "./local-app.js";

const collectionsPath = "/api/library/collections";
const paper = "2612.00001";
const title = "Selective Caching for Repeated Requests";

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

/** @param {string} name @param {string} cookie */
function createCollection(name, cookie) {
  return request(collectionsPath, cookie, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name }),
  });
}

test("an account holder can create a named collection that only their account can list", async () => {
  const account = await signIn("new-collection");
  const created = await createCollection("  Cache designs & notes  ", account);
  assert.equal(created.status, 201);
  const { id, name } = await created.json();
  assert.ok(id);
  assert.equal(name, "Cache designs & notes");
  const listed = await request(collectionsPath, await signIn("new-collection"));
  assert.equal(listed.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(await listed.json(), { items: [{ id, name }] });

  const other = await signIn("another-account");
  assert.deepEqual(await (await request(collectionsPath, other)).json(), { items: [] });
  assert.equal((await createCollection("  ", account)).status, 400);
  assert.equal((await createCollection("Reading List", account)).status, 400);
  assert.equal((await createCollection("cache designs & notes", account)).status, 409);

  const guest = responseCookie(await request("/api/me"), "__Host-searxiv-guest");
  assert.equal((await createCollection("Guest picks", guest)).status, 401);
  assert.equal((await request(collectionsPath, guest)).status, 401);
});

test("a paper can be saved to several collections and removed from only one", async () => {
  const account = await signIn("organise-papers");
  const { id: caching } = await (await createCollection("Caching", account)).json();
  const { id: systems } = await (await createCollection("Systems", account)).json();
  const cachingPath = `${collectionsPath}/${caching}`;
  const systemsPath = `${collectionsPath}/${systems}`;
  const readingList = `/api/library/saves?paper=${paper}`;
  const savedPaper = { arxivId: paper, title };
  const opened = await request(cachingPath, account);
  assert.equal(opened.status, 200);
  assert.deepEqual(await opened.json(), {
    id: caching, name: "Caching", items: [],
  });

  const other = await signIn("other-collections");
  assert.equal((await request(cachingPath, other)).status, 404);
  assert.equal((await request(`${cachingPath}/papers/${paper}`, other, { method: "PUT" })).status, 404);
  assert.equal((await request(`${cachingPath}/papers/2612.99999`, account, { method: "PUT" })).status, 404);
  for (const path of [cachingPath, systemsPath, systemsPath]) {
    assert.equal((await request(`${path}/papers/${paper}`, account, { method: "PUT" })).status, 204);
  }
  assert.deepEqual(await (await request(`${collectionsPath}?paper=${paper}`, account)).json(), {
    items: [
      { id: caching, name: "Caching", saved: true },
      { id: systems, name: "Systems", saved: true },
    ],
  });
  assert.deepEqual(await (await request(readingList, account)).json(), { account: true, saved: [] });
  assert.equal((await request(`/api/library/saves/${paper}`, account, { method: "PUT" })).status, 204);
  assert.deepEqual(await (await request(cachingPath, account)).json(), {
    id: caching, name: "Caching", items: [savedPaper],
  });

  assert.equal((await request(`${cachingPath}/papers/${paper}`, other, { method: "DELETE" })).status, 404);
  assert.equal((await request(`${cachingPath}/papers/${paper}`, account, { method: "DELETE" })).status, 204);
  assert.deepEqual(await (await request(cachingPath, account)).json(), { id: caching, name: "Caching", items: [] });
  assert.deepEqual(await (await request(systemsPath, account)).json(), {
    id: systems, name: "Systems", items: [savedPaper],
  });
  assert.deepEqual(await (await request(readingList, account)).json(), { account: true, saved: [paper] });

  const settings = await (await request("/settings", account)).text();
  const confirmation = settings.match(/name="confirmation" value="([\w-]+)"/)?.[1];
  assert.ok(confirmation);
  const deleted = await request("/api/me", account, {
    method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ confirmation }),
  });
  assert.equal(deleted.status, 204);
  const newAccount = await signIn("organise-papers");
  assert.deepEqual(await (await request(collectionsPath, newAccount)).json(), { items: [] });
  assert.equal((await request(systemsPath, newAccount)).status, 404);
});

/** @param {import("playwright").Page} page @param {string} subject */
async function signInInBrowser(page, subject) {
  await app.followGoogleInBrowser(page, subject);
  await page.goto(`${app.origin}/settings`);
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await expect(page.getByText("Signed in with Google.", { exact: true })).toBeVisible();
}

test("a phone reader creates and opens a named collection in the Library", async () => {
  await withBrowserPage(async (page) => {
    await signInInBrowser(page, "collection-library");
    await page.goto(`${app.origin}/library`);
    await expect(page.getByRole("tab", { name: "Reading List" })).toHaveAttribute("aria-selected", "true");
    await page.getByRole("tab", { name: "Collections" }).click();
    await expect(page.getByRole("tabpanel", { name: "Collections" })).toBeVisible();
    await page.getByRole("button", { name: "New collection" }).click();
    const sheet = page.getByRole("dialog", { name: "New collection" });
    await expect(sheet).toBeVisible();
    await sheet.getByRole("textbox", { name: "Collection name" }).fill("Cache designs & notes");
    await sheet.getByRole("button", { name: "Create collection" }).click();
    await expect(page.getByRole("heading", { name: "Cache designs & notes" })).toBeVisible();
    await expect(page.getByText("No papers in this collection yet.")).toBeVisible();
    await page.getByRole("link", { name: "All collections" }).click();
    await page.getByRole("link", { name: "Cache designs & notes" }).click();
    await expect(page.getByRole("heading", { name: "Cache designs & notes" })).toBeVisible();
  }, { userAgent: visitorUserAgent, viewport: { width: 390, height: 844 } });
});

test("a signed-in phone reader sees each of the four Library tabs on one line", async () => {
  await withBrowserPage(async (page) => {
    await signInInBrowser(page, "collection-tabs");
    await page.goto(`${app.origin}/library`);
    const tabs = page.getByRole("tablist", { name: "Library" }).getByRole("tab");
    await expect(tabs).toHaveText(["Reading List", "Collections", "Liked", "Recently read"]);
    const lines = await tabs.evaluateAll((all) => all.map((tab) => {
      const label = tab.querySelector("span") ?? tab;
      const style = getComputedStyle(label);
      const text = label.clientHeight - Number.parseFloat(style.paddingTop) - Number.parseFloat(style.paddingBottom);
      return Math.round(text / Number.parseFloat(style.lineHeight));
    }));
    assert.deepEqual(lines, [1, 1, 1, 1]);
    const [first, last] = await Promise.all([tabs.first().boundingBox(), tabs.last().boundingBox()]);
    assert.ok(first && last && first.x >= 0 && last.x + last.width <= 390, "The tab row fits the phone.");
  }, { userAgent: visitorUserAgent, viewport: { width: 390, height: 844 } });
});

test("a reader chooses collections while saving and removes a paper in the Library", async () => {
  await withBrowserPage(async (page) => {
    await signInInBrowser(page, "collection-picker");
    for (const name of ["Caching", "Systems"]) {
      const created = await page.request.post(`${app.origin}${collectionsPath}`, {
        headers: { origin: app.origin, "sec-fetch-site": "same-origin" }, data: { name },
      });
      assert.equal(created.status(), 201);
    }

    await page.goto(app.origin);
    const card = page.getByRole("article", { name: title });
    await card.getByRole("button", { name: "More options" }).click();
    const more = page.getByRole("dialog", { name: title });
    const choose = more.getByRole("button", { name: "Save to collection" });
    await choose.click();
    const picker = page.getByRole("dialog", { name: "Save to collection" });
    const caching = picker.getByRole("checkbox", { name: "Caching" });
    const systems = picker.getByRole("checkbox", { name: "Systems" });
    await expect(picker.getByRole("checkbox", { name: "Reading List" })).not.toBeChecked();
    await caching.click();
    await expect(caching).toBeChecked();
    await systems.click();
    await expect(systems).toBeChecked();
    await picker.getByRole("button", { name: "Close" }).click();
    await expect(choose).toBeFocused();
    await more.getByRole("button", { name: "Close" }).click();

    const bookmark = card.getByRole("button", { name: "Save paper", exact: true });
    await expect(bookmark).toHaveAttribute("aria-pressed", "false");
    await bookmark.click();
    await expect(bookmark).toHaveAttribute("aria-pressed", "true");

    await page.goto(`${app.origin}/p/${paper}`);
    // The paper page carries the same post actions as the feed: collections sit under More options.
    await page.getByRole("button", { name: "More options" }).click();
    await page.getByRole("dialog", { name: title }).getByRole("button", { name: "Save to collection" }).click();
    await expect(caching).toBeChecked();
    await expect(systems).toBeChecked();
    await expect(picker.getByRole("checkbox", { name: "Reading List" })).toBeChecked();
    await page.goto(`${app.origin}/flow?id=${paper}`);
    await page.getByRole("button", { name: "More options" }).click();
    await page.getByRole("dialog", { name: "More options" }).getByRole("button", { name: "Save to collection" }).click();
    await expect(systems).toBeChecked();
    await picker.getByRole("link", { name: "Manage collections" }).click();

    const collections = page.getByRole("tabpanel", { name: "Collections" });
    await collections.getByRole("link", { name: "Caching" }).click();
    const collectionPaper = collections.getByRole("link", { name: title });
    await expect(collectionPaper).toBeVisible();
    await expect(collectionPaper).toHaveCSS("min-block-size", "56px");
    await collections.getByRole("button", { name: `Remove ${title}` }).click();
    await expect(collections.getByText("No papers in this collection yet.")).toBeVisible();
    await collections.getByRole("link", { name: "All collections" }).click();
    await collections.getByRole("link", { name: "Systems" }).click();
    await expect(collections.getByRole("link", { name: title })).toBeVisible();
    await page.getByRole("tab", { name: "Reading List" }).click();
    const readingListPaper = page.getByRole("tabpanel", { name: "Reading List" }).getByRole("link", { name: title });
    await expect(readingListPaper).toBeVisible();
    await expect(readingListPaper).toHaveCSS("min-block-size", "56px");
  }, { userAgent: visitorUserAgent });
});
