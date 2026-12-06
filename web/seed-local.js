import { execFileSync } from "node:child_process";
import { join, resolve } from "node:path";
import deck from "../contract/samples/valid-all-slide-types.json" with { type: "json" };
import { checkDeck } from "./deck_contract.js";

const verdict = checkDeck(deck);
if (!verdict.valid) throw new Error(JSON.stringify(verdict.errors));

const cover = deck.slides[0];
if (!cover?.originalTitle) throw new Error("The sample deck needs a paper title.");

const stateDirectory = resolve(process.argv[2] ?? ".wrangler/state");
const localDb = ["DB", "--config", "web/wrangler.jsonc", "--local", "--persist-to", stateDirectory];

/** @param {string} value */
function sqlText(value) {
  return `'${value.replaceAll("'", "''")}'`;
}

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
runWrangler(["d1", "execute", ...localDb, "--command", `
  INSERT INTO papers (arxiv_id, title)
  VALUES (${sqlText(deck.arxivId)}, ${sqlText(cover.originalTitle)})
  ON CONFLICT (arxiv_id) DO NOTHING;

  INSERT INTO decks (arxiv_id, paper_version, content, state, evidence, cost_usd_micros)
  VALUES (${sqlText(deck.arxivId)}, ${deck.paperVersion},
    ${sqlText(JSON.stringify(deck))}, 'published', '[]', 0)
  ON CONFLICT (arxiv_id, paper_version) DO NOTHING;

  INSERT INTO paper_metadata (arxiv_id, paper_version, primary_topic, abstract)
  VALUES (${sqlText(deck.arxivId)}, ${deck.paperVersion}, 'Efficient inference',
    'We compare selective retention with a cache that retains every result.')
  ON CONFLICT (arxiv_id, paper_version) DO NOTHING;
`]);
