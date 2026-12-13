import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import sampleDeck from "../../contract/samples/valid-all-slide-types.json" with { type: "json" };
import { startGoogleApp } from "./fixtures/google.js";
import { expect, expectBrowserState, withBrowserPage } from "./local-app.js";

const reviewerEmail = "reviewer@example.com";
const pipelineToken = "review-test-pipeline-token";
const ownerSecret = "selection-test-owner";
/** @type {Awaited<ReturnType<typeof startGoogleApp>>} */
let app;
before(async () => {
  app = await startGoogleApp({
    REVIEWER_EMAIL_ALLOWLIST: "  Reviewer@Example.com, second-reviewer@example.com  ",
    PIPELINE_INGEST_TOKEN: pipelineToken,
    OWNER_ACCESS_SECRET: ownerSecret,
  });
});
after(async () => { await app?.close(); });

/** @param {Response} response @param {string} name */
function responseCookie(response, name) {
  const cookie = response.headers.getSetCookie().find((value) => value.startsWith(`${name}=`));
  assert.ok(cookie, `expected a ${name} cookie`);
  return cookie.split(";")[0];
}

/** @param {string} path @param {RequestInit} [options] @param {string} [origin] */
function request(path, options, origin = app.origin) {
  return fetch(new globalThis.URL(path, origin), { redirect: "manual", ...options });
}

/** @param {object} claims @param {typeof app} [target] */
async function signIn(claims, target = app) {
  const { origin } = target;
  const cookie = responseCookie(await request("/api/me", {}, origin), "__Host-searxiv-guest");
  const start = await request("/auth/google", {
    method: "POST", headers: { cookie, origin, "sec-fetch-site": "same-origin" },
  }, origin);
  assert.equal(start.status, 303);
  const location = start.headers.get("location");
  assert.ok(location);
  const callback = target.authorize(location, { claims });
  const response = await fetch(callback, { redirect: "manual", headers: { cookie } });
  assert.equal(response.status, 303);
  return responseCookie(response, "__Host-searxiv-session");
}

/** @param {string} arxivId @param {string} title @param {{ paperVersion?: number } & Record<string, unknown>} [options] */
async function submitDeck(arxivId, title, { paperVersion = 2, ...submission } = {}) {
  const deck = { ...sampleDeck, arxivId, paperVersion,
    slides: [{ ...sampleDeck.slides[0], originalTitle: title }, ...sampleDeck.slides.slice(1)] };
  const response = await request("/api/ingest/decks", {
    method: "POST", headers: { authorization: `Bearer ${pipelineToken}`, "content-type": "application/json" },
    body: JSON.stringify({ deck, evidence: [], costUsdMicros: 0, ...submission }),
  });
  assert.equal(response.status, 201, await response.text());
}

/** @param {import("playwright").Page} page @param {string} cookie */
async function useSession(page, cookie) {
  const [name, value] = cookie.split("=");
  const url = new globalThis.URL(app.origin);
  await page.context().addCookies([{ name, value, domain: url.hostname, path: "/", secure: true, httpOnly: true, sameSite: "Lax" }]);
}

