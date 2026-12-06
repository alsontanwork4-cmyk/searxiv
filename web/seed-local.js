import { execFileSync } from "node:child_process";
import { join, resolve } from "node:path";
import { sampleDeckSql } from "./seed.js";

const stateDirectory = resolve(process.argv[2] ?? ".wrangler/state");
const localDb = ["DB", "--config", "web/wrangler.jsonc", "--local", "--persist-to", stateDirectory];

/** @param {string[]} args */
function runWrangler(args) {
  execFileSync(process.execPath, ["node_modules/wrangler/bin/wrangler.js", ...args], {
    env: {
      ...process.env,
      WRANGLER_HIDE_BANNER: "true",
      WRANGLER_SEND_METRICS: "false",
      WRANGLER_LOG_PATH: join(stateDirectory, "seed.log"),
    },
    stdio: ["ignore", "inherit", "inherit"],
  });
}

runWrangler(["d1", "migrations", "apply", ...localDb]);
runWrangler(["d1", "execute", ...localDb, "--command", sampleDeckSql]);
