#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import process from "node:process";

const args = process.argv.slice(2);
const configPath = args.splice(args.indexOf("--config"), 2)[1];
const config = JSON.parse(readFileSync(configPath, "utf8"));
const commandIndex = args.indexOf("--command");
const command = (commandIndex === -1 ? args : args.slice(0, commandIndex + 1)).join(" ");
const log = process.env.SEARXIV_TEST_WRANGLER_LOG ?? "";
const previousCalls = existsSync(log)
  ? readFileSync(log, "utf8").trim().split("\n").map((line) => JSON.parse(line))
  : [];
appendFileSync(log, JSON.stringify({
  command,
  accountId: process.env.CLOUDFLARE_ACCOUNT_ID,
  configHome: process.env.XDG_CONFIG_HOME,
  config,
}) + "\n");

const alreadyRan = (/** @type {string} */ prefix) =>
  previousCalls.some((call) => call.command.startsWith(prefix));

switch (command) {
  case "secret list --format json": {
    if (process.env.SEARXIV_TEST_WORKER === "absent") {
      process.stderr.write('Worker "searxiv" not found.\nIf this is a new Worker, run `wrangler deploy` first to create it.\n');
      process.exit(1);
    }
    const names = process.env.SEARXIV_TEST_WORKER === "ingest-only"
      ? ["PIPELINE_INGEST_TOKEN"]
      : ["PIPELINE_INGEST_TOKEN", "OWNER_ACCESS_SECRET", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"];
    process.stdout.write(JSON.stringify(process.env.SEARXIV_TEST_WORKER === "empty"
      ? []
      : names.map((name) => ({ name, type: "secret_text" }))));
    break;
  }
  case "d1 list --json":
    process.stdout.write(JSON.stringify(alreadyRan("d1 create ") ? [{
      name: "searxiv",
      uuid: "69e46043-27ca-45bc-8f18-0e3c06c3388c",
    }] : []));
    break;
  case "r2 bucket list":
    process.stdout.write("Listing buckets...\nname:           searxiv-preview-images-backup\n");
    if (alreadyRan("r2 bucket create ")) {
      process.stdout.write("name:           searxiv-preview-images\n");
    }
    break;
  case "d1 create searxiv --update-config=false":
  case "r2 bucket create searxiv-preview-images --update-config=false":
    break;
  case "d1 migrations apply DB --remote --force":
  case "d1 execute DB --remote --command": {
    // Run the real migrations and seed against local D1 in the fake account.
    const state = join(dirname(log), "d1");
    const localArgs = args.map((arg) => arg === "--remote" ? "--local" : arg);
    execFileSync(process.execPath, [
      "node_modules/wrangler/bin/wrangler.js", ...localArgs,
      "--config", configPath, "--persist-to", state,
    ], {
      env: {
        ...process.env,
        WRANGLER_LOG_PATH: join(state, "wrangler.log"),
      },
      stdio: ["ignore", "inherit", "inherit"],
    });
    break;
  }
  case "deploy":
    appendFileSync(process.env.WRANGLER_OUTPUT_FILE_PATH ?? "", JSON.stringify({
      type: "deploy", version: 1, targets: ["https://searxiv.test-deploy.workers.dev"],
    }) + "\n");
    break;
  default:
    throw new Error(`Unexpected Wrangler command: ${command}`);
}
