import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { startGoogleApp } from "./fixtures/google.js";
import { baseUrl, expect, useLocalApp, visitorUserAgent, withBrowserPage } from "./local-app.js";

/** @param {Response} response @param {string} name */
function responseCookie(response, name) {
  const cookie = response.headers.getSetCookie().find((value) => value.startsWith(`${name}=`));
  assert.ok(cookie, `expected a ${name} cookie`);
  return cookie.split(";")[0];
}

describe("local sign-in without Google settings", () => {
  useLocalApp({ vars: { GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "" } });

  test("Settings explains when Google sign-in is not configured", async () => {
    await withBrowserPage(async (page) => {
      await page.goto(`${baseUrl}/settings`);
      await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();
      await expect(page.getByRole("main").getByText("Google sign-in is not configured.", { exact: true })).toBeVisible();
    });
  });
});

describe("Google sign-in", () => {
  /** @type {Awaited<ReturnType<typeof startGoogleApp>>} */
  let app;
  before(async () => { app = await startGoogleApp(); });
  after(async () => { await app?.close(); });

  /**
   * @param {string | URL} path
   * @param {string} [cookie]
   * @param {{ method?: string, headers?: Record<string, string>, body?: BodyInit }} [options]
   */
  function request(path, cookie, { headers, ...options } = {}) {
    return fetch(new globalThis.URL(path, app.origin), {
      ...options, redirect: "manual",
      headers: {
        "user-agent": visitorUserAgent, "sec-fetch-site": "same-origin", origin: app.origin,
        ...(cookie && { cookie }), ...headers,
      },
    });
  }

  async function newGuest() {
    return responseCookie(await request("/api/me"), "__Host-searxiv-guest");
  }

  /** @param {string} guest */
  async function startSignIn(guest) {
    const response = await request("/auth/google", guest, { method: "POST" });
    assert.equal(response.status, 303);
    const location = response.headers.get("location");
    assert.ok(location);
    return location;
  }

  /** @param {string} guest @param {string} subject */
  async function signIn(guest, subject) {
    const callback = app.authorize(await startSignIn(guest), { claims: { sub: subject } });
    const response = await request(callback, guest);
    assert.equal(response.status, 303);
    return responseCookie(response, "__Host-searxiv-session");
  }

  /** @param {import("playwright").Page} page @param {string} subject */
  async function followGoogleInBrowser(page, subject) {
    // Playwright page routes skip requests reached by following an HTTP redirect.
    const browser = await page.context().newCDPSession(page);
    await browser.send("Fetch.enable", { patterns: [{ urlPattern: "https://*" }] });
    browser.on("Fetch.requestPaused", async ({ requestId, request }) => {
      if (!request.url.startsWith("https://accounts.google.com/o/oauth2/v2/auth?")) {
        await browser.send("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" });
        return;
      }
      const callback = app.authorize(request.url, { claims: { sub: subject } });
      await browser.send("Fetch.fulfillRequest", {
        requestId, responseCode: 302, responseHeaders: [{ name: "Location", value: callback.href }],
      });
    });
  }

  test("Continue with Google opens an account in a single action", async () => {
    await withBrowserPage(async (page) => {
      await followGoogleInBrowser(page, "browser-sign-in");
      await page.goto(`${app.origin}/settings`);
      const continueButton = page.getByRole("button", { name: "Continue with Google" });
      await expect(continueButton).toBeVisible();
      await expect(continueButton).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await expect(page.getByRole("button", { name: "Save settings" })).toHaveCSS("background-color", "rgb(20, 22, 26)");
      const guest = await (await page.request.get(`${app.origin}/api/me`)).json();
      const [start, callback] = await Promise.all([
        page.waitForResponse(`${app.origin}/auth/google`),
        page.waitForResponse((response) => response.url().startsWith(`${app.origin}/auth/google/callback?`)),
        continueButton.click(),
      ]);
      assert.equal(start.status(), 303);
      assert.equal(callback.status(), 303, callback.status() === 303 ? "" : `${await callback.text()}; exchanges: ${app.exchanges}`);
      await expect(page.getByText("Signed in with Google.", { exact: true })).toBeVisible();
      const account = await (await page.request.get(`${app.origin}/api/me`)).json();
      assert.equal(account.account, true);
      assert.equal(account.id, guest.id);
    }, { colorScheme: "light" });
  });

  test("the Save paper dialog offers Google sign-in as its primary action", async () => {
    await withBrowserPage(async (page) => {
      await followGoogleInBrowser(page, "save-paper-sign-in");
      await page.goto(`${app.origin}/p/2612.00001`);
      const cover = page.getByRole("group", { name: "1 of 8", exact: true });
      await expect(cover).toBeVisible();
      await cover.press("s");
      const dialog = page.getByRole("dialog", { name: "Save paper" });
      const continueButton = dialog.getByRole("button", { name: "Continue with Google" });
      await expect(continueButton).toHaveCSS("background-color", "rgb(20, 22, 26)");
      await continueButton.click();
      await expect(page).toHaveURL(`${app.origin}/settings`);
      await expect(page.getByText("Signed in with Google.", { exact: true })).toBeVisible();
    }, { colorScheme: "light", viewport: { width: 390, height: 844 } });
  });

  test("signing out starts a fresh guest and revokes only this browser's session", async () => {
    const subject = "browser-sign-out";
    const otherDevice = await signIn(await newGuest(), subject);
    await withBrowserPage(async (page) => {
      await followGoogleInBrowser(page, subject);
      await page.goto(`${app.origin}/settings`);
      const continueButton = page.getByRole("button", { name: "Continue with Google" });
      await expect(continueButton).toBeVisible();
      await continueButton.click();
      await expect(page.getByText("Signed in with Google.", { exact: true })).toBeVisible();
      const account = await (await page.request.get(`${app.origin}/api/me`)).json();
      const session = (await page.context().cookies(app.origin)).find(({ name }) => name === "__Host-searxiv-session");
      assert.ok(session);
      assert.equal(session.httpOnly, true);
      assert.equal(session.secure, true);
      assert.equal(session.sameSite, "Lax");
      assert.equal(session.path, "/");
      await page.getByRole("radio", { name: "Dark" }).check();
      await page.getByRole("button", { name: "Save theme" }).click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

      const signOut = page.getByRole("button", { name: "Sign out", exact: true });
      await expect(signOut).toBeVisible();
      await signOut.click();
      await expect(continueButton).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("data-theme", "system");
      await expect(page.getByRole("textbox", { name: "Display name" })).toHaveValue(/^Guest [0-9a-f]{8}$/);
      const profile = await (await page.request.get(`${app.origin}/api/me`)).json();
      assert.notEqual(profile.id, account.id);
      assert.equal(profile.account, undefined);
      assert.equal((await page.context().cookies(app.origin)).some(({ name }) => name === session.name), false);

      const replay = await (await request("/api/me", `${session.name}=${session.value}`)).json();
      assert.equal(replay.account, undefined);
      assert.equal((await (await request("/api/me", otherDevice)).json()).id, account.id);
    });
  });

  test("a cached deck follows the account theme and resets to Match system after sign-out", async () => {
    const subject = "offline-theme";
    const otherDevice = await signIn(await newGuest(), subject);
    const saved = await request("/settings", otherDevice, { method: "POST",
      body: new globalThis.URLSearchParams({ theme: "dark" }),
    });
    assert.equal(saved.status, 303);

    await withBrowserPage(async (page) => {
      await followGoogleInBrowser(page, subject);
      const settings = `${app.origin}/settings`;
      const address = `${app.origin}/p/2612.00001`;
      const root = page.locator("html");
      await page.goto(settings);
      await page.getByRole("radio", { name: "Light", exact: true }).check();
      await page.getByRole("button", { name: "Save theme" }).click();
      await expect(root).toHaveAttribute("data-theme", "light");
      const signInButton = page.getByRole("button", { name: "Continue with Google" });
      await signInButton.click();
      const signOut = page.getByRole("button", { name: "Sign out", exact: true });
      await expect(signOut).toBeVisible();
      await expect(root).toHaveAttribute("data-theme", "dark");

      await page.goto(address);
      await expect(page.getByRole("status").getByText("Available offline")).toBeVisible();
      await page.context().setOffline(true);
      assert.ok((await page.reload())?.fromServiceWorker());
      await expect(root).toHaveCSS("background-color", "rgb(21, 23, 27)");

      await page.context().setOffline(false);
      await page.goto(settings);
      await signOut.click();
      await expect(signInButton).toBeVisible();
      await page.context().setOffline(true);
      assert.ok((await page.goto(address))?.fromServiceWorker());
      await expect(root).toHaveCSS("background-color", "rgb(238, 240, 243)");
    }, { colorScheme: "light" });
  });

  test("the first sign-in keeps the guest's likes, comments, reading history and Settings", async () => {
    const guest = await newGuest();
    const paper = "2612.00001";
    const discussion = `/api/papers/${paper}/comments`;
    const preferences = { defaultTab: "topics", defaultSort: "shortest" };
    const json = { "content-type": "application/json" };

    assert.equal((await request("/api/me", guest, { method: "PATCH", headers: json,
      body: JSON.stringify({ displayName: "Paper Reader", preferences }),
    })).status, 200);
    const theme = await request("/settings", guest, { method: "POST",
      body: new globalThis.URLSearchParams({ theme: "dark" }),
    });
    assert.equal(theme.status, 303);
    assert.equal((await request(`/api/reactions/likes/${paper}`, guest, { method: "PUT" })).status, 200);
    assert.equal((await request(`/api/telemetry/reading/${paper}`, guest, { method: "POST", headers: json,
      body: JSON.stringify({ paperVersion: 2, slide: 3 }),
    })).status, 204);
    const posted = await request(discussion, guest, { method: "POST", headers: json,
      body: JSON.stringify({ body: "The third slide explains the result.", slideIndex: 3 }),
    });
    assert.equal(posted.status, 201);
    const comment = await posted.json();

    const session = await signIn(`${guest}; ${responseCookie(theme, "theme")}`, "first-sign-in");
    const profile = await (await request("/api/me", session)).json();
    assert.equal(profile.displayName, "Paper Reader");
    assert.deepEqual(profile.preferences, preferences);
    assert.deepEqual((await (await request("/api/library/liked", session)).json()).items.map(
      (/** @type {{ arxivId: string }} */ item) => item.arxivId,
    ), [paper]);
    assert.deepEqual((await (await request("/api/library/recently-read", session)).json()).items, [{
      arxivId: paper, title: "Selective Caching for Repeated Requests", furthestSlide: 3, finished: false,
    }]);
    const { comments } = await (await request(discussion, session)).json();
    assert.deepEqual(comments.find((/** @type {{ id: string }} */ item) => item.id === comment.id), comment);
    assert.match(await (await request("/settings", session)).text(), /data-theme="dark"/);
  });

  test("a second device opens the same account and merges its guest activity", async () => {
    const paper = "2612.00001";
    const likesPath = `/api/reactions/likes/${paper}`;
    const discussion = `/api/papers/${paper}/comments`;
    const json = { "content-type": "application/json" };
    const first = await signIn(await newGuest(), "two-devices");
    const secondGuest = await newGuest();
    const displayName = "Deck Reader";
    const preferences = { defaultTab: "trending", defaultSort: "longest" };

    assert.equal((await request("/api/me", first, { method: "PATCH", headers: json,
      body: JSON.stringify({ displayName, preferences }),
    })).status, 200);
    assert.equal((await request("/settings", first, { method: "POST",
      body: new globalThis.URLSearchParams({ theme: "dark" }),
    })).status, 303);
    const profile = await (await request("/api/me", first)).json();
    assert.deepEqual(profile.preferences, preferences);
    assert.equal(profile.displayName, displayName);

    for (const [device, slide] of /** @type {const} */ ([[first, 4], [secondGuest, 8]])) {
      assert.equal((await request(likesPath, device, { method: "PUT" })).status, 200);
      assert.equal((await request(`/api/telemetry/reading/${paper}`, device, { method: "POST", headers: json,
        body: JSON.stringify({ paperVersion: 2, slide }),
      })).status, 204);
    }
    const likedPaper = await (await request(`/api/reactions/likes?paper=${paper}`, first)).json();
    const posted = await request(discussion, secondGuest, { method: "POST", headers: json,
      body: JSON.stringify({ body: "I finished this deck on another device." }),
    });
    assert.equal(posted.status, 201);
    const { id } = await posted.json();
    for (const device of [first, secondGuest]) {
      assert.equal((await request(`/api/comments/${id}/like`, device, { method: "PUT" })).status, 200);
    }
    assert.equal((await request(`/api/reactions/hides/${paper}`, secondGuest, { method: "PUT" })).status, 200);
    assert.equal((await request("/feed/topics?tab=topics", secondGuest, { method: "POST",
      body: new globalThis.URLSearchParams({ topic: "Efficient inference", state: "followed" }),
    })).status, 303);

    const second = await signIn(secondGuest, "two-devices");
    assert.notEqual(first, second);
    for (const device of [first, second]) {
      assert.deepEqual(await (await request("/api/me", device)).json(), profile);
      assert.match(await (await request("/settings", device)).text(), /data-theme="dark"/);
      const recent = await (await request("/api/library/recently-read", device)).json();
      assert.deepEqual(recent.items, [{
        arxivId: paper, title: "Selective Caching for Repeated Requests", furthestSlide: 8, finished: true,
      }]);
      const liked = await (await request(`/api/reactions/likes?paper=${paper}`, device)).json();
      assert.deepEqual(liked.items, [{ arxivId: paper, liked: true, count: likedPaper.items[0].count - 1 }]);
      const { comments } = await (await request(discussion, device)).json();
      const comment = comments.find((/** @type {{ id: string }} */ item) => item.id === id);
      assert.equal(comment.mine, true);
      assert.equal(comment.likes, 1);
      assert.equal(comment.likedByMe, true);
      assert.equal(comment.displayName, displayName);
      assert.deepEqual((await (await request("/api/feed?tab=fresh", device)).json()).items, []);
      assert.match(await (await request("/?tab=topics", device)).text(), /Unfollow Efficient inference/);
    }
  });

  test("Google sign-in refuses forged requests, foreign state and callback replays", async () => {
    const guest = await newGuest();
    const otherGuest = await newGuest();
    const forgedHeaders = { origin: "https://elsewhere.example" };
    const exchanges = app.exchanges;
    const forgedStart = await request("/auth/google", guest, { method: "POST", headers: forgedHeaders });
    assert.equal(forgedStart.status, 403);
    assert.equal((await request("/auth/google", guest, {
      method: "POST", headers: { ...forgedHeaders, "sec-fetch-site": "cross-site" },
    })).status, 403);

    const callback = app.authorize(await startSignIn(guest), { claims: { sub: "bound-sign-in" } });
    const tampered = new globalThis.URL(callback);
    tampered.searchParams.set("state", "other-state");
    assert.equal((await request(tampered, guest)).status, 400);
    assert.equal((await request(callback, otherGuest)).status, 400);
    assert.equal((await request(callback)).status, 400);
    assert.equal(app.exchanges, exchanges);

    const [one, two] = await Promise.all([request(callback, guest), request(callback, guest)]);
    assert.deepEqual([one.status, two.status].sort(), [303, 400]);
    assert.equal(app.exchanges, exchanges + 1);
    const session = responseCookie(one.status === 303 ? one : two, "__Host-searxiv-session");
    assert.equal((await (await request("/api/me", guest)).json()).account, undefined);
    assert.equal((await request("/auth/sign-out", session, { method: "POST", headers: forgedHeaders })).status, 403);
    assert.equal((await (await request("/api/me", session)).json()).account, true);
  });

  test("Google sign-in rejects a code with the wrong PKCE verifier and invalid identity tokens", async () => {
    const guest = await newGuest();
    const otherGuest = await newGuest();
    const unrelated = app.authorize(await startSignIn(otherGuest));
    const mismatched = app.authorize(await startSignIn(guest));
    mismatched.searchParams.set("code", unrelated.searchParams.get("code") ?? "");
    assert.equal((await request(mismatched, guest)).status, 400);

    const claimsToReject = [
      { iss: "https://elsewhere.example" },
      { aud: "different-client.apps.googleusercontent.com" },
      { exp: 1 },
      { nonce: "other-nonce" },
    ];
    const invalidTokens = [...claimsToReject.map((claims) => ({ claims })), { badSignature: true }];
    for (const invalid of invalidTokens) {
      const callback = app.authorize(await startSignIn(guest), invalid);
      const result = await request(callback, guest);
      assert.equal(result.status, 400, JSON.stringify(invalid));
      assert.deepEqual(result.headers.getSetCookie(), []);
    }
    assert.equal((await (await request("/api/me", guest)).json()).account, undefined);
  });
});
