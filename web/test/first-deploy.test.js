import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { chmodSync, copyFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

/** @param {{ PIPELINE_INGEST_TOKEN?: string, OWNER_ACCESS_SECRET?: string, SEARXIV_TEST_WORKER?: string }} [overrides] */
function cloudflare(overrides) {
  const directory = mkdtempSync(join(tmpdir(), "searxiv-deploy-test-"));
  const accountId = randomBytes(16).toString("hex");
  const wrangler = join(directory, "wrangler.mjs");
  const log = join(directory, "calls.jsonl");
  copyFileSync("web/test/fixtures/wrangler.js", wrangler);
  chmodSync(wrangler, 0o700);
  const env = {
    ...process.env,
    CLOUDFLARE_ACCOUNT_ID: accountId,
    XDG_CONFIG_HOME: directory,
    WRANGLER: wrangler,
    SEARXIV_TEST_WRANGLER_LOG: log,
    ...overrides,
  };
  return {
    accountId,
    directory,
    deploy: () => spawnSync("make", ["deploy"], { env, encoding: "utf8" }),
    calls: () => readFileSync(log, "utf8").trim().split("\n").map((line) => JSON.parse(line)),
    close: () => rmSync(directory, { recursive: true, force: true }),
  };
}

test("make deploy provisions the configured storage, migrates and publishes to the selected account", (t) => {
  const cf = cloudflare();
  t.after(cf.close);
  const localConfig = readFileSync("web/wrangler.jsonc", "utf8");

  const result = cf.deploy();
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /^Public address: https:\/\/searxiv\.test-deploy\.workers\.dev$/m);
  const calls = cf.calls();
  assert.deepEqual(calls.map(({ command }) => command), [
    "secret list --format json",
    "d1 list --json",
    "d1 create searxiv --update-config=false",
    "d1 list --json",
    "r2 bucket list",
    "r2 bucket create searxiv-preview-images --update-config=false",
    "d1 migrations apply DB --remote --force",
    "d1 execute DB --remote --command",
    "deploy",
  ]);
  for (const call of calls) {
    assert.equal(call.accountId, cf.accountId);
    assert.equal(call.configHome, cf.directory);
    assert.equal(call.config.account_id, undefined);
  }
  for (const call of calls.slice(-3)) {
    assert.deepEqual(call.config.d1_databases, [{
      binding: "DB",
      database_name: "searxiv",
      database_id: "69e46043-27ca-45bc-8f18-0e3c06c3388c",
    }]);
  }
  assert.equal(readFileSync("web/wrangler.jsonc", "utf8"), localConfig);

  const repeated = cf.deploy();
  assert.equal(repeated.status, 0, repeated.stderr);
  assert.match(repeated.stdout, /No migrations to apply!/);
  assert.match(repeated.stdout, /^Public address: https:\/\/searxiv\.test-deploy\.workers\.dev$/m);
  assert.deepEqual(cf.calls().slice(calls.length).map(({ command }) => command), [
    "secret list --format json",
    "d1 list --json",
    "r2 bucket list",
    "d1 migrations apply DB --remote --force",
    "d1 execute DB --remote --command",
    "deploy",
  ]);
});

test("make deploy stops before provisioning when the Worker secret is missing", (t) => {
  const cf = cloudflare({ PIPELINE_INGEST_TOKEN: "local-value-is-not-a-worker-secret", SEARXIV_TEST_WORKER: "empty" });
  t.after(cf.close);

  const result = cf.deploy();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Missing Worker secret PIPELINE_INGEST_TOKEN/);
  assert.match(result.stderr, /wrangler secret put PIPELINE_INGEST_TOKEN --config web\/wrangler\.jsonc/);
  assert.deepEqual(cf.calls().map(({ command }) => command), ["secret list --format json"]);
});

test("make deploy lists the setup command for each missing Google secret", (t) => {
  const cf = cloudflare({ SEARXIV_TEST_WORKER: "ingest-only" });
  t.after(cf.close);

  const result = cf.deploy();
  assert.notEqual(result.status, 0);
  for (const name of ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"]) {
    assert.ok(result.stderr.includes(`Missing Worker secret ${name}`));
    assert.ok(result.stderr.includes(`wrangler secret put ${name} --config web/wrangler.jsonc`));
  }
  assert.deepEqual(cf.calls().map(({ command }) => command), ["secret list --format json"]);
});

test("make deploy requires the owner access secret in the Worker secret store", (t) => {
  const cf = cloudflare({ OWNER_ACCESS_SECRET: "local-value-is-not-a-worker-secret", SEARXIV_TEST_WORKER: "ingest-only" });
  t.after(cf.close);

  const result = cf.deploy();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Missing Worker secret OWNER_ACCESS_SECRET/);
  assert.match(result.stderr, /wrangler secret put OWNER_ACCESS_SECRET --config web\/wrangler\.jsonc/);
  assert.deepEqual(cf.calls().map(({ command }) => command), ["secret list --format json"]);
});

test("make deploy gives the secret setup command before the Worker exists", (t) => {
  const cf = cloudflare({ SEARXIV_TEST_WORKER: "absent" });
  t.after(cf.close);

  const result = cf.deploy();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /wrangler secret put PIPELINE_INGEST_TOKEN --config web\/wrangler\.jsonc/);
  assert.deepEqual(cf.calls().map(({ command }) => command), ["secret list --format json"]);
});
