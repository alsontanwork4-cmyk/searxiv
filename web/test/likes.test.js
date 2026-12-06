import assert from "node:assert/strict";
import { test } from "node:test";
import {
  baseUrl, expect, observeBeforeResponse, useLocalApp, visitorUserAgent, visitorWriteHeaders, withBrowserPage,
} from "./local-app.js";

useLocalApp();

const arxivId = "2612.00001";
const likesPath = "/api/reactions/likes";

async function guestHeaders() {
  const profile = await fetch(`${baseUrl}/api/me`);
  const [cookie] = profile.headers.getSetCookie();
  assert.ok(cookie);
  return { cookie: cookie.split(";")[0] };
}

test("a guest can like a published paper once, and only their private state shows it as liked", async () => {
  const guest = await guestHeaders();
  const otherGuest = await guestHeaders();
  const setLike = (/** @type {string} */ method, /** @type {{ cookie: string }} */ headers) =>
    fetch(`${baseUrl}${likesPath}/${arxivId}`, { method, headers: visitorWriteHeaders(headers.cookie) });
  const readLikes = (/** @type {HeadersInit} */ headers) =>
    fetch(`${baseUrl}${likesPath}?paper=${arxivId}`, { headers });

  for (const response of await Promise.all([setLike("PUT", guest), setLike("PUT", guest)])) {
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { arxivId, liked: true, count: 1 });
  }

  for (const { headers, liked } of [{ headers: guest, liked: true }, { headers: otherGuest, liked: false }]) {
    const response = await readLikes(headers);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.deepEqual(await response.json(), { items: [{ arxivId, liked, count: 1 }] });
  }

  const publicFeed = await fetch(`${baseUrl}/api/feed`, { headers: guest });
  const otherPublicFeed = await fetch(`${baseUrl}/api/feed`, { headers: otherGuest });
  assert.match(publicFeed.headers.get("cache-control") ?? "", /\bpublic\b/);
  assert.deepEqual(publicFeed.headers.getSetCookie(), []);
  assert.deepEqual(await publicFeed.json(), await otherPublicFeed.json());

  assert.deepEqual(await (await setLike("PUT", otherGuest)).json(), { arxivId, liked: true, count: 2 });
  for (const response of await Promise.all([setLike("DELETE", guest), setLike("DELETE", guest)])) {
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { arxivId, liked: false, count: 1 });
  }
  assert.deepEqual(await (await setLike("DELETE", otherGuest)).json(), { arxivId, liked: false, count: 0 });
});

test("the Like button changes the count immediately and the saved state follows the guest across pages", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(baseUrl);
    const card = page.getByRole("article", { name: "Selective Caching for Repeated Requests" });
    const like = card.getByRole("button", { name: "Like", exact: true, pressed: false });
    await expect(like).toBeEnabled();
    await expect(card.getByText("0 likes", { exact: true })).toBeVisible();

    const saveUrl = `${baseUrl}${likesPath}/${arxivId}`;
    const saved = await observeBeforeResponse(page, saveUrl, async () => {
      await like.press("Enter");
      await expect(card.getByText("1 like", { exact: true }), "count updates before the save response").toBeVisible();
      await expect(card.getByRole("button", { name: "Like", exact: true, pressed: true })).toBeVisible();
    });
    assert.equal(saved.request().method(), "PUT");
    assert.equal(saved.status(), 200);

    await page.reload();
    await expect(card.getByRole("button", { name: "Like", exact: true, pressed: true })).toBeEnabled();
    await expect(card.getByText("1 like", { exact: true })).toBeVisible();

    await card.getByRole("link", { name: "Selective Caching for Repeated Requests" }).click();
    const unlike = page.getByRole("button", { name: "Like", exact: true, pressed: true });
    const [removed] = await Promise.all([
      page.waitForResponse((response) => response.url() === saveUrl && response.request().method() === "DELETE"),
      unlike.click(),
    ]);
    assert.equal(removed.status(), 200);
    await page.reload();
    await expect(page.getByRole("button", { name: "Like", exact: true, pressed: false })).toBeEnabled();
    await expect(page.getByText("0 likes", { exact: true })).toBeVisible();
  }, { userAgent: visitorUserAgent });
});

test("a touch guest can like and unlike by double-tapping a slide", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/p/${arxivId}`);
    const slide = page.getByRole("group", { name: "1 of 8" });
    const like = page.getByRole("button", { name: "Like", exact: true, pressed: false });
    await expect(like).toBeEnabled();
    await slide.scrollIntoViewIfNeeded();
    const box = await slide.boundingBox();
    assert.ok(box);
    const touch = await page.context().newCDPSession(page);
    const point = { x: box.x + box.width - 20, y: box.y + 20 };
    let tapTime = Date.now() / 1_000;
    async function tap() {
      // Keep each gesture's timing independent of delays between test commands.
      await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point], timestamp: tapTime });
      await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [], timestamp: tapTime + 0.05 });
      tapTime += 0.12;
    }

    await tap();
    await expect(like).toBeEnabled();
    await tap();
    const liked = page.getByRole("button", { name: "Like", exact: true, pressed: true });
    await expect(liked).toBeEnabled();
    await expect(page.getByText("1 like", { exact: true })).toBeVisible();
    await expect(slide).toBeVisible();

    await tap();
    await tap();
    await expect(like).toBeEnabled();
    await expect(page.getByText("0 likes", { exact: true })).toBeVisible();
  }, { userAgent: visitorUserAgent, hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
});

test("the Library lists the guest's liked papers and removes them when unliked", async () => {
  await withBrowserPage(async (page) => {
    const title = "Selective Caching for Repeated Requests";
    const empty = page.getByText("You haven't liked any papers yet.", { exact: true });
    await page.goto(baseUrl);
    await page.getByRole("link", { name: "Library" }).click();
    await expect(page.getByRole("heading", { name: "Liked papers" })).toBeVisible();
    await expect(empty).toBeVisible();

    await page.getByRole("link", { name: "Feed" }).click();
    const like = page.getByRole("button", { name: "Like", exact: true, pressed: false });
    await like.click();
    const liked = page.getByRole("button", { name: "Like", exact: true, pressed: true });
    await expect(liked).toBeEnabled();

    await page.getByRole("link", { name: "Library" }).click();
    const paperLink = page.getByRole("link", { name: title });
    await expect(paperLink).toBeVisible();
    const jsonUrl = `${baseUrl}/api/library/liked`;
    const ownList = await page.request.get(jsonUrl);
    assert.equal(ownList.status(), 200);
    assert.equal(ownList.headers()["cache-control"], "private, no-store");
    assert.deepEqual(await ownList.json(), { items: [{ arxivId, title }] });
    const otherList = await fetch(jsonUrl, { headers: await guestHeaders() });
    assert.deepEqual(await otherList.json(), { items: [] });

    await paperLink.click();
    await expect(page).toHaveURL(`${baseUrl}/p/${arxivId}`);
    await liked.click();
    await expect(like).toBeEnabled();
    await page.getByRole("link", { name: "Library" }).click();
    await expect(empty).toBeVisible();
    await expect(paperLink).toHaveCount(0);
  }, { userAgent: visitorUserAgent });
});
