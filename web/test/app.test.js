import assert from "node:assert/strict";
import { execFileSync, fork } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { chromium } from "playwright";

const headline = "Cache less and still reuse work";
// Restricted macOS shells can run headless Chromium without its Mach port rendezvous service.
const browserArgs = process.platform === "darwin" ? ["--single-process", "--in-process-gpu"] : [];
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

test("the feed serves the seeded deck headline in HTML", async () => {
  const response = await fetch(baseUrl);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/);
  assert.ok((await response.text()).includes(headline));
});

test("a first visit creates a guest with a long-lived HttpOnly cookie and a generated name", async () => {
  const response = await fetch(baseUrl);
  assert.equal(response.status, 200);
  const [cookie] = response.headers.getSetCookie();
  assert.ok(cookie, "the first visit sets a guest cookie");
  assert.match(cookie, /; HttpOnly(?:;|$)/i);
  assert.match(cookie, /; Path=\/(?:;|$)/i);
  const maxAge = /; Max-Age=(\d+)/i.exec(cookie);
  assert.ok(maxAge && Number(maxAge[1]) >= 365 * 24 * 60 * 60);
  assert.match(response.headers.get("cache-control") ?? "", /\bno-store\b/);

  const [identity] = cookie.split(";");
  const profile = await fetch(`${baseUrl}/api/me`, { headers: { cookie: identity } });
  assert.equal(profile.status, 200);
  assert.match(profile.headers.get("cache-control") ?? "", /\bno-store\b/);
  const { id, displayName } = await profile.json();
  assert.ok(id);
  assert.ok(!identity.endsWith(`=${id}`), "the profile id does not reveal the cookie token");
  assert.match(displayName, /^Guest [0-9a-f]{8}$/);
  assert.deepEqual(profile.headers.getSetCookie(), []);
});

test("profile updates persist across visits and apply only to the guest with that cookie", async () => {
  const guest = await fetch(`${baseUrl}/api/me`);
  const [cookie] = guest.headers.getSetCookie();
  const headers = { cookie: cookie.split(";")[0], "content-type": "application/json" };
  const initial = await guest.json();
  assert.deepEqual(initial.preferences, { defaultTab: "for-you", defaultSort: "newest" });

  const updated = await fetch(`${baseUrl}/api/me`, {
    method: "PATCH",
    headers,
    body: JSON.stringify({ preferences: { defaultTab: "trending", defaultSort: "shortest" } }),
  });
  assert.equal(updated.status, 200);
  const preferences = { defaultTab: "trending", defaultSort: "shortest" };
  assert.deepEqual(await updated.json(), { ...initial, preferences });

  const partialUpdate = await fetch(`${baseUrl}/api/me`, {
    method: "PATCH",
    headers,
    body: JSON.stringify({ preferences: { defaultTab: "fresh" } }),
  });
  assert.equal(partialUpdate.status, 200);
  const expected = { ...initial, preferences: { defaultTab: "fresh", defaultSort: "shortest" } };
  assert.deepEqual(await partialUpdate.json(), expected);

  const paper = await fetch(`${baseUrl}/p/2612.00001`, { headers });
  assert.equal(paper.status, 200);
  assert.deepEqual(paper.headers.getSetCookie(), []);
  const returning = await fetch(`${baseUrl}/api/me`, { headers });
  assert.deepEqual(await returning.json(), expected);

  const otherGuest = await fetch(`${baseUrl}/api/me`);
  const otherProfile = await otherGuest.json();
  assert.notEqual(otherProfile.id, initial.id);
  assert.deepEqual(otherProfile.preferences, { defaultTab: "for-you", defaultSort: "newest" });
});

test("a guest can update their display name through the profile API and invalid updates leave it intact", async () => {
  const url = `${baseUrl}/api/me`;
  const guest = await fetch(url);
  const [cookie] = guest.headers.getSetCookie();
  const headers = { cookie: cookie.split(";")[0], "content-type": "application/json" };
  const initial = await guest.json();

  const renamed = await fetch(url, {
    method: "PATCH",
    headers,
    body: JSON.stringify({ displayName: "Paper Reader" }),
  });
  assert.equal(renamed.status, 200);
  const expected = { ...initial, displayName: "Paper Reader" };
  assert.deepEqual(await renamed.json(), expected);

  const invalid = await fetch(url, {
    method: "PATCH",
    headers,
    body: JSON.stringify({ displayName: "   ", preferences: { defaultTab: "fresh" } }),
  });
  assert.equal(invalid.status, 400);
  assert.match((await invalid.json()).error, /display name/i);
  assert.deepEqual(await (await fetch(url, { headers })).json(), expected);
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
  const browser = await chromium.launch({ args: browserArgs });
  try {
    const page = await browser.newPage({ javaScriptEnabled: false, viewport: { width: 375, height: 667 } });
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
  } finally {
    await browser.close();
  }
});

test("a guest can see and change their display name and preferences in Settings", async () => {
  const browser = await chromium.launch({ args: browserArgs });
  try {
    const page = await browser.newPage({ viewport: { width: 375, height: 667 } });
    await page.goto(baseUrl);
    const [cookie] = await page.context().cookies(baseUrl);
    assert.ok(cookie?.httpOnly);
    assert.ok(cookie.secure);
    assert.ok(!(await page.evaluate(() => globalThis.document.cookie)).includes(`${cookie.name}=`));

    await page.getByRole("link", { name: "Settings" }).click();
    assert.ok(await page.getByRole("heading", { name: "Settings", level: 1 }).isVisible());
    const displayName = page.getByRole("textbox", { name: "Display name" });
    const defaultTab = page.getByRole("combobox", { name: "Default tab" });
    const defaultSort = page.getByRole("combobox", { name: "Default order" });
    const profileUrl = `${baseUrl}/api/me`;
    const initial = await (await page.request.get(profileUrl)).json();
    assert.match(await displayName.inputValue(), /^Guest [0-9a-f]{8}$/);
    assert.equal(await displayName.inputValue(), initial.displayName);
    assert.equal(await defaultTab.inputValue(), "for-you");
    assert.equal(await defaultSort.inputValue(), "newest");

    await displayName.fill("Paper & Pencil");
    await defaultTab.selectOption({ label: "Topics" });
    await defaultSort.selectOption({ label: "Longest" });
    await page.getByRole("button", { name: "Save settings" }).click();
    await page.getByText("Settings saved.", { exact: true }).waitFor();
    await page.reload();

    assert.equal(await displayName.inputValue(), "Paper & Pencil");
    assert.equal(await defaultTab.inputValue(), "topics");
    assert.equal(await defaultSort.inputValue(), "longest");
    assert.deepEqual(await (await page.request.get(profileUrl)).json(), {
      id: initial.id,
      displayName: "Paper & Pencil",
      preferences: { defaultTab: "topics", defaultSort: "longest" },
    });
  } finally {
    await browser.close();
  }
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
