import deck from "../contract/samples/valid-all-slide-types.json" with { type: "json" };
import { checkDeck } from "./deck_contract.js";

const verdict = checkDeck(deck);
if (!verdict.valid) throw new Error(JSON.stringify(verdict.errors));

const cover = deck.slides[0];
if (!cover?.originalTitle || !cover.figure) throw new Error("The sample deck needs a paper title and cover figure.");

/** @param {string} value */
function sqlText(value) {
  return `'${value.replaceAll("'", "''")}'`;
}

export const sampleDeckSql = `
  INSERT INTO papers (arxiv_id, title)
  VALUES (${sqlText(deck.arxivId)}, ${sqlText(cover.originalTitle)})
  ON CONFLICT (arxiv_id) DO NOTHING;

  INSERT INTO decks (arxiv_id, paper_version, content, state, evidence, cost_usd_micros)
  VALUES (${sqlText(deck.arxivId)}, ${deck.paperVersion},
    ${sqlText(JSON.stringify(deck))}, 'published', '[]', 0)
  ON CONFLICT (arxiv_id, paper_version) DO UPDATE
    SET content = json_set(decks.content, '$.slides[0].figure', json_extract(excluded.content, '$.slides[0].figure'))
    WHERE json_extract(decks.content, '$.slides[0].originalTitle') = ${sqlText(cover.originalTitle)}
      AND json_type(decks.content, '$.slides[0].figure') IS NULL;

  INSERT INTO paper_metadata (arxiv_id, paper_version, primary_topic, abstract)
  VALUES (${sqlText(deck.arxivId)}, ${deck.paperVersion}, 'Efficient inference',
    'We compare selective retention with a cache that retains every result.')
  ON CONFLICT (arxiv_id, paper_version) DO NOTHING;
`;
