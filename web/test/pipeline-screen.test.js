import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import sampleDeck from "../../contract/samples/valid-all-slide-types.json" with { type: "json" };
import { baseUrl, expect, useLocalApp, withBrowserPage } from "./local-app.js";

const secret = randomBytes(32).toString("hex");
const token = randomBytes(32).toString("hex");
useLocalApp({ vars: { OWNER_ACCESS_SECRET: secret, PIPELINE_INGEST_TOKEN: token } });

/** @param {string} path @param {unknown} data */
async function submit(path, data) {
  const response = await fetch(`${baseUrl}/api/ingest/${path}`, {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  assert.ok(response.ok, `${path} returned ${response.status}`);
  return response.json();
}

test("only the owner sees costs, failed runs and weekdays without a successful run", async () => {
  const url = `${baseUrl}/owner/pipeline`;
  const today = new Date().toISOString().slice(0, 10);
  await submit("runs", {
    runId: `weekday:${today}:test`, outcome: "failed", message: "Failed to read <script>arXiv</script>.",
  });
  const request = { arxivId: "2612.01001", paperVersion: 2, reserveUsdMicros: 200_000, dailyLimitUsdMicros: 1_000_000 };
  await submit("selection", { day: today, records: [{
    arxivId: request.arxivId, paperVersion: 2, title: "A selected paper", score: 4,
    selected: true, reasons: ["Mentions a benchmark."],
  }] });
  const { chargeId } = await submit("charges", request);
  await submit("charges/settle", { chargeId, costUsdMicros: 83_001 });
  const deck = { ...sampleDeck, arxivId: request.arxivId };
  await submit("decks", { deck, chargeId, evidence: [], costUsdMicros: 83_001 });
  await submit("decks", { deck: { ...deck, arxivId: "2612.01002" }, evidence: [], costUsdMicros: 83_001 });
  await submit("charges", { ...request, arxivId: "2612.01003" });
  const subscription = await submit("charges", {
    arxivId: "2612.01004", paperVersion: 1, billing: "subscription", model: "gpt-6.3-astra", effort: "medium",
  });
  await submit("charges/settle", { chargeId: subscription.chargeId, costUsdMicros: 0, inputTokens: 500, outputTokens: 125 });
  const locked = await fetch(url);
  assert.equal(locked.status, 401);
  assert.doesNotMatch(await locked.text(), /Failed to read|2612.01001/);

  await withBrowserPage(async (page) => {
    await page.goto(url);
    await page.getByLabel("Owner access secret").fill(secret);
    await page.getByRole("button", { name: "Unlock" }).click();
    await expect(page.getByRole("heading", { name: "Pipeline", exact: true })).toBeVisible();
    await expect(page).toHaveURL(url);
    const response = await page.reload();
    assert.equal(response?.headers()["cache-control"], "private, no-store");
    await expect(page.getByText("Failed to read <script>arXiv</script>.")).toBeVisible();
    await expect(page.getByText("Mentions a benchmark.")).toBeVisible();
    const runs = page.getByRole("table", { name: "Recent runs" });
    await expect(runs.getByText("No successful run").first()).toBeVisible();
    const costs = page.getByRole("table", { name: "Deck costs" });
    await expect(costs.getByRole("cell", { name: "$0.083001" })).toHaveCount(2);
    const unmetered = costs.getByRole("row", { name: /2612.01004v1/ });
    await expect(unmetered).toContainText("Subscription");
    await expect(unmetered).toContainText("gpt-6.3-astra · medium");
    await expect(unmetered).toContainText("625 tokens");
    await expect(costs.getByRole("row", { name: /2612.01003v2/ })).toContainText("Reserved");
    await expect(page.getByRole("progressbar", { name: "Daily spending limit" })).toHaveAttribute("value", "366002");
    await expect(page.getByText(/Monthly total/)).toContainText("$0.366002");
    for (const [width, height] of [[390, 844], [1440, 900]]) {
      await page.setViewportSize({ width, height });
      for (const colorScheme of /** @type {const} */ (["light", "dark"])) {
        await page.emulateMedia({ colorScheme });
        const ink = colorScheme === "light" ? "rgb(20, 22, 26)" : "rgb(242, 243, 245)";
        await expect(runs.getByRole("columnheader", { name: "Day", exact: true })).toHaveCSS("border-bottom-color", ink);
        await expect(costs.getByRole("cell", { name: "$0.083001" }).first()).toHaveCSS("font-family", /^"JetBrains Mono",/);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      }
    }
    await submit("runs", { runId: `weekday:${today}:retry`, outcome: "succeeded" });
    await page.reload();
    await expect(runs.getByText(/Finished/)).toBeVisible();
    await page.getByLabel("View a day").fill("2020-01-01");
    await page.getByRole("button", { name: "Show" }).click();
    await expect(page.getByText(/Monthly total for 2020-01/)).toContainText("$0.00");
    await expect(costs.getByText("No charges on this day.")).toBeVisible();
    await page.getByRole("link", { name: "Usage figures" }).click();
    await expect(page.getByRole("heading", { name: "Usage figures" })).toBeVisible();
    await page.getByRole("link", { name: "Pipeline" }).click();
    await expect(page).toHaveURL(url);
  });
});
