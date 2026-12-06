import assert from "node:assert/strict";
import { test } from "node:test";
import { baseUrl, expect, expectBrowserState, useLocalApp, withBrowserPage } from "./local-app.js";

useLocalApp();

test("the current destination alone is yellow in the phone bar and desktop rail", async () => {
  for (const [width, height, colorScheme, ground, ink, muted] of /** @type {const} */ ([
    [390, 844, "light", "rgb(238, 240, 243)", "rgb(20, 22, 26)", "rgb(92, 98, 109)"],
    [1440, 900, "dark", "rgb(21, 23, 27)", "rgb(242, 243, 245)", "rgb(155, 161, 172)"],
  ])) {
    const phone = width === 390;
    await withBrowserPage(async (page) => {
      await page.goto(baseUrl);
      const banner = page.getByRole("banner");
      const navigation = page.getByRole("navigation", { name: "Main" });
      const feed = navigation.getByRole("link", { name: "Feed" });
      const explore = navigation.getByRole("link", { name: "Explore" });
      const background = (/** @type {import("playwright").Locator} */ link) => phone ? link.locator("span").first() : link;
      await expect(banner).toHaveCSS("background-color", ground);
      await expect(page.locator("html")).toHaveCSS("background-color", ground);
      const progress = page.getByRole("progressbar", { name: "Deck progress" });
      await expect(progress).toBeVisible();
      await expect(progress).toHaveCSS("accent-color", ink);
      await expect(feed).toHaveAttribute("aria-current", "page");
      await expect(navigation.locator('[aria-current="page"]')).toHaveCount(1);
      await expect(background(feed)).toHaveCSS("background-color", "rgb(255, 210, 31)");
      await expect(background(explore)).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await expect(explore).toHaveCSS("color", phone ? muted : ink);
      await expect(feed.getByText("Feed")).toHaveCSS("font-size", phone ? "12px" : "15px");
      await expect(explore.getByText("Explore")).toBeVisible();
      for (const name of ["Feed", "Explore", "Flow", "Library", "Settings"]) {
        await expectBrowserState(async () => {
          const bounds = await navigation.getByRole("link", { name }).boundingBox();
          assert.ok(bounds && bounds.width >= 44 && bounds.height >= 44);
        });
      }

      await expectBrowserState(async () => {
        const bar = await (phone ? navigation : banner).boundingBox();
        assert.deepEqual(bar, phone
          ? { x: 0, y: 780, width: 390, height: 64 }
          : { x: 0, y: 0, width: 248, height: 900 });
      });
      if (phone) await expect(banner).toHaveCSS("height", "52px");
      await explore.click();
      await expect(page).toHaveURL(`${baseUrl}/explore`);
      await expect(background(explore)).toHaveCSS("background-color", "rgb(255, 210, 31)");
      await expect(background(feed)).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    }, { viewport: { width, height }, colorScheme });
  }
});

