import { execFileSync, fork } from "node:child_process";
import { EventEmitter, once } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before } from "node:test";
import { chromium } from "playwright";
import { expect as playwrightExpect } from "playwright/test";

const testTimeout = 30_000;
export const expect = playwrightExpect.configure({ timeout: testTimeout });

/** @param {() => Promise<void>} check */
export function expectBrowserState(check) {
  return expect(check).toPass({ timeout: testTimeout });
}

/** @typedef {{ seed?: (directory: string) => void, vars?: Record<string, string> }} LocalAppOptions */

/**
 * Waits until Settings saves a choice as soon as it changes. Before its script loads, each choice
 * has a Save button, and a change made then waits for that button.
 * @param {import("playwright").Page} page
 */
export function choicesSaveOnChange(page) {
  return expect(page.getByRole("button", { name: /^Save (settings|theme)$/ })).toHaveCount(0);
}

/** @type {string} */
export let baseUrl;
export const visitorUserAgent = "Mozilla/5.0 Chrome/159.0.0.0 Safari/537.36";

/** @param {string} cookie */
export function visitorWriteHeaders(cookie) {
  return { cookie, origin: baseUrl, "sec-fetch-site": "same-origin", "user-agent": visitorUserAgent };
}

/** @type {string} */
let stateDirectory;
/** @type {import("node:child_process").ChildProcess | undefined} */
let worker;

/** @param {LocalAppOptions} [options] */
export function useLocalApp(options) {
  before(() => startLocalApp(options));
  after(stopLocalApp);
  return async (/** @type {LocalAppOptions["seed"]} */ seed) => {
    const port = new globalThis.URL(baseUrl).port;
    await stopWorker();
    seed?.(stateDirectory);
    await startLocalApp(options, port);
  };
}

/** @param {LocalAppOptions} [options] */
async function startLocalApp({ seed, vars } = {}, port = "0") {
  if (!stateDirectory) {
    stateDirectory = await mkdtemp(join(tmpdir(), "searxiv-test-"));
    execFileSync(process.execPath, ["web/seed-local.js", stateDirectory]);
    seed?.(stateDirectory);
  }
  const envArgs = [];
  if (vars) {
    const envFile = join(stateDirectory, "test.env");
    await writeFile(envFile, Object.entries(vars).map(([key, value]) => `${key}=${value}\n`).join(""));
    envArgs.push("--env-file", envFile);
  }
  const child = fork("node_modules/wrangler/bin/wrangler.js", [
    "dev", "--config", "web/wrangler.jsonc", "--local", ...envArgs,
    "--ip", "127.0.0.1", "--port", port, "--inspector-port", "0", "--persist-to", stateDirectory,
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
    }, testTimeout);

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
}

async function stopWorker() {
  if (worker?.pid && worker.exitCode === null && worker.signalCode === null) {
    const exited = once(worker, "exit");
    worker.kill();
    await exited;
  }
}

async function stopLocalApp() {
  await stopWorker();
  if (stateDirectory) {
    await rm(stateDirectory, { recursive: true, force: true });
    stateDirectory = "";
  }
}

/**
 * @param {(page: import("playwright").Page) => Promise<void>} read
 * @param {import("playwright").BrowserContextOptions} [options]
 */
export async function withBrowserPage(read, options) {
  // Restricted macOS shells can run headless Chromium without its Mach port rendezvous service.
  const args = process.platform === "darwin" ? ["--single-process", "--in-process-gpu"] : [];
  const browser = await chromium.launch({ args, timeout: testTimeout });
  try {
    // Most tests read settled screens. motion.test.js asks for movement and covers it.
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce", ...options });
    context.setDefaultTimeout(testTimeout);
    const page = await context.newPage();
    await read(page);
  } finally {
    await browser.close();
  }
}

/**
 * Hold one real request while checking the UI, then let it reach the local Worker.
 * @param {import("playwright").Page} page
 * @param {string | RegExp} url
 * @param {() => Promise<void>} observe
 */
export async function observeBeforeResponse(page, url, observe) {
  const gate = new EventEmitter();
  const released = once(gate, "release");
  await page.route(url, async (route) => {
    await released;
    await route.continue();
  }, { times: 1 });

  try {
    await observe();
    return page.waitForResponse(url);
  } finally {
    gate.emit("release");
  }
}
