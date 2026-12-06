import assert from "node:assert/strict";
import { test } from "node:test";
import { baseUrl, expect, observeBeforeResponse, useLocalApp, visitorWriteHeaders, withBrowserPage } from "./local-app.js";

useLocalApp();

const arxivId = "2612.00001";
const likesPath = "/api/reactions/likes";

async function guestCookie() {
  const profile = await fetch(`${baseUrl}/api/me`);
  const [cookie] = profile.headers.getSetCookie();
  assert.ok(cookie);
  return cookie.split(";")[0];
}

test("a script with a guest cookie can read likes but cannot write them", async () => {
  const headers = { cookie: await guestCookie() };
  const write = await fetch(`${baseUrl}${likesPath}/${arxivId}`, { method: "PUT", headers });
  assert.equal(write.status, 403);
  assert.equal(write.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(await write.json(), { error: "Open searxiv in a browser to make changes." });

  const read = await fetch(`${baseUrl}${likesPath}?paper=${arxivId}`, { headers });
  assert.equal(read.status, 200);
  assert.deepEqual(await read.json(), { items: [{ arxivId, liked: false, count: 0 }] });
});

test("a headless browser sees a refused like and the card restores the previous count", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/p/${arxivId}`);
    const like = page.getByRole("button", { name: "Like", exact: true, pressed: false });
    const liked = page.getByRole("button", { name: "Like", exact: true, pressed: true });
    const originalCount = page.getByText("0 likes", { exact: true });
    await expect(like).toBeEnabled();
    await expect(originalCount).toBeVisible();

    const write = await observeBeforeResponse(page, `${baseUrl}${likesPath}/${arxivId}`, async () => {
      await like.click();
      await expect(liked).toBeVisible();
      await expect(page.getByText("1 like", { exact: true })).toBeVisible();
    });
    assert.equal(write.status(), 403);
    const alert = page.getByRole("alert").filter({ hasText: "Open searxiv in a browser to make changes." });
    await expect(alert).toBeVisible();
    await expect(like).toBeEnabled();
    await expect(originalCount).toBeVisible();
  });
});

test("a write requires an existing guest cookie even with same-origin browser headers", async () => {
  const headers = visitorWriteHeaders(`${(await guestCookie()).split("=")[0]}=expired`);
  const write = await fetch(`${baseUrl}${likesPath}/${arxivId}`, { method: "PUT", headers });
  assert.equal(write.status, 403);
  assert.deepEqual(await write.json(), { error: "Reload searxiv with cookies enabled to make changes." });
});

test("a guest can make 20 like writes per minute, including concurrent requests", async () => {
  const cookie = await guestCookie();
  const otherCookie = await guestCookie();
  const remove = () => fetch(`${baseUrl}${likesPath}/${arxivId}`, {
    method: "DELETE",
    headers: visitorWriteHeaders(cookie),
  });

  for (let i = 0; i < 19; i += 1) assert.equal((await remove()).status, 200);
  const lastRequests = await Promise.all([remove(), remove()]);
  assert.deepEqual(lastRequests.map((response) => response.status).sort(), [200, 429]);

  const blocked = await fetch(`${baseUrl}${likesPath}/${arxivId}`, {
    method: "PUT",
    headers: visitorWriteHeaders(cookie),
  });
  assert.equal(blocked.status, 429);
  assert.equal(blocked.headers.get("cache-control"), "private, no-store");
  const retryAfter = Number(blocked.headers.get("retry-after"));
  assert.ok(Number.isInteger(retryAfter) && retryAfter >= 1 && retryAfter <= 60);
  assert.deepEqual(await blocked.json(), { error: "Too many changes. Wait a moment and try again." });

  const read = await fetch(`${baseUrl}${likesPath}?paper=${arxivId}`, { headers: { cookie } });
  assert.deepEqual(await read.json(), { items: [{ arxivId, liked: false, count: 0 }] });

  const otherWrite = await fetch(`${baseUrl}${likesPath}/${arxivId}`, {
    method: "DELETE",
    headers: visitorWriteHeaders(otherCookie),
  });
  assert.equal(otherWrite.status, 200);
});
