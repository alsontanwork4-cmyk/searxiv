import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { baseUrl, useLocalApp } from "./local-app.js";

const token = "number-checking-test-token";
useLocalApp({ vars: { PIPELINE_INGEST_TOKEN: token } });

test("ingest carries supported and suspicious numbers in the private receipt", async () => {
  const deck = JSON.parse(await readFile("contract/samples/valid-all-slide-types.json", "utf8"));
  deck.arxivId = "2612.01007";
  deck.summary = "The paper compared loss after 10 and 4 epochs.";
  const passage = "Loss was evaluated after 10 epochs.";
  const evidence = [
    { path: "/summary", value: "10", status: "supported", passage },
    { path: "/summary", value: "4", status: "suspicious", passage: null },
  ];
  const request = {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ deck, evidence, costUsdMicros: 0 }),
  };
  const endpoint = `${baseUrl}/api/ingest/decks`;
  const accepted = await fetch(endpoint, request);
  assert.equal(accepted.status, 201);
  assert.deepEqual((await accepted.json()).evidence, evidence);

  const retry = await fetch(endpoint, request);
  assert.equal(retry.status, 200);
  assert.deepEqual((await retry.json()).evidence, evidence);

  const feed = await fetch(`${baseUrl}/api/feed`);
  assert.equal(feed.status, 200);
  assert.ok(!(await feed.text()).includes(passage));
});