test("top bar and rail actions keep their targets and the page has one solid ink action", async () => {
  await withBrowserPage(async (page) => {
    const address = `${baseUrl}/?tab=fresh`;
    await page.goto(address);
    const banner = page.getByRole("banner");
    const theme = banner.getByRole("button", { name: "Dark mode" });
    const search = banner.getByRole("link", { name: "Search" });
    for (const control of [theme, search]) {
      await expect(control).toBeVisible();
      await expect(control).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await expectBrowserState(async () => {
        const bounds = await control.boundingBox();
        assert.ok(bounds && bounds.width >= 44 && bounds.height >= 44);
      });
    }
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Skip to main content" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(banner.getByRole("link", { name: "searxiv" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(theme).toBeFocused();
    await expect(theme).toHaveCSS("outline-color", "rgb(20, 22, 26)");
    await expect(theme).toHaveCSS("outline-style", "solid");
    await expect(theme).toHaveCSS("outline-width", "2px");
    await expect(theme).toHaveCSS("outline-offset", "2px");
    const submitted = page.waitForResponse((response) => response.request().method() === "POST" && response.url().endsWith("/settings"));
    await page.keyboard.press("Enter");
    assert.equal((await submitted).status(), 303);
    await expect(page).toHaveURL(address);
    await expect(page.locator("html")).toHaveCSS("background-color", "rgb(21, 23, 27)");
    await expect(banner.getByRole("button", { name: "Light mode" })).toBeVisible();

    await search.click();
    await expect(page.getByRole("searchbox", { name: "Search papers" })).toBeVisible();
    await banner.getByRole("link", { name: "Settings" }).click();
    const primary = page.getByRole("button", { name: "Save settings" });
    await expect(primary).toHaveCSS("background-color", "rgb(242, 243, 245)");
    await expect(primary).toHaveCSS("color", "rgb(21, 23, 27)");
    await expect(primary).toHaveCSS("border-radius", "8px");
    await expect(primary).toHaveCSS("min-height", "44px");
    await expect(page.getByRole("button", { name: "Save theme" })).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");

    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(search).toBeHidden();
    await banner.getByRole("button", { name: "Shortcuts", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Keyboard shortcuts" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Keyboard shortcuts" })).toBeHidden();
    await banner.getByRole("button", { name: "Light mode" }).click();
    await expect(page.locator("html")).toHaveCSS("background-color", "rgb(238, 240, 243)");
    await expect(primary).toHaveCSS("background-color", "rgb(20, 22, 26)");
    await expect(primary).toHaveCSS("color", "rgb(238, 240, 243)");
  }, { viewport: { width: 390, height: 844 }, colorScheme: "light" });
});

test("a recent deck keeps its locally served type and chosen theme offline", async () => {
  await withBrowserPage(async (page) => {
    const address = `${baseUrl}/p/2612.00001`;
    await page.goto(address);
    await expect(page.getByRole("status").getByText("Available offline")).toBeVisible();
    const counter = page.getByText("Slide 1 of 8", { exact: true });
    const sheet = page.getByRole("group", { name: "1 of 8", exact: true });
    const title = sheet.getByRole("heading", { level: 2 });
    await expect(title).toBeVisible();
    await expect(counter).toBeVisible();
    await expect(title).toHaveCSS("font-family", /^Besley,/);
    await expect(sheet).toHaveCSS("background-color", "rgb(255, 255, 255)");
    await page.getByRole("banner").getByRole("button", { name: "Dark mode" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

    await page.context().setOffline(true);
    assert.ok((await page.reload())?.fromServiceWorker());
    await expect(title).toBeVisible();
    await expect(sheet).toHaveCSS("background-color", "rgb(31, 34, 39)");
    await expect(page.locator("html")).toHaveCSS("background-color", "rgb(21, 23, 27)");
    for (const [element, face] of /** @type {const} */ ([
      [title, "Besley"], [sheet, "Archivo"], [counter, "JetBrains Mono"],
    ])) {
      await expect(element).toHaveCSS("font-family", new RegExp(`^"?${face}"?,`));
      const loaded = await element.evaluate(async (node, font) => {
        const style = getComputedStyle(node);
        const faces = await document.fonts.load(`${style.fontWeight} ${style.fontSize} "${font}"`, node.textContent ?? "");
        return faces.some((face) => face.family.replaceAll('"', "") === font && face.status === "loaded");
      }, face);
      assert.ok(loaded, `${face} loaded while offline`);
    }
    await page.goto(baseUrl);
    await expect(page.getByRole("heading", { name: "You're offline" })).toBeVisible();
    await expect(page.locator("html")).toHaveCSS("background-color", "rgb(21, 23, 27)");
  }, { colorScheme: "light" });

  for (const face of ["archivo", "besley", "besley-italic", "jetbrains-mono"]) {
    const font = await fetch(`${baseUrl}/fonts/${face}.woff2`);
    assert.equal(font.status, 200, face);
    assert.match(font.headers.get("content-type") ?? "", /^font\/woff2\b/);
  }
});

test("the top bar and home-screen icons share the searxiv mark", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(baseUrl);
    const brand = page.getByRole("banner").getByRole("link", { name: "searxiv" });
    await expect(brand).toBeVisible();
    const logo = brand.locator("img");
    await expect(logo).toHaveCount(1);
    await expect(brand).toHaveCSS("font-family", /^Besley,/);
    await expect(brand).toHaveCSS("font-size", "21px");
    await expect(logo).toHaveCSS("width", "26px");
    await expect(page.getByRole("main").getByRole("heading", { name: "Feed", level: 1 })).toHaveCSS("font-size", "30px");
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(logo).toHaveCSS("width", "30px");
    await expect(brand).toHaveCSS("font-size", "24px");
    await expect(page.getByRole("main").getByRole("heading", { name: "Feed", level: 1 })).toHaveCSS("font-size", "34px");

    const src = await logo.getAttribute("src");
    const touchIcon = await page.locator('link[rel="apple-touch-icon"]').getAttribute("href");
    const manifestPath = await page.locator('link[rel="manifest"]').getAttribute("href");
    assert.ok(src && touchIcon && manifestPath);
    const manifest = await (await fetch(new globalThis.URL(manifestPath, baseUrl))).json();
    const icons = /** @type {{src: string}[]} */ (manifest.icons);
    for (const path of new Set([src, touchIcon, ...icons.map((icon) => icon.src)])) {
      const pixels = await page.evaluate(async (source) => {
        const image = document.createElement("img");
        image.src = source;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 30;
        const context = canvas.getContext("2d");
        if (!context) throw new Error("No 2D context");
        context.drawImage(image, 0, 0, 30, 30);
        return [[15, 3], [10, 10], [15, 10], [15, 15], [15, 21]]
          .map(([x, y]) => [...context.getImageData(x, y, 1, 1).data]);
      }, path);
      const yellow = [255, 210, 31, 255];
      const ink = [20, 22, 26, 255];
      assert.deepEqual(pixels, [yellow, ink, yellow, yellow, ink], path);
    }
  }, { viewport: { width: 390, height: 844 } });
});

