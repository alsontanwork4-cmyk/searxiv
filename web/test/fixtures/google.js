import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { execFileSync } from "node:child_process";
import { createHash, generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Wrangler's public declarations include private Miniflare packages. Type the API used here.
/** @typedef {{
 *   config: string,
 *   bindings: Record<string, { type: "secret_text", value: string }>,
 *   dev: { server: { hostname: string, port: number }, inspector: false, watch: false,
 *     persist: string, outboundService: (request: Request) => Promise<Response>, logLevel: "error" }
 * }} WorkerOptions */
/** @type {{ unstable_startWorker: (options: WorkerOptions) => Promise<{ url: Promise<URL>, dispose: () => Promise<void> }> }} */
const { unstable_startWorker: startWorker } = createRequire(import.meta.url)("wrangler");

const clientId = "searxiv-fixture.apps.googleusercontent.com";
const clientSecret = "fixture-secret";

/** @param {Record<string, string>} [vars] @param {(directory: string) => void} [seed] */
export async function startGoogleApp(vars = {}, seed) {
  const directory = await mkdtemp(join(tmpdir(), "searxiv-google-"));
  process.env.WRANGLER_LOG_PATH = join(directory, "wrangler.log");
  process.env.WRANGLER_SEND_METRICS = "false";
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid: "fixture-key", alg: "RS256", use: "sig" };
  /** @type {Map<string, { redirect: string, challenge: string, nonce: string, claims: object, badSignature: boolean }>} */
  const grants = new Map();
  let exchanges = 0;

  /**
   * @param {string | URL} location
   * @param {{ claims?: object, badSignature?: boolean }} [options]
   */
  function authorize(location, { claims = {}, badSignature = false } = {}) {
    const url = new globalThis.URL(location);
    assert.equal(url.origin + url.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
    const params = url.searchParams;
    const redirect = params.get("redirect_uri");
    assert.equal(redirect, `${origin}/auth/google/callback`);
    assert.equal(params.get("client_id"), clientId);
    assert.equal(params.get("response_type"), "code");
    assert.equal(params.get("scope"), "openid email");
    assert.equal(params.get("code_challenge_method"), "S256");
    const challenge = params.get("code_challenge");
    const nonce = params.get("nonce");
    const state = params.get("state");
    assert.ok(challenge && /^[\w-]{43}$/.test(challenge));
    assert.ok(nonce && nonce.length >= 32);
    assert.ok(state && state.length >= 32);
    const code = randomUUID();
    const callback = new globalThis.URL(redirect);
    grants.set(code, { redirect: callback.href, challenge, nonce, claims, badSignature });
    callback.search = new globalThis.URLSearchParams({ code, state }).toString();
    return callback;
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
      const callback = authorize(request.url, { claims: { sub: subject } });
      await browser.send("Fetch.fulfillRequest", {
        requestId, responseCode: 302, responseHeaders: [{ name: "Location", value: callback.href }],
      });
    });
  }

  /** @param {Request} request */
  async function outbound(request) {
    if (request.url === "https://www.googleapis.com/oauth2/v3/certs" && request.method === "GET") {
      return globalThis.Response.json({ keys: [jwk] });
    }
    assert.equal(request.url, "https://oauth2.googleapis.com/token");
    assert.equal(request.method, "POST");
    const body = new globalThis.URLSearchParams(await request.text());
    assert.equal(body.get("client_id"), clientId);
    assert.equal(body.get("client_secret"), clientSecret);
    assert.equal(body.get("grant_type"), "authorization_code");
    const code = body.get("code") ?? "";
    const verifier = body.get("code_verifier") ?? "";
    const grant = grants.get(code);
    exchanges += 1;
    if (!grant || body.get("redirect_uri") !== grant.redirect ||
        createHash("sha256").update(verifier).digest("base64url") !== grant.challenge) {
      return globalThis.Response.json({ error: "invalid_grant" }, { status: 400 });
    }
    grants.delete(code);
    const header = { alg: "RS256", kid: jwk.kid, typ: "JWT" };
    const claims = {
      iss: "https://accounts.google.com",
      aud: clientId,
      sub: "100000000000000000001",
      exp: Math.floor(Date.now() / 1000) + 600,
      nonce: grant.nonce,
      ...grant.claims,
    };
    const payload = [header, claims].map((part) => Buffer.from(JSON.stringify(part)).toString("base64url")).join(".");
    const signature = sign("RSA-SHA256", grant.badSignature ? "different payload" : payload, privateKey);
    return globalThis.Response.json({ id_token: `${payload}.${signature.toString("base64url")}` });
  }

  execFileSync(process.execPath, ["web/seed-local.js", directory]);
  seed?.(directory);
  const worker = await startWorker({
    config: "web/wrangler.jsonc",
    bindings: {
      GOOGLE_CLIENT_ID: { type: "secret_text", value: clientId },
      GOOGLE_CLIENT_SECRET: { type: "secret_text", value: clientSecret },
      ...Object.fromEntries(Object.entries(vars).map(([key, value]) => [key, { type: "secret_text", value }])),
    },
    dev: { server: { hostname: "127.0.0.1", port: 0 }, inspector: false, watch: false,
      persist: directory, outboundService: outbound, logLevel: "error" },
  });
  const { origin } = await worker.url;
  return {
    origin, authorize, followGoogleInBrowser,
    get exchanges() { return exchanges; },
    async close() {
      await worker.dispose();
      await rm(directory, { recursive: true, force: true, maxRetries: 3 });
    },
  };
}