test("review pages and routes are only available to signed-in accounts with an allow-listed, verified email", async () => {
  const other = await signIn({ sub: "other", email: "other@example.com", email_verified: true });
  const unverified = await signIn({ sub: "unverified", email: reviewerEmail, email_verified: false });
  const reviewer = await signIn({ sub: "reviewer", email: reviewerEmail, email_verified: true });
  for (const cookie of ["", other, unverified]) {
    assert.doesNotMatch(await (await request("/settings", { headers: { cookie } })).text(), /Open review queue/);
    for (const path of ["/review", "/review/next", "/review/2612.00001/1", "/api/review/decks", "/api/review/decks/2612.00001/1"]) {
      const response = await request(path, { headers: { cookie } });
      assert.equal(response.status, 404, path);
      assert.match(response.headers.get("cache-control") ?? "", /no-store/);
    }
  }
  const queue = await request("/api/review/decks", { headers: { cookie: reviewer } });
  assert.equal(queue.status, 200);
  assert.match(queue.headers.get("cache-control") ?? "", /no-store/);

  await withBrowserPage(async (page) => {
    await page.goto(app.origin);
    await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
    await expect(page.locator('a[href^="/review"]')).toHaveCount(0);
    await page.goto(`${app.origin}/review`);
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
    await useSession(page, reviewer);
    await page.goto(`${app.origin}/settings`);
    await page.getByRole("link", { name: "Open review queue" }).click();
    await expect(page.getByRole("heading", { name: "Review queue" })).toBeVisible();
  });

  await signIn({ sub: "reviewer", email: reviewerEmail });
  assert.equal((await request("/api/review/decks", { headers: { cookie: reviewer } })).status, 404);
});

test("only the owner sets how many papers the pipeline selects on the next run", async () => {
  const endpoint = "/api/ingest/selection";
  const headers = { authorization: `Bearer ${pipelineToken}` };
  assert.equal((await request(endpoint)).status, 401);
  assert.deepEqual(await (await request(endpoint, { headers })).json(), { limit: 10 });
  const url = `${app.origin}/owner/selection`;
  await withBrowserPage(async (page) => {
    assert.equal((await page.goto(url))?.status(), 401);
    await page.getByLabel("Owner access secret").fill(ownerSecret);
    await page.getByRole("button", { name: "Unlock" }).click();
    const limit = page.getByLabel("Papers per day");
    await expect(limit).toHaveValue("10");
    await limit.fill("3");
    await page.getByRole("button", { name: "Save limit" }).click();
    await expect(page.getByRole("status")).toContainText("3 papers");
    await expect(limit).toHaveValue("3");
    const save = `${url}/limit`;
    const post = { headers: { origin: app.origin, "sec-fetch-site": "same-origin" } };
    for (const value of ["", "-1", "1.5", "101"]) {
      assert.equal((await page.request.post(save, { ...post, form: { limit: value } })).status(), 422);
    }
    assert.equal((await page.request.post(save, {
      headers: { origin: "https://example.org", "sec-fetch-site": "cross-site" }, form: { limit: "5" },
    })).status(), 403);
    assert.equal((await fetch(save, { ...post, method: "POST", body: new globalThis.URLSearchParams({ limit: "9" }) })).status, 401);
    const next = await request(endpoint, { headers });
    assert.match(next.headers.get("cache-control") ?? "", /no-store/);
    assert.deepEqual(await next.json(), { limit: 3 });
  }, { viewport: { width: 390, height: 844 } });
});

