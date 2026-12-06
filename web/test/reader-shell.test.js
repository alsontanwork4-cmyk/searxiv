import assert from "node:assert/strict";
import { test } from "node:test";
import { baseUrl, expect, expectBrowserState, useLocalApp, withBrowserPage } from "./local-app.js";

useLocalApp();

test("primary navigation reaches each reader page", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(baseUrl);
    const navigation = page.getByRole("navigation", { name: "Main" });
    const main = page.getByRole("main");
    for (const [name, path] of [
      ["Explore", "/explore"], ["Library", "/library"],
      ["Settings", "/settings"], ["Feed", "/"],
    ]) {
      const link = navigation.getByRole("link", { name, exact: true });
      await link.click();
      await main.getByRole("heading", { name, level: 1 }).waitFor();
      await expect(page).toHaveURL(`${baseUrl}${path}`);
      await expect(link).toHaveAttribute("aria-current", "page");
    }
    await navigation.getByRole("link", { name: "Flow", exact: true }).click();
    await expect(main.getByRole("heading", { name: "Flow", level: 1 })).toBeVisible();
    await expect(page).toHaveURL(`${baseUrl}/flow`);
    await expect(navigation.getByRole("link", { name: "Flow", exact: true })).toHaveAttribute("aria-current", "page");
  });
});

test("the shell adapts from three columns to a side rail and a bottom tab bar", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(baseUrl);
    const navigation = page.getByRole("navigation", { name: "Main" });
    const main = page.getByRole("main");
    const rightRail = page.getByRole("complementary");
    const feed = navigation.getByRole("link", { name: "Feed", exact: true });
    const feedLabel = feed.getByText("Feed", { exact: true });

    let wideNavWidth = 0;
    await expectBrowserState(async () => {
      const wideNav = await navigation.boundingBox();
      const wideMain = await main.boundingBox();
      const wideRight = await rightRail.boundingBox();
      assert.ok(wideNav && wideMain && wideRight, "all three columns are visible at 1440px");
      assert.ok(wideNav.x + wideNav.width <= wideMain.x);
      assert.ok(wideMain.x + wideMain.width <= wideRight.x);
      wideNavWidth = wideNav.width;
    });
    await expect(feedLabel).toBeVisible();

    await page.setViewportSize({ width: 1100, height: 900 });
    await expect(rightRail).toBeVisible();
    await expect(feedLabel).toBeVisible();

    await page.setViewportSize({ width: 900, height: 700 });
    await expectBrowserState(async () => {
      const sideRail = await navigation.boundingBox();
      const tabletMain = await main.boundingBox();
      assert.ok(sideRail && tabletMain && sideRail.x + sideRail.width <= tabletMain.x);
      assert.equal(sideRail.width, wideNavWidth);
    });
    await expect(feed).toBeVisible();
    await expect(rightRail).toBeHidden();

    await page.setViewportSize({ width: 375, height: 667 });
    await expectBrowserState(async () => {
      const bottomBar = await navigation.boundingBox();
      const phoneMain = await main.boundingBox();
      assert.ok(bottomBar && phoneMain);
      assert.equal(bottomBar.y + bottomBar.height, 667);
      assert.equal(bottomBar.width, 375);
      assert.equal(phoneMain.width, 375);
    });
    await expect(navigation.getByRole("link")).toHaveCount(5);
    await expect(feedLabel).toBeVisible();
    await expect(rightRail).toBeHidden();
  });
});

test("the saved theme controls the first paint and Match system follows the device", async () => {
  // With page scripts disabled, the initial document supplies the theme used to paint.
  await withBrowserPage(async (page) => {
    const settings = page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Settings" });
    const saveTheme = page.getByRole("button", { name: "Save theme" });
    const matchSystem = page.getByRole("radio", { name: "Match system" });

    await page.goto(baseUrl);
    await settings.click();
    await expect(matchSystem).toBeChecked();
    await page.getByRole("radio", { name: "Dark", exact: true }).check();
    await saveTheme.click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.goto(`${baseUrl}/p/2612.00001`);
    assert.equal(await paintedTheme(page), "dark");

    await page.emulateMedia({ colorScheme: "dark" });
    await settings.click();
    await expect(page.getByRole("radio", { name: "Dark", exact: true })).toBeChecked();
    await page.getByRole("radio", { name: "Light", exact: true }).check();
    await saveTheme.click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await page.reload();
    assert.equal(await paintedTheme(page), "light");
    await expect(page.getByRole("radio", { name: "Light", exact: true })).toBeChecked();

    await matchSystem.check();
    await saveTheme.click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "system");
    assert.equal(await paintedTheme(page), "dark");
    await expect(matchSystem).toBeChecked();
    await page.emulateMedia({ colorScheme: "light" });
    await expect.poll(() => pageTheme(page)).toBe("light");
  }, { colorScheme: "light", javaScriptEnabled: false });
});

