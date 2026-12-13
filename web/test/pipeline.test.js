import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import sampleDeck from "../../contract/samples/valid-all-slide-types.json" with { type: "json" };
import { baseUrl, useLocalApp } from "./local-app.js";

const pipelineToken = "test-daily-pipeline";
useLocalApp({ vars: { PIPELINE_INGEST_TOKEN: pipelineToken } });

/** @param {string} path @param {unknown} body */
function postToIngest(path, body) {
  return fetch(`${baseUrl}/api/ingest/${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${pipelineToken}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

test("the daily budget holds simultaneous requests and counts settled failures", async () => {
  const request = { arxivId: "2612.04200", paperVersion: 1, reserveUsdMicros: 70, dailyLimitUsdMicros: 100 };
  const reserve = async () => (await postToIngest("charges", request)).json();
  assert.equal((await fetch(baseUrl + "/api/ingest/charges", { method: "POST" })).status, 401);
  assert.equal((await postToIngest("charges", { ...request, reserveUsdMicros: -1 })).status, 422);
  const results = await Promise.all([reserve(), reserve()]);
  assert.equal(results.filter((row) => row.stopped).length, 1);
  const { chargeId } = results.find((row) => row.chargeId);
  const settle = () => postToIngest("charges/settle", { chargeId, costUsdMicros: 30 });
  assert.equal((await settle()).status, 200);
  assert.equal((await settle()).status, 409);
  assert.ok((await reserve()).chargeId);
  assert.equal((await reserve()).stopped, true);
});

test("a recorded weekday reaches review once, shares its budget with classics and reports stops", async () => {
  execFileSync("uv", ["run", "--offline", "--locked", "--no-sync", "python",
    "-m", "pipeline.tests.replay_daily", baseUrl, pipelineToken]);
  for (const [arxivId, paperVersion] of /** @type {const} */ ([
    ["2612.05292", 1], ["1412.6980", 9], ["1412.6981", 1],
  ])) {
    const deck = { ...sampleDeck, arxivId, paperVersion };
    const response = await postToIngest("decks", { deck, costUsdMicros: 0, evidence: [] });
    assert.equal(response.status, 200);
    const receipt = await response.json();
    assert.equal(receipt.state, "in_review");
    assert.equal(receipt.costUsdMicros, 16476);
    assert.equal(receipt.evidence.length, 13);
    assert.equal(receipt.shelf, arxivId.startsWith("1412") ? "classics" : undefined);
    assert.equal((await fetch(baseUrl + "/p/" + arxivId)).status, 404);
  }
  assert.deepEqual(await (await postToIngest("exists", { arxivId: "1412.6982" })).json(), { exists: false });
});
