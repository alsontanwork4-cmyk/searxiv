import { readFileSync } from "node:fs";

import { checkDeck } from "../web/deck_contract.js";

/** @type {unknown[]} */
const decks = JSON.parse(readFileSync(0, "utf8"));
process.stdout.write(JSON.stringify(decks.map(checkDeck)));
