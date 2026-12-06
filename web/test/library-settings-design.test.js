import assert from "node:assert/strict";
import { baseUrl, expect, useLocalApp, visitorUserAgent, withBrowserPage } from "./local-app.js";
import { test } from "node:test";

useLocalApp();

const phone = { width: 390, height: 844 };

test("the Library marks the chosen tab in yellow and explains guest history", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/library?tab=recently-read`);
    const main = page.getByRole("main");
    await expect(main.getByRole("heading", { name: "Library", level: 1 })).toHaveCSS("font-family", /Besley/);
    await expect(main.getByText("Likes and history stay on this device until you sign in.")).toBeVisible();
    const tabs = main.getByRole("tablist", { name: "Library" });
    const recentlyRead = tabs.getByRole("tab", { name: "Recently read", selected: true });
    const liked = tabs.getByRole("tab", { name: "Liked", exact: true });
    const readingList = tabs.getByRole("tab", { name: "Reading List" });
    await expect(tabs.getByRole("tab")).toHaveText(["Reading List", "Liked", "Recently read"]);
    const yellow = "rgb(255, 210, 31)";
    await expect(recentlyRead.getByText("Recently read")).toHaveCSS("background-color", yellow);
    await expect(liked.getByText("Liked", { exact: true })).toHaveCSS("color", "rgb(92, 98, 109)");

    const bounds = await Promise.all([readingList, liked, recentlyRead].map((tab) => tab.boundingBox()));
    for (const box of bounds) {
      assert.ok(box && box.height >= 44);
      assert.ok(Math.abs(box.width - (bounds[0]?.width ?? 0)) < 1);
    }

    await recentlyRead.press("ArrowLeft");
    await expect(liked).toBeFocused();
    await liked.press("Enter");
    await expect(liked).toHaveAttribute("aria-selected", "true");
    await expect(liked.getByText("Liked", { exact: true })).toHaveCSS("background-color", yellow);
    await main.getByRole("link", { name: "Sign in" }).click();
    await expect(page).toHaveURL(`${baseUrl}/settings#account`);
  }, { viewport: phone, colorScheme: "light", userAgent: visitorUserAgent });
});

test("recently read shows the board, slide progress and reading time in both themes", async () => {
  await withBrowserPage(async (page) => {
    const address = `${baseUrl}/library?tab=recently-read`;
    await page.goto(address);
    const record = async (/** @type {number} */ slide) => {
      const response = await page.request.post(`${baseUrl}/api/telemetry/reading/2612.00001`, {
        headers: { origin: baseUrl, "sec-fetch-site": "same-origin", "user-agent": visitorUserAgent },
        data: { slide, paperVersion: 2 },
      });
      assert.equal(response.status(), 204);
      await page.reload();
    };

    await record(3);
    const panel = page.getByRole("tabpanel", { name: "Recently read" });
    const paper = panel.getByRole("link", { name: "Selective Caching for Repeated Requests" });
    await expect(paper).toHaveAttribute("href", "/p/2612.00001");
    await expect(panel.getByText("Slide 3 of 8", { exact: true })).toBeVisible({ timeout: 5000 });
    const board = panel.getByRole("img", { name: "Board 01, unread" });
    await expect(board).toHaveCSS("background-color", "rgb(205, 224, 74)");
    await expect(board).toHaveCSS("width", "40px");
    const progress = panel.getByRole("progressbar", { name: "Deck progress" });
    await expect(progress).toHaveAttribute("value", "3");
    await expect(progress).toHaveAttribute("max", "8");
    await expect(panel.getByText("Just now", { exact: true })).toHaveAttribute("datetime", /T.*Z$/);

    await record(8);
    await expect(panel.getByText("Finished", { exact: true })).toBeVisible();
    await expect(progress).toHaveAttribute("value", "8");
    const read = panel.getByRole("img", { name: "Board 01, read" });
    await expect(read).toHaveCSS("background-color", "rgb(244, 247, 225)");
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(read).toHaveCSS("background-color", "rgb(28, 34, 0)");
    await expect(page.getByRole("tab", { name: "Recently read" }).getByText("Recently read"))
      .toHaveCSS("background-color", "rgb(255, 210, 31)");
    await paper.click();
    await expect(page).toHaveURL(`${baseUrl}/p/2612.00001`);
  }, { viewport: phone, colorScheme: "light", userAgent: visitorUserAgent });
});