test("all nine topic palettes render AA text in both themes", async () => {
  // The field, on, paper, ink, spot, tint and dark spot in DESIGN.md.
  const palettes = [
    ["cobalt", "#2447D6", "#FFFFFF", "#EEF1FB", "#0E1A4A", "#2447D6", "#7C97FF", "#7C97FF"],
    ["coral", "#F2553D", "#2A0A05", "#FBEEEA", "#3A0F08", "#BF2F18", "#FFB3A1", "#FFB3A1"],
    ["fern", "#177A4E", "#FFFFFF", "#E9F4EE", "#0A2E1E", "#177A4E", "#6FD3A0", "#6FD3A0"],
    ["lilac", "#B9A2FF", "#1E1147", "#F2EEFC", "#1E1147", "#5B34D6", "#6A45E0", "#B9A2FF"],
    ["petrol", "#0E6B78", "#FFFFFF", "#E6F2F3", "#06282D", "#0E6B78", "#62C4CF", "#62C4CF"],
    ["graphite", "#2B2E33", "#FFFFFF", "#EFF0F1", "#17191C", "#4A4F57", "#8D949E", "#8D949E"],
    ["rose", "#F5A3C0", "#3D0A22", "#FCEEF3", "#3D0A22", "#B0245F", "#C83A77", "#F5A3C0"],
    ["tangerine", "#FF8A2B", "#2B1200", "#FCF0E4", "#2B1200", "#AD4B00", "#FFC08A", "#FFC08A"],
    ["lime", "#CDE04A", "#1C2200", "#F4F7E1", "#1C2200", "#5E6E00", "#8CA000", "#CDE04A"],
  ];
  await withBrowserPage(async (page) => {
    await page.goto(baseUrl);
    await expect(page.getByRole("heading", { name: "Feed", level: 1 })).toBeVisible();
    for (const theme of /** @type {const} */ (["light", "dark"])) {
      const dark = theme === "dark";
      const ground = dark ? "#15171B" : "#EEF0F3";
      const panel = dark ? "#1F2227" : "#FFFFFF";
      await page.emulateMedia({ colorScheme: theme });
      await expect(page.locator("html")).toHaveCSS("background-color", rgb(ground));
      for (const [name, field, on, paper, ink, lightSpot, tint, darkSpot] of palettes) {
        const token = (/** @type {string} */ role) => `--${name}-${role}`;
        const pairs = [
          [token("on"), token("field"), on, field],
          [token("read-ink"), token("read-paper"), dark ? paper : ink, dark ? ink : paper],
          [token("spot"), "--panel", dark ? darkSpot : lightSpot, panel],
          [token("spot"), "--ground", dark ? darkSpot : lightSpot, ground],
        ];
        // Exercise the shared tokens on rendered text before the board and figure tickets use them.
        const [samples, tintColor] = await page.evaluate(({ pairs, tintToken }) => {
          const sample = document.createElement("span");
          sample.textContent = "04";
          document.body.append(sample);
          const colors = pairs.map(([text, surface]) => {
            sample.style.color = `var(${text})`;
            sample.style.backgroundColor = `var(${surface})`;
            const style = getComputedStyle(sample);
            return [style.color, style.backgroundColor];
          });
          sample.style.color = `var(${tintToken})`;
          const tintColor = getComputedStyle(sample).color;
          sample.remove();
          return /** @type {const} */ ([colors, tintColor]);
        }, { pairs, tintToken: token("tint") });
        assert.equal(tintColor, rgb(tint), `${theme} ${name} tint`);
        for (const [index, [foreground, background]] of samples.entries()) {
          const [, , expectedInk, expectedPaper] = pairs[index];
          const pairing = `${theme} ${name} ${pairs[index][0]} on ${pairs[index][1]}`;
          assert.deepEqual([foreground, background], [rgb(expectedInk), rgb(expectedPaper)], pairing);
          assert.ok(contrast(foreground, background) >= 4.5, pairing);
        }
      }
    }
  });
});