test("each day's scores and decisions are private to owners and verified reviewers", async () => {
  const day = "2026-12-04";
  const records = [
    { arxivId: "2612.06141", paperVersion: 2, title: "Testing <transformers>", score: 4,
      reasons: ["Mentions a benchmark.", "Rank 1 of 2."], selected: true },
    { arxivId: "2612.04936", paperVersion: 1, title: "[redacted]", score: 0,
      reasons: ["Outside the first place."], selected: false },
  ];
  /** @param {object} data */
  const submit = (data) => request("/api/ingest/selection", {
    method: "POST", headers: { authorization: `Bearer ${pipelineToken}`, "content-type": "application/json" },
    body: JSON.stringify(data),
  });
  assert.equal((await request("/api/ingest/selection", { method: "POST", body: JSON.stringify({ day, records }) })).status, 401);
  assert.equal((await submit({ day: "2026-12-03", records: [] })).status, 200);
  for (let run = 0; run < 2; run++) assert.deepEqual(await (await submit({ day, records })).json(), { day });
  assert.equal((await submit({ day: "2026-02-31", records })).status, 422);
  for (const bad of [{ selected: 1 }, { reasons: [1] }, { arxivId: "?" }, { score: 2.4 }]) {
    assert.equal((await submit({ day, records: [{ ...records[0], ...bad }] })).status, 422);
  }
  assert.equal((await request("/review/selection")).status, 404);
  const cookie = await signIn({ sub: "selection-reviewer", email: reviewerEmail, email_verified: true });
  const response = await request("/review/selection", { headers: { cookie } });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("cache-control") ?? "", /no-store/);
  assert.equal((await request("/owner/selection/limit", {
    method: "POST", headers: { cookie, origin: app.origin, "sec-fetch-site": "same-origin" },
    body: new globalThis.URLSearchParams({ limit: "6" }),
  })).status, 401);
  await withBrowserPage(async (page) => {
    await useSession(page, cookie);
    await page.goto(`${app.origin}/review`);
    await page.getByRole("link", { name: "Paper selection" }).click();
    await expect(page.getByLabel("Papers per day")).toHaveCount(0);
    const rows = page.getByRole("table", { name: /2026-12-04/ }).locator("tbody tr");
    await expect(rows).toHaveCount(2);
    await expect(page.getByRole("columnheader", { name: "Score" })).toHaveCSS("white-space", "nowrap");
    await expect(rows.first().getByRole("cell", { name: "Selected" })).toHaveCSS("white-space", "nowrap");
    await expect(rows.first()).toContainText("Testing <transformers>");
    await expect(rows.first().getByRole("cell", { name: "4", exact: true })).toBeVisible();
    await expect(rows.first()).toContainText("Selected");
    await expect(rows.first()).toContainText("Mentions a benchmark.");
    await expect(rows.first()).toContainText("Rank 1 of 2.");
    await expect(rows.last()).toContainText("2612.04936v1");
    await expect(rows.last()).toContainText("Skipped");
    await expect(rows.last()).toContainText("Outside the first place.");
    await page.getByLabel("Listing date").selectOption("2026-12-03");
    await page.getByRole("button", { name: "View day" }).click();
    await expect(page.getByText("No papers were listed on 2026-12-03.")).toBeVisible();
    await page.goto(`${app.origin}/owner/selection`);
    await page.getByLabel("Owner access secret").fill(ownerSecret);
    await page.getByRole("button", { name: "Unlock" }).click();
    await expect(rows).toHaveCount(2);
    await expect(page.getByLabel("Papers per day")).toBeVisible();
  }, { viewport: { width: 390, height: 844 }, colorScheme: "dark" });
});

