import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { startGoogleApp } from "./fixtures/google.js";
import { expect, visitorUserAgent, withBrowserPage } from "./local-app.js";

const paper = "2612.00001";
const title = "Selective Caching for Repeated Requests";

/** @type {Awaited<ReturnType<typeof startGoogleApp>>} */
let app;
before(async () => { app = await startGoogleApp(); });
after(async () => { await app?.close(); });

test("a guest can save a Feed paper by signing in with Google", async () => {
  await withBrowserPage(async (page) => {
    await app.followGoogleInBrowser(page, "guest-save");
    await page.goto(app.origin);
    const card = page.getByRole("article", { name: title });
    const prompt = page.getByRole("dialog", { name: "Save paper" });
    const save = card.getByRole("button", { name: "Save paper", exact: true });
    await expect(prompt).toBeHidden();
    await save.click();
    await expect(prompt).toHaveCSS("width", "390px");
    await expect(prompt).toHaveCSS("bottom", "0px");
    await expect(prompt.getByRole("button", { name: "Close" })).toBeFocused();
    await expect(prompt.getByText(title, { exact: true })).toBeVisible();
    await expect(prompt.getByText("Sign in with Google to save this paper.")).toBeVisible();
    await prompt.getByRole("button", { name: "Continue with Google" }).click();

    await expect(page).toHaveURL(`${app.origin}/p/${paper}`);
    await expect(page.getByRole("button", { name: "Save paper", pressed: true })).toBeEnabled();
    const response = await page.request.get(`${app.origin}/api/library/saves?paper=${paper}`);
    assert.equal(response.status(), 200);
    assert.equal(response.headers()["cache-control"], "private, no-store");
    assert.deepEqual(await response.json(), { account: true, saved: [paper] });

    const anonymous = await fetch(`${app.origin}/api/me`);
    const [guestCookie] = anonymous.headers.getSetCookie();
    assert.ok(guestCookie);
    const guestHeaders = {
      cookie: guestCookie.split(";")[0], origin: app.origin,
      "sec-fetch-site": "same-origin", "user-agent": visitorUserAgent,
    };
    const guestSaves = await fetch(`${app.origin}/api/library/saves?paper=${paper}`, { headers: guestHeaders });
    assert.equal(guestSaves.status, 200);
    assert.deepEqual(await guestSaves.json(), { account: false, saved: [] });
    const guestWrite = await fetch(`${app.origin}/api/library/saves/${paper}`, { method: "PUT", headers: guestHeaders });
    assert.equal(guestWrite.status, 401);
  }, { userAgent: visitorUserAgent, viewport: { width: 390, height: 844 } });
});

test("an account holder saves and unsaves a paper in Flow with one tap each", async () => {
  await withBrowserPage(async (page) => {
    await app.followGoogleInBrowser(page, "one-tap-save");
    await page.goto(`${app.origin}/settings`);
    await page.getByRole("button", { name: "Continue with Google" }).click();
    await expect(page.getByText("Signed in with Google.", { exact: true })).toBeVisible();

    const flow = `${app.origin}/flow?id=${paper}`;
    await page.goto(flow);
    const save = page.getByRole("button", { name: "Save paper", pressed: false });
    const saved = page.getByRole("button", { name: "Save paper", pressed: true });
    await save.click();
    await expect(saved).toBeEnabled();
    await expect(page).toHaveURL(flow);
    await page.reload();
    await expect(saved).toBeEnabled();

    await saved.click();
    await expect(save).toBeEnabled();
    await expect(page).toHaveURL(flow);
    const response = await page.request.get(`${app.origin}/api/library/saves?paper=${paper}`);
    assert.deepEqual(await response.json(), { account: true, saved: [] });
  }, { userAgent: visitorUserAgent });
});

test("the Library has keyboard-accessible tabs with the same papers on both devices", async () => {
  const subject = "library-on-two-devices";
  const options = { userAgent: visitorUserAgent, viewport: { width: 390, height: 844 } };
  const libraryUrl = `${app.origin}/library`;

  /** @param {import("playwright").Page} page */
  async function checkLibrary(page) {
    const tabs = page.getByRole("tablist", { name: "Library" });
    const readingList = tabs.getByRole("tab", { name: "Reading List" });
    const liked = tabs.getByRole("tab", { name: "Liked papers" });
    const recent = tabs.getByRole("tab", { name: "Recently read" });

    await expect(readingList).toHaveAttribute("aria-selected", "true");
    await expect(liked).toHaveAttribute("tabindex", "-1");
    await expect(page.getByRole("tabpanel", { name: "Reading List" }).getByRole("link", { name: title })).toBeVisible();
    await expect(page.getByRole("tabpanel")).toHaveCount(1);
    await page.waitForLoadState("domcontentloaded");
    await readingList.press("ArrowRight");
    await expect(liked).toBeFocused();
    await expect(readingList).toHaveAttribute("aria-selected", "true");
    await liked.press("Space");
    await expect(liked).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("tabpanel", { name: "Liked papers" }).getByRole("link", { name: title })).toBeVisible();

    await page.waitForLoadState("domcontentloaded");
    await liked.press("End");
    await expect(recent).toBeFocused();
    await recent.press("Enter");
    await expect(recent).toHaveAttribute("aria-selected", "true");
    const paperLink = page.getByRole("tabpanel", { name: "Recently read" }).getByRole("link", { name: title });
    await expect(paperLink).toBeVisible();
    await expect(paperLink).toHaveAttribute("href", `/p/${paper}`);
  }

  await withBrowserPage(async (page) => {
    await app.followGoogleInBrowser(page, subject);
    await page.goto(`${app.origin}/p/${paper}`);
    await page.getByRole("button", { name: "Save paper" }).click();
    await page.getByRole("button", { name: "Continue with Google" }).click();
    await expect(page.getByRole("button", { name: "Save paper", pressed: true })).toBeEnabled();

    const headers = { origin: app.origin, "sec-fetch-site": "same-origin", "user-agent": visitorUserAgent };
    const liked = await page.request.put(`${app.origin}/api/reactions/likes/${paper}`, { headers });
    assert.equal(liked.status(), 200);
    const read = await page.request.post(`${app.origin}/api/telemetry/reading/${paper}`, {
      headers, data: { slide: 2, paperVersion: 2 },
    });
    assert.equal(read.status(), 204);
    await page.getByRole("link", { name: "Library", exact: true }).click();
    await checkLibrary(page);
  }, options);

  await withBrowserPage(async (page) => {
    await app.followGoogleInBrowser(page, subject);
    await page.goto(`${app.origin}/settings`);
    await page.getByRole("button", { name: "Continue with Google" }).click();
    await expect(page.getByText("Signed in with Google.", { exact: true })).toBeVisible();
    const response = await page.goto(libraryUrl);
    assert.equal(response?.headers()["cache-control"], "private, no-store");
    await checkLibrary(page);
  }, options);
});