/** @param {string} hex */
function rgb(hex) {
  const channels = hex.slice(1).match(/../g) ?? [];
  return `rgb(${channels.map((channel) => Number.parseInt(channel, 16)).join(", ")})`;
}

/** @param {string} foreground @param {string} background */
function contrast(foreground, background) {
  const luminance = [foreground, background].map((color) => {
    const channels = (color.match(/\d+/g) ?? []).map((channel) => Number(channel) / 255);
    const [red, green, blue] = channels.map((value) =>
      value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  });
  return (Math.max(...luminance) + 0.05) / (Math.min(...luminance) + 0.05);
}

test("Flow uses a dark stage with the deck's current theme on its sheet", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/flow`);
    const main = page.getByRole("main");
    const sheet = page.getByRole("group", { name: "1 of 8", exact: true });
    await expect(sheet).toBeVisible();
    await expect(main).toHaveCSS("background-color", "rgb(21, 23, 27)");
    await expect(sheet).toHaveCSS("background-color", "rgb(255, 255, 255)");
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(sheet).toHaveCSS("background-color", "rgb(31, 34, 39)");
    await expect(main).toHaveCSS("background-color", "rgb(21, 23, 27)");
  }, { colorScheme: "light" });
});

test("an existing saved theme also carries over to offline reading", async () => {
  await withBrowserPage(async (page) => {
    await page.context().addCookies([{ name: "theme", value: "dark", url: baseUrl, httpOnly: true }]);
    await page.goto(`${baseUrl}/p/2612.00001`);
    await expect(page.getByRole("status").getByText("Available offline")).toBeVisible();
    await expect(page.locator("html")).toHaveCSS("background-color", "rgb(21, 23, 27)");
    await page.context().setOffline(true);
    assert.ok((await page.reload())?.fromServiceWorker());
    await expect(page.getByRole("group", { name: "1 of 8", exact: true })).toBeVisible();
    await expect(page.locator("html")).toHaveCSS("background-color", "rgb(21, 23, 27)");
  }, { colorScheme: "light" });
});
