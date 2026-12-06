import assert from "node:assert/strict";
import { execFileSync, fork } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { chromium } from "playwright";

const headline = "Cache less and still reuse work";
/** @type {string} */
let baseUrl;
/** @type {string} */
let stateDirectory;
/** @type {import("node:child_process").ChildProcess | undefined} */
let worker;

before(async () => {
  stateDirectory = await mkdtemp(join(tmpdir(), "searxiv-test-"));
  execFileSync(process.execPath, ["web/seed-local.js", stateDirectory]);
  const child = fork("node_modules/wrangler/bin/wrangler.js", [
    "dev", "--config", "web/wrangler.jsonc", "--local",
    "--ip", "127.0.0.1", "--port", "0", "--inspector-port", "0", "--persist-to", stateDirectory,
  ], {
    env: {
      ...process.env,
      WRANGLER_REGISTRY_PATH: join(stateDirectory, "registry"),
      WRANGLER_LOG_PATH: join(stateDirectory, "wrangler.log"),
      WRANGLER_HIDE_BANNER: "true",
      WRANGLER_SEND_METRICS: "false",
    },
    stdio: ["ignore", "pipe", "pipe", "ipc"],
  });
  worker = child;

  baseUrl = await new Promise((resolve, reject) => {
    let output = "";
    const startupTimeout = setTimeout(() => {
      reject(new Error(`Wrangler did not start:\n${output}`));
    }, 20_000);

    child.once("error", (error) => {
      clearTimeout(startupTimeout);
      reject(error);
    });
    child.once("exit", (code) => {
      clearTimeout(startupTimeout);
      reject(new Error(`Wrangler exited (${code}):\n${output}`));
    });
    child.stderr?.on("data", (chunk) => { output += chunk; });
    child.stdout?.on("data", (chunk) => { output += chunk; });
    child.on("message", (message) => {
      if (typeof message !== "string") return;
      const { event, port } = JSON.parse(message);
      if (event !== "DEV_SERVER_READY") return;
      clearTimeout(startupTimeout);
      resolve(`http://127.0.0.1:${port}`);
    });
  });
});

after(async () => {
  if (worker?.pid && worker.exitCode === null && worker.signalCode === null) {
    const exited = once(worker, "exit");
    worker.kill();
    await exited;
  }
  if (stateDirectory) await rm(stateDirectory, { recursive: true, force: true });
});

/**
 * @param {(page: import("playwright").Page) => Promise<void>} read
 * @param {import("playwright").BrowserContextOptions} [options]
 */
async function withBrowserPage(read, options) {
  // Restricted macOS shells can run headless Chromium without its Mach port rendezvous service.
  const args = process.platform === "darwin" ? ["--single-process", "--in-process-gpu"] : [];
  const browser = await chromium.launch({ args });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, ...options });
    page.setDefaultTimeout(3_000);
    await read(page);
  } finally {
    await browser.close();
  }
}

test("the feed serves the seeded deck headline in HTML", async () => {
  const response = await fetch(baseUrl);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/);
  assert.ok((await response.text()).includes(headline));
});

test("a paper address serves its deck in HTML or gives 404 for an unknown paper", async () => {
  const response = await fetch(`${baseUrl}/p/2612.00001`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/);
  const paperPage = await response.text();
  assert.ok(paperPage.includes("Selective Caching for Repeated Requests"));
  assert.ok(paperPage.includes(headline));

  const missingPaper = await fetch(`${baseUrl}/p/2612.99999`, { redirect: "manual" });
  assert.equal(missingPaper.status, 404);
});

test("a reader can return from a not-found page to the feed and open a paper", async () => {
  await withBrowserPage(async (page) => {
    const response = await page.goto(`${baseUrl}/missing-address`);
    assert.equal(response?.status(), 404);
    assert.equal(page.url(), `${baseUrl}/missing-address`);
    assert.ok(await page.getByRole("heading", { name: "Page not found" }).isVisible());

    await page.getByRole("link", { name: "Back to the feed" }).click();
    assert.equal(page.url(), `${baseUrl}/`);
    assert.ok(await page.getByRole("heading", { name: headline }).isVisible());

    await page.getByRole("link", { name: headline }).click();
    assert.equal(page.url(), `${baseUrl}/p/2612.00001`);
    assert.ok(await page.getByRole("heading", { name: headline, level: 1 }).isVisible());
  }, { javaScriptEnabled: false, viewport: { width: 375, height: 667 } });
});

test("successful and not-found pages carry the security headers", async () => {
  for (const path of ["/", "/p/2612.00001", "/p/2612.99999", "/missing-address"]) {
    const { headers } = await fetch(`${baseUrl}${path}`);
    const csp = headers.get("content-security-policy") ?? "";
    assert.match(csp, /(?:^|; )default-src 'self'(?:;|$)/, path);
    assert.match(csp, /(?:^|; )frame-ancestors 'none'(?:;|$)/, path);
    assert.equal(headers.get("x-content-type-options"), "nosniff", path);
    assert.equal(headers.get("x-frame-options"), "DENY", path);
    assert.equal(headers.get("referrer-policy"), "no-referrer", path);
    assert.match(headers.get("strict-transport-security") ?? "", /^max-age=[1-9]\d*/, path);
    assert.match(headers.get("permissions-policy") ?? "", /camera=\(\)/, path);
  }
});