test("Settings groups appearance in a segmented choice and applies it before the next paint", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/settings`);
    const heading = page.getByRole("heading", { name: "Settings", level: 1 });
    await expect(heading).toHaveCSS("font-family", /Besley/);
    await expect(heading).toHaveCSS("font-size", "34px");
    await expect(page.getByRole("heading", { name: "Appearance", level: 2 })).toBeVisible({ timeout: 5000 });
    const theme = page.getByRole("group", { name: "Theme" });
    await expect(theme.getByRole("radio", { name: "Match system" })).toBeChecked();
    await expect(theme.getByText("Match system", { exact: true })).toHaveCSS("background-color", "rgb(255, 210, 31)");
    const dark = theme.getByRole("radio", { name: "Dark", exact: true });
    const box = await dark.boundingBox();
    assert.ok(box && box.height >= 44);
    await dark.click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(dark).toBeChecked();
    await expect(theme.getByText("Dark", { exact: true })).toHaveCSS("background-color", "rgb(255, 210, 31)");
    await expect(page.locator("html")).toHaveCSS("background-color", "rgb(21, 23, 27)");
    await page.reload();
    await expect(dark).toBeChecked();
  }, { colorScheme: "light", userAgent: visitorUserAgent });
});

test("topic chips cycle through following, muted and clear with distinct treatments", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/settings`);
    const chip = page.getByRole("button", { name: "Efficient inference", exact: true });
    const label = chip.getByText("Efficient inference", { exact: true });
    await expect(chip).toHaveAccessibleDescription("Neither followed nor muted", { timeout: 5000 });

    const hit = await chip.boundingBox();
    assert.ok(hit && hit.height >= 44);
    await chip.click();
    await expect(chip).toHaveAccessibleDescription("Following");
    const face = chip.locator(":scope > span").first();
    await expect(face).toHaveCSS("border-top-color", "rgb(20, 22, 26)");
    await expect(face).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(chip.locator("svg")).toBeVisible();
    await page.reload();
    await expect(chip).toHaveAccessibleDescription("Following");

    await chip.click();
    await expect(chip).toHaveAccessibleDescription("Muted");
    await expect(label).toHaveCSS("text-decoration-line", "line-through");
    await expect(label).toHaveCSS("color", "rgb(92, 98, 109)");
    await expect(chip.locator("svg")).toHaveCount(0);
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(label).toHaveCSS("color", "rgb(155, 161, 172)");

    await chip.click();
    await expect(chip).toHaveAccessibleDescription("Neither followed nor muted");
    await expect(label).toHaveCSS("text-decoration-line", "none");
  }, { viewport: phone, colorScheme: "light", userAgent: visitorUserAgent });
});

