import assert from "node:assert/strict";
import { test } from "node:test";
import { baseUrl, useLocalApp, visitorUserAgent, visitorWriteHeaders, withBrowserPage } from "./local-app.js";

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
    fetch(`${baseUrl}${likesPath}/${arxivId}`, {
      method,
      headers: visitorWriteHeaders(headers.cookie),
    });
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
    await like.waitFor();
    assert.ok(await card.getByText("0 likes", { exact: true }).isVisible());

    const network = await page.context().newCDPSession(page);
    await network.send("Network.emulateNetworkConditions", {
      offline: false, latency: 1000, downloadThroughput: -1, uploadThroughput: -1,
    });
    const saved = page.waitForResponse((response) => response.url() === `${baseUrl}${likesPath}/${arxivId}`);
    await like.press("Enter");
    await Promise.race([
      card.getByText("1 like", { exact: true }).waitFor(),
      saved.then(() => { throw new Error("The count waited for the save response."); }),
    ]);
    await card.getByRole("button", { name: "Like", exact: true, pressed: true }).waitFor();
    assert.equal((await saved).status(), 200);
    await network.detach();

    await page.reload();
    await card.getByRole("button", { name: "Like", exact: true, pressed: true }).waitFor();
    assert.ok(await card.getByText("1 like", { exact: true }).isVisible());

    await card.getByRole("link", { name: "Selective Caching for Repeated Requests" }).click();
    const unlike = page.getByRole("button", { name: "Like", exact: true, pressed: true });
    const removed = page.waitForResponse((response) => response.request().method() === "DELETE");
    await unlike.click();
    assert.equal((await removed).status(), 200);
    await page.reload();
    await page.getByRole("button", { name: "Like", exact: true, pressed: false }).waitFor();
    assert.ok(await page.getByText("0 likes", { exact: true }).isVisible());
  }, { userAgent: visitorUserAgent });
});

test("a touch guest can like and unlike by double-tapping a slide", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/p/${arxivId}`);
    const slide = page.getByRole("group", { name: "1 of 8" });
    const like = page.getByRole("button", { name: "Like", exact: true, pressed: false });
    await like.waitFor();
    await slide.scrollIntoViewIfNeeded();
    const box = await slide.boundingBox();
    assert.ok(box);
    const tap = () => page.touchscreen.tap(box.x + box.width - 20, box.y + 20);

    await tap();
    assert.ok(await like.isVisible());
    await tap();
    const liked = page.getByRole("button", { name: "Like", exact: true, pressed: true });
    await liked.and(page.locator(":not([aria-disabled=true])")).waitFor();
    assert.ok(await page.getByText("1 like", { exact: true }).isVisible());
    assert.ok(await slide.isVisible());

    await tap();
    await tap();
    await like.and(page.locator(":not([aria-disabled=true])")).waitFor();
    assert.ok(await page.getByText("0 likes", { exact: true }).isVisible());
  }, { userAgent: visitorUserAgent, hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
});

test("the Library lists the guest's liked papers and removes them when unliked", async () => {
  await withBrowserPage(async (page) => {
    const title = "Selective Caching for Repeated Requests";
    await page.goto(baseUrl);
    await page.getByRole("link", { name: "Library" }).click();
    await page.getByRole("heading", { name: "Liked papers" }).waitFor();
    assert.ok(await page.getByText("You haven't liked any papers yet.").isVisible());

    await page.getByRole("link", { name: "Feed" }).click();
    const like = page.getByRole("button", { name: "Like", exact: true, pressed: false });
    await like.click();
    const liked = page.getByRole("button", { name: "Like", exact: true, pressed: true });
    await liked.and(page.locator(":not([aria-disabled=true])")).waitFor();

    await page.getByRole("link", { name: "Library" }).click();
    const paperLink = page.getByRole("link", { name: title });
    await paperLink.waitFor();
    const jsonUrl = `${baseUrl}/api/library/liked`;
    const ownList = await page.request.get(jsonUrl);
    assert.equal(ownList.status(), 200);
    assert.equal(ownList.headers()["cache-control"], "private, no-store");
    assert.deepEqual(await ownList.json(), { items: [{ arxivId, title }] });
    const otherList = await fetch(jsonUrl, { headers: await guestHeaders() });
    assert.deepEqual(await otherList.json(), { items: [] });

    await paperLink.click();
    assert.equal(page.url(), `${baseUrl}/p/${arxivId}`);
    await liked.click();
    await like.and(page.locator(":not([aria-disabled=true])")).waitFor();
    await page.getByRole("link", { name: "Library" }).click();
    assert.ok(await page.getByText("You haven't liked any papers yet.").isVisible());
    assert.equal(await paperLink.count(), 0);
  }, { userAgent: visitorUserAgent });
});
