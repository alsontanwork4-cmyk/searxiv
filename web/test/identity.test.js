import assert from "node:assert/strict";
import { test } from "node:test";
import { baseUrl, choicesSaveOnChange, expect, useLocalApp, withBrowserPage } from "./local-app.js";

useLocalApp();

test("a first visit creates a guest with a long-lived HttpOnly cookie and a generated name", async () => {
  const response = await fetch(baseUrl);
  assert.equal(response.status, 200);
  const [cookie] = response.headers.getSetCookie();
  assert.ok(cookie, "the first visit sets a guest cookie");
  assert.match(cookie, /; HttpOnly(?:;|$)/i);
  assert.match(cookie, /; Path=\/(?:;|$)/i);
  const maxAge = /; Max-Age=(\d+)/i.exec(cookie);
  assert.ok(maxAge && Number(maxAge[1]) >= 365 * 24 * 60 * 60);
  assert.match(response.headers.get("cache-control") ?? "", /\bno-store\b/);

  const [identity] = cookie.split(";");
  const profile = await fetch(`${baseUrl}/api/me`, { headers: { cookie: identity } });
  assert.equal(profile.status, 200);
  assert.match(profile.headers.get("cache-control") ?? "", /\bno-store\b/);
  const { id, displayName } = await profile.json();
  assert.ok(id);
  assert.ok(!identity.endsWith(`=${id}`), "the profile id does not reveal the cookie token");
  assert.match(displayName, /^Guest [0-9a-f]{8}$/);
  assert.deepEqual(profile.headers.getSetCookie(), []);
});

test("profile updates persist across visits and apply only to the guest with that cookie", async () => {
  const guest = await fetch(`${baseUrl}/api/me`);
  const [cookie] = guest.headers.getSetCookie();
  const headers = { cookie: cookie.split(";")[0], "content-type": "application/json" };
  const initial = await guest.json();
  assert.deepEqual(initial.preferences, { defaultTab: "for-you", defaultSort: "default" });

  const updated = await fetch(`${baseUrl}/api/me`, {
    method: "PATCH",
    headers,
    body: JSON.stringify({ preferences: { defaultTab: "trending", defaultSort: "shortest" } }),
  });
  assert.equal(updated.status, 200);
  const preferences = { defaultTab: "trending", defaultSort: "shortest" };
  assert.deepEqual(await updated.json(), { ...initial, preferences });

  const partialUpdate = await fetch(`${baseUrl}/api/me`, {
    method: "PATCH",
    headers,
    body: JSON.stringify({ preferences: { defaultTab: "fresh" } }),
  });
  assert.equal(partialUpdate.status, 200);
  const expected = { ...initial, preferences: { defaultTab: "fresh", defaultSort: "shortest" } };
  assert.deepEqual(await partialUpdate.json(), expected);

  const paper = await fetch(`${baseUrl}/p/2612.00001`, { headers });
  assert.equal(paper.status, 200);
  assert.deepEqual(paper.headers.getSetCookie(), []);
  const returning = await fetch(`${baseUrl}/api/me`, { headers });
  assert.deepEqual(await returning.json(), expected);

  const otherGuest = await fetch(`${baseUrl}/api/me`);
  const otherProfile = await otherGuest.json();
  assert.notEqual(otherProfile.id, initial.id);
  assert.deepEqual(otherProfile.preferences, { defaultTab: "for-you", defaultSort: "default" });
});

test("a guest can update their display name through the profile API and invalid updates leave it intact", async () => {
  const url = `${baseUrl}/api/me`;
  const guest = await fetch(url);
  const [cookie] = guest.headers.getSetCookie();
  const headers = { cookie: cookie.split(";")[0], "content-type": "application/json" };
  const initial = await guest.json();

  const renamed = await fetch(url, {
    method: "PATCH",
    headers,
    body: JSON.stringify({ displayName: "Paper Reader" }),
  });
  assert.equal(renamed.status, 200);
  const expected = { ...initial, displayName: "Paper Reader" };
  assert.deepEqual(await renamed.json(), expected);

  const invalid = await fetch(url, {
    method: "PATCH",
    headers,
    body: JSON.stringify({ displayName: "   ", preferences: { defaultTab: "fresh" } }),
  });
  assert.equal(invalid.status, 400);
  assert.match((await invalid.json()).error, /display name/i);
  assert.deepEqual(await (await fetch(url, { headers })).json(), expected);
});

test("a guest can see and change their display name and preferences in Settings", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(baseUrl);
    const [cookie] = await page.context().cookies(baseUrl);
    assert.ok(cookie?.httpOnly);
    assert.ok(cookie.secure);
    await expect.poll(() => page.evaluate(() => globalThis.document.cookie)).not.toContain(`${cookie.name}=`);

    await page.getByRole("link", { name: "Settings" }).click();
    await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
    const displayName = page.getByRole("textbox", { name: "Display name" });
    const defaultTab = page.getByRole("group", { name: "Open the app on" });
    const defaultSort = page.getByRole("group", { name: "Default order" });
    const profileUrl = `${baseUrl}/api/me`;
    const initial = await (await page.request.get(profileUrl)).json();
    await expect(displayName).toHaveValue(/^Guest [0-9a-f]{8}$/);
    await expect(displayName).toHaveValue(initial.displayName);
    await expect(defaultTab.getByRole("radio", { name: "For you" })).toBeChecked();
    await expect(defaultSort.getByRole("radio", { name: "Default", exact: true })).toBeChecked();

    await displayName.fill("Paper & Pencil");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Settings saved.", { exact: true })).toBeVisible();
    const topics = defaultTab.getByRole("radio", { name: "Topics", exact: true });
    const longest = defaultSort.getByRole("radio", { name: "Longest" });
    await choicesSaveOnChange(page);
    await topics.click();
    await expect(page).toHaveURL(/#settings-defaultTab-topics$/);
    await choicesSaveOnChange(page);
    await longest.click();
    await expect(page).toHaveURL(/#settings-defaultSort-longest$/);
    await page.reload();

    await expect(displayName).toHaveValue("Paper & Pencil");
    await expect(topics).toBeChecked();
    await expect(longest).toBeChecked();
    assert.deepEqual(await (await page.request.get(profileUrl)).json(), {
      id: initial.id,
      displayName: "Paper & Pencil",
      preferences: { defaultTab: "topics", defaultSort: "longest" },
    });
  }, { viewport: { width: 375, height: 667 } });
});
