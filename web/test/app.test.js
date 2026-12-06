import assert from "node:assert/strict";
import { test } from "node:test";
import { baseUrl, expect, useLocalApp, withBrowserPage } from "./local-app.js";

useLocalApp();

const paperTitle = "Selective Caching for Repeated Requests";

test("the feed serves the seeded deck title in HTML", async () => {
  const response = await fetch(baseUrl);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/);
  assert.ok((await response.text()).includes(paperTitle));
});

test("a paper address serves its deck in HTML or gives 404 for an unknown paper", async () => {
  const response = await fetch(`${baseUrl}/p/2612.00001`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/);
  const paperPage = await response.text();
  assert.ok(paperPage.includes("Selective Caching for Repeated Requests"));
  assert.ok(paperPage.includes('<meta property="og:title" content="Cache less and still reuse work">'));

  const missingPaper = await fetch(`${baseUrl}/p/2612.99999`, { redirect: "manual" });
  assert.equal(missingPaper.status, 404);
});

test("a reader can return from a not-found page to the feed and open a paper", async () => {
  await withBrowserPage(async (page) => {
    const response = await page.goto(`${baseUrl}/missing-address`);
    assert.equal(response?.status(), 404);
    await expect(page).toHaveURL(`${baseUrl}/missing-address`);
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();

    await page.getByRole("link", { name: "Back to the feed" }).click();
    await expect(page).toHaveURL(`${baseUrl}/`);
    await expect(page.getByRole("group", { name: "1 of 8" }).getByRole("heading", { name: paperTitle })).toBeVisible();

    await page.getByRole("link", { name: paperTitle }).click();
    await expect(page).toHaveURL(`${baseUrl}/p/2612.00001`);
    await page.getByRole("heading", { name: "Selective Caching for Repeated Requests", level: 1 }).waitFor();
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