test("name and Feed preferences save independently from their Settings sections", async () => {
  await withBrowserPage(async (page) => {
    const address = `${baseUrl}/settings`;
    await page.goto(address);
    const nameSection = page.getByRole("region", { name: "Your name" });
    const input = nameSection.getByRole("textbox", { name: "Display name" });
    const saveName = nameSection.getByRole("button", { name: "Save", exact: true });
    await expect(saveName).toBeDisabled({ timeout: 5000 });
    await input.fill("Deck Reader");
    await expect(saveName).toBeEnabled();
    await saveName.click();
    await expect(page.getByText("Settings saved.", { exact: true })).toBeVisible();

    const feed = page.getByRole("region", { name: "Feed" });
    const fresh = feed.getByRole("radio", { name: "Fresh", exact: true });
    const shortest = feed.getByRole("radio", { name: "Shortest", exact: true });
    await expect(feed.getByText("Save settings", { exact: true }).first()).toBeHidden();
    await fresh.click();
    await expect(page).toHaveURL(/#settings-defaultTab-fresh$/);
    await expect(feed.getByText("Save settings", { exact: true }).last()).toBeHidden();
    await shortest.click();
    await expect(page).toHaveURL(/#settings-defaultSort-shortest$/);
    await expect(input).toHaveValue("Deck Reader");
    await expect(fresh).toBeChecked();
    await expect(shortest).toBeChecked();
    await expect(feed.getByText("Fresh", { exact: true })).toHaveCSS("background-color", "rgb(255, 210, 31)");
    const profile = await (await page.request.get(`${baseUrl}/api/me`)).json();
    assert.deepEqual(profile.preferences, { defaultTab: "fresh", defaultSort: "shortest" });
  }, { viewport: phone, colorScheme: "light", userAgent: visitorUserAgent });
});

test("the Settings switch hides papers already read and the Feed can override it", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/settings`);
    const toggle = page.getByRole("switch", { name: "Hide papers I've read" });
    await expect(toggle).toHaveAttribute("aria-checked", "false", { timeout: 5000 });
    const track = toggle.locator('[aria-hidden="true"]');
    await expect(track).toHaveCSS("width", "46px");
    await expect(track).toHaveCSS("height", "28px");
    await expect.poll(() => track.evaluate((element) => getComputedStyle(element, "::after").backgroundColor))
      .toBe("rgb(255, 255, 255)");

    const read = await page.request.post(`${baseUrl}/api/telemetry/reading/2612.00001`, {
      headers: { origin: baseUrl, "sec-fetch-site": "same-origin", "user-agent": visitorUserAgent },
      data: { slide: 3, paperVersion: 2 },
    });
    assert.equal(read.status(), 204);
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await expect(track).toHaveCSS("background-color", "rgb(20, 22, 26)");
    await page.reload();
    await expect(toggle).toHaveAttribute("aria-checked", "true");

    await page.goto(`${baseUrl}/?tab=fresh&window=all`);
    const paper = page.getByRole("article", { name: "Selective Caching for Repeated Requests" });
    await expect(paper).toHaveCount(0);
    const filters = page.getByRole("dialog", { name: "Sort and filter" });
    await page.getByRole("button", { name: "Sort and filter" }).click();
    const filter = filters.getByRole("checkbox", { name: "Hide papers I've read" });
    await expect(filter).toBeChecked();
    await filter.uncheck();
    await filters.getByRole("button", { name: "Done" }).click();
    await expect(paper).toBeVisible();

    await page.goto(`${baseUrl}/settings`);
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await toggle.press("Space");
    await expect(toggle).toHaveAttribute("aria-checked", "false");
  }, { viewport: phone, colorScheme: "light", userAgent: visitorUserAgent });
});

test("the Offline switch controls this device’s deck cache and remembers the choice", async () => {
  await withBrowserPage(async (page) => {
    const paper = `${baseUrl}/p/2612.00001`;
    const settings = `${baseUrl}/settings`;
    await page.goto(paper);
    await expect(page.getByRole("status").getByText("Available offline")).toBeVisible();

    await page.goto(settings);
    const toggle = page.getByRole("switch", { name: "Keep recent decks on this device" });
    await expect(toggle).toBeEnabled({ timeout: 5000 });
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await page.reload();
    await expect(toggle).toHaveAttribute("aria-checked", "false");

    await page.goto(paper);
    await page.context().setOffline(true);
    await page.reload();
    await expect(page.getByRole("heading", { name: "You're offline" })).toBeVisible();

    await page.context().setOffline(false);
    await page.goto(settings);
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await page.goto(paper);
    await expect(page.getByRole("status").getByText("Available offline")).toBeVisible();
  }, { viewport: phone, colorScheme: "dark", userAgent: visitorUserAgent });
});

test("the keyboard-shortcut sheet groups keys and follows the reference geometry", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/settings`);
    const shortcuts = page.getByRole("dialog", { name: "Keyboard shortcuts" });
    const rail = page.getByRole("button", { name: "Shortcuts", exact: true });
    await rail.click();
    await expect(shortcuts).toHaveCSS("width", "460px", { timeout: 5000 });
    await expect(shortcuts).toHaveCSS("border-radius", "14px");
    await expect(shortcuts.getByRole("heading")).toHaveCSS("font-family", /Besley/);
    await expect(shortcuts.getByRole("term").filter({ hasText: "Next or previous slide" })).toBeVisible();
    const key = shortcuts.getByText("→", { exact: true });
    await expect(key).toHaveCSS("background-color", "rgb(225, 228, 234)");
    await expect(key).toHaveCSS("font-family", /JetBrains Mono/);
    await expect(key).toHaveCSS("font-size", "12px");
    await expect(shortcuts.getByRole("button", { name: "Close" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(rail).toBeFocused();

    await page.setViewportSize(phone);
    await page.emulateMedia({ colorScheme: "dark" });
    await page.getByRole("button", { name: "Keyboard shortcuts" }).click();
    await expect(shortcuts).toHaveCSS("width", "390px");
    await expect(shortcuts).toHaveCSS("background-color", "rgb(31, 34, 39)");
    await expect(key).toHaveCSS("background-color", "rgb(43, 47, 54)");
  }, { colorScheme: "light", userAgent: visitorUserAgent });
});

test("the advertised Flow sound shortcut uses the existing music control", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/flow?tab=fresh&id=2612.00001`);
    const play = page.getByRole("button", { name: "Play ambient music" });
    await expect(play).toBeEnabled();
    await page.keyboard.press("?");
    const shortcuts = page.getByRole("dialog", { name: "Keyboard shortcuts" });
    await expect(shortcuts.getByText("Sound in Flow", { exact: true })).toBeVisible({ timeout: 5000 });
    await expect(shortcuts.getByText("M", { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(shortcuts).toBeHidden();
    await page.keyboard.press("m");
    await expect(page.getByRole("button", { name: "Pause ambient music" })).toBeEnabled();
    await page.keyboard.press("m");
    await expect(play).toBeEnabled();
  });
});
