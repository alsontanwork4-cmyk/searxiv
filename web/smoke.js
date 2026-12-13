import assert from "node:assert/strict";
import process from "node:process";
import { URL } from "node:url";

/** @param {URL} url @param {number} status @param {string} heading */
async function checkPage(url, status, heading) {
  const response = await globalThis.fetch(url, {
    redirect: "manual",
    signal: globalThis.AbortSignal.timeout(30_000),
  });
  assert.equal(response.status, status, `${url}: expected HTTP ${status}, got ${response.status}`);
  const { headers } = response;
  const csp = headers.get("content-security-policy") ?? "";
  assert.match(headers.get("content-type") ?? "", /^text\/html\b/, `${url}: expected HTML`);
  assert.match(csp, /(?:^|; )default-src 'self'(?:;|$)/, `${url}: default-src`);
  assert.match(csp, /(?:^|; )frame-ancestors 'none'(?:;|$)/, `${url}: frame-ancestors`);
  assert.equal(headers.get("x-content-type-options"), "nosniff", `${url}: X-Content-Type-Options`);
  assert.equal(headers.get("x-frame-options"), "DENY", `${url}: X-Frame-Options`);
  assert.equal(headers.get("referrer-policy"), "no-referrer", `${url}: Referrer-Policy`);
  assert.match(headers.get("strict-transport-security") ?? "", /^max-age=[1-9]\d*/, `${url}: Strict-Transport-Security`);
  assert.match(headers.get("permissions-policy") ?? "", /camera=\(\)/, `${url}: Permissions-Policy`);
  assert.ok((await response.text()).includes(heading), `${url}: missing “${heading}”`);
}

try {
  if (!process.env.URL) throw new Error("Usage: make smoke URL=https://your-worker.workers.dev");
  const baseUrl = new URL(process.env.URL);
  // New approvals push the sample paper off the first page.
  await checkPage(new URL("/", baseUrl), 200, '<article id="board-');
  await checkPage(new URL("/missing-address", baseUrl), 404, "Page not found");
  process.stdout.write(`Smoke test passed for ${baseUrl.origin}\n`);
} catch (error) {
  process.stderr.write(`Smoke test failed: ${error instanceof Error ? error.message : error}\n`);
  process.exitCode = 1;
}