/** @param {import("playwright").Page} page */
async function paintedTheme(page) {
  // Capture a frame so headless Chromium records its paint timing.
  await page.screenshot();
  await page.waitForFunction(() => performance.getEntriesByName("first-paint", "paint").length > 0);
  return pageTheme(page);
}

/** @param {import("playwright").Page} page */
async function pageTheme(page) {
  const background = await page.locator("html").evaluate((root) => getComputedStyle(root).backgroundColor);
  const red = background.match(/^rgb\((\d+), \d+, \d+\)$/)?.[1];
  assert.ok(red, `expected an opaque page background, got ${background}`);
  return Number(red) < 128 ? "dark" : "light";
}

test("a keyboard reader can use the bottom tabs, theme controls, and skip link", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(baseUrl);
    const skip = page.getByRole("link", { name: "Skip to main content" });
    const navigation = page.getByRole("navigation", { name: "Main" });

    for (const link of [
      skip,
      page.getByRole("banner").getByRole("link", { name: "searxiv" }),
      page.getByRole("banner").getByRole("button", { name: "Dark mode" }),
      page.getByRole("banner").getByRole("link", { name: "Search" }),
      ...["Feed", "Explore", "Flow", "Library", "Settings"].map((name) => navigation.getByRole("link", { name })),
    ]) {
      await page.keyboard.press("Tab");
      await assertVisibleFocus(link);
    }

    await page.keyboard.press("Enter");
    await page.waitForURL(`${baseUrl}/settings`);
    await page.keyboard.press("Tab");
    await assertVisibleFocus(skip);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("main")).toBeFocused();

    const theme = page.getByRole("group", { name: "Theme" });
    await page.keyboard.press("Tab");
    await assertVisibleFocus(theme.getByRole("radio", { name: "Match system" }));
    await page.keyboard.press("ArrowLeft");
    await assertVisibleFocus(theme.getByRole("radio", { name: "Dark" }));
    await page.keyboard.press("Tab");
    await assertVisibleFocus(page.getByRole("button", { name: "Save theme" }));
    await page.keyboard.press("Enter");
    await page.waitForURL(`${baseUrl}/settings`, { waitUntil: "load" });
    await expect(theme.getByRole("radio", { name: "Dark" })).toBeChecked();
  }, { viewport: { width: 375, height: 667 } });
});

/** @param {import("playwright").Locator} control */
async function assertVisibleFocus(control) {
  await expect.poll(() => control.evaluate((element) => {
    const style = getComputedStyle(element);
    const bounds = element.getBoundingClientRect();
    return element.matches(":focus-visible") && style.outlineStyle !== "none"
      && Number.parseFloat(style.outlineWidth) > 0 && bounds.bottom > 0;
  }), `expected visible keyboard focus on ${control}`).toBe(true);
}

test("Settings links to the Privacy and Terms pages", async () => {
  await withBrowserPage(async (page) => {
    for (const [name, path] of [["Privacy", "/privacy"], ["Terms", "/terms"]]) {
      await page.goto(`${baseUrl}/settings`);
      await page.getByRole("link", { name, exact: true }).click();
      await expect(page).toHaveURL(`${baseUrl}${path}`);
      const main = page.getByRole("main");
      await main.getByRole("heading", { name, level: 1 }).waitFor();
      if (name === "Terms") await expect(main.getByText("Placeholder for the owner's review.")).toBeVisible();
    }
  });
});

test("saving the theme and saving the guest profile preserve each other's settings", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/settings`);
    const profileUrl = `${baseUrl}/api/me`;
    const initial = await (await page.request.get(profileUrl)).json();
    const darkTheme = page.getByRole("radio", { name: "Dark", exact: true });
    await darkTheme.check();
    await page.getByRole("button", { name: "Save theme" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(darkTheme).toBeChecked();
    assert.deepEqual(await (await page.request.get(profileUrl)).json(), initial);

    await page.getByRole("textbox", { name: "Display name" }).fill("Deck Reader");
    await page.getByRole("combobox", { name: "Default tab" }).selectOption({ label: "Fresh" });
    await page.getByRole("button", { name: "Save settings" }).click();
    await page.getByRole("status").getByText("Settings saved.").waitFor();
    await expect(darkTheme).toBeChecked();

    const lightTheme = page.getByRole("radio", { name: "Light", exact: true });
    await lightTheme.check();
    await page.getByRole("button", { name: "Save theme" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await expect(lightTheme).toBeChecked();
    assert.deepEqual(await (await page.request.get(profileUrl)).json(), {
      id: initial.id,
      displayName: "Deck Reader",
      preferences: { defaultTab: "fresh", defaultSort: "default" },
    });
  });
});
