import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { stripVTControlCharacters } from "node:util";
import ts from "typescript";
import { sampleDeckSql } from "./seed.js";

const localConfig = "web/wrangler.jsonc";
const wrangler = process.env.WRANGLER ?? "./node_modules/.bin/wrangler";
const requiredSecrets = [
  "PIPELINE_INGEST_TOKEN",
  "OWNER_ACCESS_SECRET",
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
];

/** @typedef {{
 *   name?: string,
 *   d1_databases?: { binding: string, database_name: string, database_id: string }[],
 *   r2_buckets?: { binding: string, bucket_name: string }[]
 * }} WranglerConfig */

/** @param {string[]} args @param {string} [config] @param {string} [outputPath] */
function run(args, config = localConfig, outputPath) {
  return execFileSync(wrangler, [...args, "--config", config], {
    encoding: "utf8",
    env: {
      ...process.env,
      WRANGLER_SEND_METRICS: "false",
      ...(outputPath && { WRANGLER_OUTPUT_FILE_PATH: outputPath }),
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
}

/** @param {string} name */
function findDatabase(name) {
  /** @type {{ name: string, uuid: string }[]} */
  const databases = JSON.parse(run(["d1", "list", "--json"]));
  return databases.find((database) => database.name === name);
}

/** @param {string | undefined} workerName */
function requireWorkerSecrets(workerName) {
  /** @type {{ name: string, type: string }[]} */
  let secrets;
  try {
    secrets = JSON.parse(run(["secret", "list", "--format", "json"]));
  } catch (error) {
    if (!(error instanceof Error) ||
        !stripVTControlCharacters(error.message).includes(`Worker "${workerName}" not found.`)) throw error;
    secrets = [];
  }
  const configured = new Set(secrets.filter(({ type }) => type === "secret_text").map(({ name }) => name));
  const missing = requiredSecrets.filter((name) => !configured.has(name));
  if (missing.length) {
    throw new Error(missing.map((name) => `Missing Worker secret ${name}. Run:
  ./node_modules/.bin/wrangler secret put ${name} --config ${localConfig}`).join("\n"));
  }
}

function deploy() {
  if (!process.env.CLOUDFLARE_ACCOUNT_ID?.trim()) {
    throw new Error("Set CLOUDFLARE_ACCOUNT_ID to the Cloudflare account that should receive this deploy.");
  }
  const { config, error } = ts.parseConfigFileTextToJson(localConfig, readFileSync(localConfig, "utf8"));
  if (error) throw new Error(ts.flattenDiagnosticMessageText(error.messageText, "\n"));
  /** @type {WranglerConfig} */
  const rawConfig = config;
  const database = rawConfig.d1_databases?.find(({ binding }) => binding === "DB");
  const bucket = rawConfig.r2_buckets?.find(({ binding }) => binding === "PREVIEW_IMAGES");
  if (!database?.database_name || !bucket?.bucket_name) {
    throw new Error("Wrangler must configure the DB and PREVIEW_IMAGES bindings.");
  }

  requireWorkerSecrets(rawConfig.name);
  let hostedDatabase = findDatabase(database.database_name);
  if (!hostedDatabase) {
    run(["d1", "create", database.database_name, "--update-config=false"]);
    hostedDatabase = findDatabase(database.database_name);
  }
  if (!hostedDatabase?.uuid) throw new Error(`Could not find the ID of D1 database ${database.database_name}.`);

  // Wrangler's R2 list uses labelled rows. Match the entire bucket name.
  const bucketRows = stripVTControlCharacters(run(["r2", "bucket", "list"]));
  const buckets = [...bucketRows.matchAll(/^name:[ \t]+(\S+)[ \t]*$/gm)].map((match) => match[1]);
  if (!buckets.includes(bucket.bucket_name)) {
    run(["r2", "bucket", "create", bucket.bucket_name, "--update-config=false"]);
  }

  // Keep the config next to Wrangler's original so relative paths still resolve.
  const deployConfig = `web/.wrangler-deploy-${randomUUID()}.json`;
  const outputDirectory = mkdtempSync(join(tmpdir(), "searxiv-deploy-"));
  const outputPath = join(outputDirectory, "output.jsonl");
  try {
    database.database_id = hostedDatabase.uuid;
    writeFileSync(deployConfig, JSON.stringify(rawConfig), { flag: "wx" });
    process.stdout.write(run(["d1", "migrations", "apply", "DB", "--remote", "--force"], deployConfig));
    process.stdout.write(run(["d1", "execute", "DB", "--remote", "--command", sampleDeckSql], deployConfig));
    process.stdout.write(run(["deploy"], deployConfig, outputPath));

    /** @type {{ type: string, targets?: string[] }[]} */
    const events = readFileSync(outputPath, "utf8").trim().split("\n").map((line) => JSON.parse(line));
    const address = events.find(({ type }) => type === "deploy")?.targets
      ?.find((target) => /^https:\/\/[\w.-]+\.workers\.dev$/.test(target));
    if (!address) throw new Error("Wrangler did not report a public workers.dev address.");
    process.stdout.write(`Public address: ${address}\n`);
  } finally {
    rmSync(deployConfig, { force: true });
    rmSync(outputDirectory, { recursive: true, force: true });
  }
}

try {
  deploy();
} catch (error) {
  process.stderr.write(`Deploy failed: ${error instanceof Error ? error.message : error}\n`);
  process.exitCode = 1;
}