test("primary navigation reaches each reader page", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(baseUrl);
    const navigation = page.getByRole("navigation", { name: "Main" });
    const main = page.getByRole("main");
    for (const [name, path] of [
      ["Explore", "/explore"], ["Flow", "/flow"], ["Library", "/library"],
      ["Settings", "/settings"], ["Feed", "/"],
    ]) {
      const link = navigation.getByRole("link", { name, exact: true });
      await link.click();
      assert.equal(page.url(), `${baseUrl}${path}`);
      assert.ok(await main.getByRole("heading", { name, level: 1 }).isVisible());
      assert.equal(await link.getAttribute("aria-current"), "page");
    }
  });
});

test("the shell adapts from three columns to an icon rail and a bottom tab bar", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(baseUrl);
    const navigation = page.getByRole("navigation", { name: "Main" });
    const main = page.getByRole("main");
    const rightRail = page.getByRole("complementary");
    const feed = navigation.getByRole("link", { name: "Feed", exact: true });
    const feedLabel = feed.getByText("Feed", { exact: true });

    const wideNav = await navigation.boundingBox();
    const wideMain = await main.boundingBox();
    const wideRight = await rightRail.boundingBox();
    assert.ok(wideNav && wideMain && wideRight, "all three columns are visible at 1440px");
    assert.ok(wideNav.x + wideNav.width <= wideMain.x);
    assert.ok(wideMain.x + wideMain.width <= wideRight.x);
    assert.ok(await feedLabel.isVisible());

    await page.setViewportSize({ width: 1100, height: 900 });
    assert.ok(await rightRail.isVisible());
    assert.ok(!(await feedLabel.isVisible()));

    await page.setViewportSize({ width: 900, height: 700 });
    const iconRail = await navigation.boundingBox();
    const tabletMain = await main.boundingBox();
    assert.ok(iconRail && tabletMain && iconRail.x + iconRail.width <= tabletMain.x);
    assert.ok(iconRail.width < wideNav.width);
    assert.ok(await feed.isVisible());
    assert.ok(!(await rightRail.isVisible()));

    await page.setViewportSize({ width: 375, height: 667 });
    const bottomBar = await navigation.boundingBox();
    const phoneMain = await main.boundingBox();
    assert.ok(bottomBar && phoneMain);
    assert.equal(bottomBar.y + bottomBar.height, 667);
    assert.equal(bottomBar.width, 375);
    assert.equal(phoneMain.width, 375);
    assert.equal(await navigation.getByRole("link").count(), 5);
    assert.ok(await feedLabel.isVisible());
    assert.ok(!(await rightRail.isVisible()));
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
    assert.ok(await matchSystem.isChecked());
    await page.getByRole("radio", { name: "Dark", exact: true }).check();
    await saveTheme.click();
    await page.goto(`${baseUrl}/p/2612.00001`);
    assert.equal(await paintedTheme(page), "dark");

    await page.emulateMedia({ colorScheme: "dark" });
    await settings.click();
    assert.ok(await page.getByRole("radio", { name: "Dark", exact: true }).isChecked());
    await page.getByRole("radio", { name: "Light", exact: true }).check();
    await saveTheme.click();
    await page.reload();
    assert.equal(await paintedTheme(page), "light");
    assert.ok(await page.getByRole("radio", { name: "Light", exact: true }).isChecked());

    await matchSystem.check();
    await saveTheme.click();
    assert.equal(await paintedTheme(page), "dark");
    assert.ok(await matchSystem.isChecked());
    await page.emulateMedia({ colorScheme: "light" });
    assert.equal(await paintedTheme(page), "light");
  }, { colorScheme: "light", javaScriptEnabled: false });
});

/** @param {import("playwright").Page} page */
async function paintedTheme(page) {
  // Capture a frame so headless Chromium records its paint timing.
  await page.screenshot();
  const paints = await page.evaluate(() => performance.getEntriesByType("paint").map(({ name }) => name));
  assert.ok(paints.includes("first-paint"), `Chromium reported paint entries ${paints}`);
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
    assert.ok(await page.getByRole("main").evaluate((main) => main === main.ownerDocument.activeElement));

    const theme = page.getByRole("group", { name: "Theme" });
    await page.keyboard.press("Tab");
    await assertVisibleFocus(theme.getByRole("radio", { name: "Match system" }));
    await page.keyboard.press("ArrowLeft");
    await assertVisibleFocus(theme.getByRole("radio", { name: "Dark" }));
    await page.keyboard.press("Tab");
    await assertVisibleFocus(page.getByRole("button", { name: "Save theme" }));
    await page.keyboard.press("Enter");
    await page.waitForURL(`${baseUrl}/settings`, { waitUntil: "load" });
    assert.ok(await theme.getByRole("radio", { name: "Dark" }).isChecked());
  }, { viewport: { width: 375, height: 667 } });
});

/** @param {import("playwright").Locator} control */
async function assertVisibleFocus(control) {
  assert.ok(await control.evaluate((element) => {
    const style = getComputedStyle(element);
    const bounds = element.getBoundingClientRect();
    return element.matches(":focus-visible") && style.outlineStyle !== "none"
      && Number.parseFloat(style.outlineWidth) > 0 && bounds.bottom > 0;
  }), `expected visible keyboard focus on ${control}`);
}

test("Settings links to Privacy and Terms pages marked for the owner's review", async () => {
  await withBrowserPage(async (page) => {
    for (const [name, path] of [["Privacy", "/privacy"], ["Terms", "/terms"]]) {
      await page.goto(`${baseUrl}/settings`);
      await page.getByRole("link", { name, exact: true }).click();
      assert.equal(page.url(), `${baseUrl}${path}`);
      const main = page.getByRole("main");
      assert.ok(await main.getByRole("heading", { name, level: 1 }).isVisible());
      assert.ok(await main.getByText("Placeholder for the owner's review.").isVisible());
    }
  });
});