test("approval opens the next waiting deck in queue order and finishes on the empty queue", async () => {
  await submitDeck("2612.05802", "First deck submitted");
  await submitDeck("2612.05801", "Second deck submitted");
  const cookie = await signIn({ sub: "queue-reviewer", email: reviewerEmail, email_verified: true });
  const response = await request("/api/review/decks", { headers: { cookie } });
  assert.equal(response.status, 200);
  const { decks } = await response.json();
  assert.deepEqual(decks.map((/** @type {{ title: string }} */ deck) => deck.title),
    ["First deck submitted", "Second deck submitted"]);

  await withBrowserPage(async (page) => {
    await useSession(page, cookie);
    await page.goto(`${app.origin}/review`);
    await expect(page.getByRole("heading", { name: "Review queue" })).toBeVisible();
    const entries = page.getByRole("table", { name: "Decks awaiting approval" }).getByRole("rowheader").getByRole("link");
    await expect(entries).toHaveCount(2);
    await expect(entries.first()).toHaveAccessibleName("First deck submitted");
    await expect(entries.last()).toHaveAccessibleName("Second deck submitted");
    await expect(entries.first()).toHaveAttribute("href", "/review/2612.05802/2");
    await page.getByRole("link", { name: "Review the next deck" }).click();
    const approve = page.getByRole("button", { name: "Approve and publish" });
    await expect(approve).toBeInViewport({ ratio: 1 });
    await page.getByRole("link", { name: "Slide 3", exact: true }).click();
    await page.locator("#review-source").scrollIntoViewIfNeeded();
    await expect(approve).toBeInViewport({ ratio: 1 });
    await approve.click();
    await expect(page).toHaveURL(`${app.origin}/review/2612.05801/2`);
    await expect(page.getByRole("heading", { level: 1, name: "Second deck submitted" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Slide 1", exact: true })).toHaveAttribute("aria-current", "step");
    assert.equal((await request("/p/2612.05801")).status, 404);
    await approve.click();
    await expect(page).toHaveURL(`${app.origin}/review`);
    await expect(page.getByText("No decks awaiting approval.")).toBeVisible();
    await expect(approve).toHaveCount(0);
  }, { viewport: { width: 390, height: 844 } });
});

test("sending back and rejecting advance from the current slide without publishing", async () => {
  const first = "2612.05806";
  const second = "2612.05807";
  await submitDeck(first, "Needs a revision");
  await submitDeck(second, "Second opinion");
  const cookie = await signIn({ sub: "return-reviewer", email: reviewerEmail, email_verified: true });
  await withBrowserPage(async (page) => {
    await useSession(page, cookie);
    const firstUrl = `${app.origin}/review/${first}/2?slide=8`;
    const secondUrl = `${app.origin}/review/${second}/2`;
    await page.goto(firstUrl);
    await page.getByText("Send back for regeneration", { exact: true }).click();
    await page.getByLabel("Regeneration note").fill("Show the baseline.");
    await page.getByRole("button", { name: "Send back" }).click();
    await expect(page).toHaveURL(secondUrl);
    await expect(page.locator('[data-review-slide="1"]')).toHaveAttribute("aria-current", "step");

    await page.goto(firstUrl);
    const resume = page.getByRole("link", { name: "Review the next deck" });
    await expect(resume).toBeInViewport({ ratio: 1 });
    await resume.click();
    await expect(page).toHaveURL(secondUrl);
    await page.getByText("Reject deck", { exact: true }).click();
    await page.getByLabel("Rejection reason").fill("Unsupported conclusion.");
    await page.getByRole("button", { name: "Reject", exact: true }).click();
    await expect(page).toHaveURL(`${app.origin}/review`);
    await expect(page.getByText("No decks awaiting approval.")).toBeVisible();
  }, { viewport: { width: 390, height: 844 } });
  for (const id of [first, second]) assert.equal((await request(`/p/${id}`)).status, 404);
});

test("the deck preview sits beside its paper and puts suspicious numbers before supported passages", async () => {
  const arxivId = "2612.05803";
  const title = "Review the cache benchmark";
  const abstract = "We replayed a workload with repeated requests to evaluate cache latency.";
  const passage = "Median latency was 40 ms before selective caching and 30 ms afterward.";
  await submitDeck(arxivId, title, {
    paperMetadata: { abstract, primaryTopic: "Efficient inference" },
    evidence: [
      { path: "/slides/0/heroStat/value", value: "25%", status: "supported", passage },
      { path: "/slides/5/rows/1/delta", value: "−25%", status: "suspicious", passage: null },
      { path: "/slides/5/rows/0/values/0", passage: "The baseline median latency was 40 ms." },
    ],
  });
  const cookie = await signIn({ sub: "evidence-reviewer", email: reviewerEmail, email_verified: true });
  const response = await request(`/api/review/decks/${arxivId}/2`, { headers: { cookie } });
  assert.equal(response.status, 200);
  const detail = await response.json();
  assert.equal(detail.paper.abstract, abstract);
  assert.equal(detail.evidence[0].status, "suspicious");
  assert.equal(detail.evidence[1].passage, passage);

  await withBrowserPage(async (page) => {
    await useSession(page, cookie);
    await page.goto(`${app.origin}/review`);
    await page.getByRole("link", { name: title }).click();
    await expect(page).toHaveURL(`${app.origin}/review/${arxivId}/2`);
    const preview = page.getByRole("region", { name: "Deck preview" });
    const source = page.getByRole("region", { name: "Paper source" });
    const cover = preview.getByRole("group", { name: "1 of 8", exact: true });
    await expect(cover.getByRole("heading", { name: title, exact: true })).toBeVisible();
    await expect(source.getByText(abstract)).toBeVisible();
    await expect(source.getByRole("link", { name: "Read on arXiv" })).toHaveAttribute("href", `https://arxiv.org/abs/${arxivId}v2`);
    await expectBrowserState(async () => {
      const deckPosition = await preview.boundingBox();
      const paperPosition = await source.boundingBox();
      assert.ok(deckPosition && paperPosition && deckPosition.x + deckPosition.width <= paperPosition.x);
    });

    const evidence = page.getByRole("list", { name: "Number evidence" }).getByRole("listitem");
    await expect(evidence).toHaveCount(3);
    await expect(evidence.nth(0)).toContainText("−25%");
    await expect(evidence.nth(0)).toContainText("Suspicious");
    await evidence.nth(0).getByRole("link", { name: "−25%", exact: true }).click();
    await expect(source.getByText("No matching passage found.")).toBeVisible();
    await evidence.nth(1).getByRole("link", { name: "25%", exact: true }).click();
    await expect(source.getByText(passage)).toBeVisible();
    await evidence.nth(2).getByRole("link", { name: "40", exact: true }).click();
    await expect(source.getByText("The baseline median latency was 40 ms.")).toBeVisible();
    await evidence.first().getByRole("link", { name: "Slide 6" }).click();
    await expect(preview.getByRole("heading", { name: "Latency on repeated requests" })).toBeVisible();
    await expect(preview.getByRole("button", { name: "Like", exact: true })).toHaveCount(0);
    await page.setViewportSize({ width: 390, height: 844 });
    await expectBrowserState(async () => {
      const deckPosition = await preview.boundingBox();
      const paperPosition = await source.boundingBox();
      assert.ok(deckPosition && paperPosition && deckPosition.y + deckPosition.height <= paperPosition.y);
      assert.ok(paperPosition.x >= 0 && paperPosition.x + paperPosition.width <= 390);
    });
  });
});

test("only an explicit reviewer approval publishes the deck and records who approved it and when", async () => {
  const arxivId = "2612.05804";
  const title = "A deck ready for readers";
  const passage = "This passage belongs in the review record only.";
  const detailPath = `/review/${arxivId}/2`;
  const apiPath = `/api/review/decks/${arxivId}/2`;
  await submitDeck(arxivId, title, { evidence: [{ path: "/slides/0/heroStat/value", passage }] });
  assert.equal((await request(`/p/${arxivId}`)).status, 404);
  const feedBefore = await request("/api/feed?sort=newest");
  assert.ok(!(await feedBefore.text()).includes(title));

  const reviewer = await signIn({ sub: "approving-reviewer", email: reviewerEmail, email_verified: true });
  const other = await signIn({ sub: "non-approving-reader", email: "other@example.com", email_verified: true });
  const profile = await (await request("/api/me", { headers: { cookie: reviewer } })).json();
  const sameOrigin = { origin: app.origin, "sec-fetch-site": "same-origin" };
  const unauthorized = await request(`${apiPath}/approve`, { method: "POST", headers: { ...sameOrigin, cookie: other } });
  assert.equal(unauthorized.status, 404);
  const crossOrigin = await request(`${apiPath}/approve`, {
    method: "POST", headers: { origin: "https://example.com", "sec-fetch-site": "cross-site", cookie: reviewer },
  });
  assert.equal(crossOrigin.status, 403);
  assert.equal((await request(`${detailPath}/approve`, { headers: { cookie: reviewer } })).status, 404);
  assert.equal((await request(`/p/${arxivId}`)).status, 404);

  const before = Date.now();
  await withBrowserPage(async (page) => {
    await useSession(page, reviewer);
    await page.goto(`${app.origin}${detailPath}`);
    await page.getByRole("button", { name: "Approve and publish" }).click();
    await expect(page).not.toHaveURL(`${app.origin}${detailPath}`);
    await page.goto(`${app.origin}/review`);
    await expect(page.getByRole("heading", { name: "Review queue" })).toBeVisible();
    await expect(page.getByRole("link", { name: title })).toHaveCount(0);
    await page.goto(`${app.origin}/?sort=newest`);
    await expect(page.getByRole("link", { name: title })).toBeVisible();
  });
  const after = Date.now();

  const { state, approval } = await (await request(apiPath, { headers: { cookie: reviewer } })).json();
  assert.equal(state, "published");
  assert.equal(approval.reviewerId, profile.id);
  assert.ok(Date.parse(approval.approvedAt) >= before && Date.parse(approval.approvedAt) <= after);
  const retry = await request(`${apiPath}/approve`, { method: "POST", headers: { ...sameOrigin, cookie: reviewer } });
  assert.equal(retry.status, 409);
  assert.deepEqual((await (await request(apiPath, { headers: { cookie: reviewer } })).json()).approval, approval);

  const feedAfter = await (await request("/api/feed?sort=newest")).text();
  assert.ok(feedAfter.includes(title));
  assert.ok(!feedAfter.includes(passage));
  const paper = await request(`/p/${arxivId}`);
  assert.equal(paper.status, 200);
  assert.ok(!(await paper.text()).includes(passage));
});

test("concurrent reviewers approve a paper version once while its next version stays in the queue", async () => {
  const arxivId = "cs/0601001";
  const id = "cs%2F0601001";
  await submitDeck(arxivId, "First review of a legacy paper", { paperVersion: 1 });
  await submitDeck(arxivId, "New draft of a legacy paper");
  const reviewers = await Promise.all([
    signIn({ sub: "version-reviewer-one", email: reviewerEmail, email_verified: true }),
    signIn({ sub: "version-reviewer-two", email: "second-reviewer@example.com", email_verified: true }),
  ]);
  const apiPath = `/api/review/decks/${id}/1`;
  const attempts = await Promise.all(reviewers.map((cookie) => request(`${apiPath}/approve`, {
    method: "POST", headers: { cookie, origin: app.origin, "sec-fetch-site": "same-origin" },
  })));
  assert.deepEqual(attempts.map((response) => response.status).sort(), [200, 409]);
  const winner = attempts.findIndex((response) => response.status === 200);
  const headers = { cookie: reviewers[winner] };
  const profile = await (await request("/api/me", { headers })).json();
  const { approval } = await attempts[winner].json();
  assert.equal(approval.reviewerId, profile.id);
  const published = await (await request(apiPath, { headers })).json();
  assert.deepEqual(published.approval, approval);
  assert.equal(published.paper.sourceUrl, "https://arxiv.org/abs/cs/0601001v1");
  const pending = await (await request(`/api/review/decks/${id}/2`, { headers })).json();
  assert.equal(pending.state, "in_review");
  assert.equal(pending.approval, null);
  const paper = await (await request(`/p/${id}`)).text();
  assert.ok(paper.includes("First review of a legacy paper"));
  assert.ok(!paper.includes("New draft of a legacy paper"));
});

test("the review queue remains closed when the allow-list is unset", async () => {
  const closedApp = await startGoogleApp();
  try {
    const cookie = await signIn({ sub: "no-allowlist", email: reviewerEmail, email_verified: true }, closedApp);
    const headers = { cookie };
    const profile = await (await request("/api/me", { headers }, closedApp.origin)).json();
    assert.equal(profile.account, true);
    assert.equal((await request("/review", { headers }, closedApp.origin)).status, 404);
    assert.equal((await request("/api/review/decks", { headers }, closedApp.origin)).status, 404);
  } finally {
    await closedApp.close();
  }
});
