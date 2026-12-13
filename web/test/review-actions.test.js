import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { after, before, test } from "node:test";
import { promisify } from "node:util";
import sampleDeck from "../../contract/samples/valid-all-slide-types.json" with { type: "json" };
import { startGoogleApp } from "./fixtures/google.js";
import { expect, visitorUserAgent, withBrowserPage } from "./local-app.js";

const email = "reviewer@example.com";
const pipelineToken = "review-actions-pipeline-token";
const pipelineHeaders = { authorization: `Bearer ${pipelineToken}`, "content-type": "application/json" };
/** @type {Awaited<ReturnType<typeof startGoogleApp>>} */
let app;
/** @type {string} */
let session;

/** @param {Response} response @param {string} name */
function cookie(response, name) {
  const value = response.headers.getSetCookie().find((entry) => entry.startsWith(`${name}=`));
  assert.ok(value);
  return value.split(";")[0];
}

/** @param {string} path @param {RequestInit} [options] */
function request(path, options) {
  return fetch(new globalThis.URL(path, app.origin), { redirect: "manual", ...options });
}

/** @param {string} path @param {Record<string, unknown>} body */
function action(path, body) {
  return request(path, {
    method: "POST",
    headers: { cookie: session, "sec-fetch-site": "same-origin", "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

/** @param {string} path @param {object} data */
function post(path, data) {
  return request(`/api/ingest/${path}`, { method: "POST", headers: pipelineHeaders, body: JSON.stringify(data) });
}

/** @param {string} id @param {number} [paperVersion] @param {string} [title] */
async function submitDeck(id, paperVersion = 1, title = sampleDeck.slides[0].originalTitle ?? "") {
  const slides = [{ ...sampleDeck.slides[0], originalTitle: title }, ...sampleDeck.slides.slice(1)];
  const response = await post("decks", { deck: { ...sampleDeck, arxivId: id, paperVersion, slides }, evidence: [], costUsdMicros: 0 });
  assert.equal(response.status, 201, await response.text());
}

/** @param {import("playwright").Page} page */
async function signBrowserIn(page) {
  const [name, value] = session.split("=");
  await page.context().addCookies([{
    name, value, domain: new globalThis.URL(app.origin).hostname, path: "/", secure: true, httpOnly: true, sameSite: "Lax",
  }]);
}

before(async () => {
  app = await startGoogleApp({ REVIEWER_EMAIL_ALLOWLIST: email, PIPELINE_INGEST_TOKEN: pipelineToken });
  const guest = cookie(await request("/api/me"), "__Host-searxiv-guest");
  const start = await request("/auth/google", {
    method: "POST", headers: { cookie: guest, origin: app.origin, "sec-fetch-site": "same-origin" },
  });
  const location = start.headers.get("location");
  assert.ok(location);
  const callback = app.authorize(location, { claims: { sub: "reviewer", email, email_verified: true } });
  const response = await request(callback.href, { headers: { cookie: guest } });
  session = cookie(response, "__Host-searxiv-session");
});
after(async () => { await app?.close(); });

test("a reviewer can edit a slide and the deck contract rejects invalid text", async () => {
  const id = "2612.03901";
  const api = `/api/review/decks/${id}/1`;
  await submitDeck(id);
  const rejected = await action(`${api}/slides/2`, { fields: { "/heading": "   " } });
  assert.equal(rejected.status, 422);
  const { errors } = await rejected.json();
  assert.ok(errors.some((/** @type {{path: string}} */ error) => error.path === "/slides/1/heading"));
  const locked = await action(`${api}/slides/2`, { fields: { "/type": "figure" } });
  assert.equal(locked.status, 422);
  assert.equal((await request(`/p/${id}`)).status, 404);

  await withBrowserPage(async (page) => {
    await signBrowserIn(page);
    await page.goto(`${app.origin}/review/${id}/1`);
    await page.getByText("Edit a slide", { exact: true }).click();
    await page.getByRole("link", { name: "Edit slide 2", exact: true }).click();
    await expect(page.getByLabel("Heading", { exact: true })).toHaveValue("What gets kept?");
    await page.getByLabel("Heading", { exact: true }).fill("Which results does the cache keep?");
    await page.getByLabel("After / Text", { exact: true }).fill("Keep results that are likely to be requested again.");
    await page.getByRole("button", { name: "Save slide" }).click();
    const preview = page.getByRole("region", { name: "Deck preview" });
    await expect(preview.getByRole("heading", { name: "Which results does the cache keep?" })).toBeVisible();
    await expect(preview.getByText("Keep results that are likely to be requested again.")).toBeVisible();
  });

  const { state, deck } = await (await request(api, { headers: { cookie: session } })).json();
  assert.equal(state, "in_review");
  assert.equal(deck.slides[1].heading, "Which results does the cache keep?");
  assert.deepEqual(deck.slides[2], sampleDeck.slides[2]);
});

test("a reviewer sends a deck back with a note and it leaves the queue", async () => {
  const id = "2612.03902";
  const api = `/api/review/decks/${id}/1`;
  const headers = { cookie: session };
  const note = "Use the held-out data when explaining the benchmark.";
  await submitDeck(id);
  const blocked = await request(`${api}/regenerate`, { method: "POST", headers: { "sec-fetch-site": "same-origin" } });
  assert.equal(blocked.status, 404);
  const foreign = await request(`${api}/regenerate`, {
    method: "POST", headers: { ...headers, origin: "https://example.com", "sec-fetch-site": "cross-site" },
  });
  assert.equal(foreign.status, 403);
  assert.equal((await action(`${api}/regenerate`, { note: "  " })).status, 422);

  await withBrowserPage(async (page) => {
    await signBrowserIn(page);
    await page.goto(`${app.origin}/review/${id}/1`);
    await page.getByText("Send back for regeneration", { exact: true }).click();
    await page.getByRole("textbox", { name: "Regeneration note" }).fill(note);
    await page.getByRole("button", { name: "Send back" }).click();
    await expect(page).not.toHaveURL(`${app.origin}/review/${id}/1`);
    await page.goto(`${app.origin}/review/${id}/1`);
    await expect(page.getByRole("status").getByText("Deck sent back for regeneration.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Approve and publish" })).toHaveCount(0);
  }, { viewport: { width: 390, height: 844 } });

  assert.equal((await (await request(api, { headers })).json()).state, "needs_regeneration");
  assert.ok(!(await (await request("/api/review/decks", { headers })).text()).includes(id));
  assert.equal((await action(`${api}/approve`, {})).status, 409);
  assert.equal((await request(`/p/${id}`)).status, 404);
});

test("regeneration replaces only the requested draft and preserves reviewer-only attempts", async () => {
  const arxivId = "2612.04500";
  const paperVersion = 1;
  const api = `/api/review/decks/${arxivId}/1`;
  const pending = "/api/ingest/regenerations";
  const note = "Use the baseline from Table 3.";
  await submitDeck(arxivId, 1, "Earlier draft");
  assert.equal((await action(`${api}/regenerate`, { note })).status, 200);
  assert.equal((await request(pending)).status, 401);
  const list = async () => {
    const response = await request(pending, { headers: pipelineHeaders });
    assert.match(response.headers.get("cache-control") ?? "", /no-store/);
    const { requests } = await response.json();
    return requests.find((/** @type {{arxivId: string}} */ row) => row.arxivId === arxivId);
  };
  const { requestId } = await list();
  assert.deepEqual(await list(), { arxivId, paperVersion, note, requestId });
  assert.ok(Number.isSafeInteger(requestId));

  const costUsdMicros = 50;
  const charge = async (/** @type {number} */ requestId) => {
    const { chargeId } = await (await post("charges", {
      arxivId, paperVersion, requestId, reserveUsdMicros: 100, dailyLimitUsdMicros: 200,
    })).json();
    assert.equal((await post("charges/settle", { chargeId, costUsdMicros })).status, 200);
    return chargeId;
  };
  const deck = { ...sampleDeck, arxivId, paperVersion };
  const evidence = [{ path: "/summary", passage: "Updated evidence." }];
  const draft = { deck, evidence, costUsdMicros, requestId };
  assert.equal((await post("decks", draft)).status, 422);
  const chargeId = await charge(requestId);
  const first = { ...draft, chargeId };
  assert.equal((await post("decks", { ...first, requestId: requestId + 1 })).status, 409);
  assert.equal((await post("decks", first)).status, 201);
  assert.equal(await list(), undefined);
  const reviewer = { headers: { cookie: session } };
  const detail = await (await request(api, reviewer)).json();
  assert.equal(detail.state, "in_review");
  assert.deepEqual(detail.evidence, evidence);
  assert.equal(detail.history[0].attemptId, requestId);
  assert.ok((await (await request("/api/review/decks", reviewer)).text()).includes(arxivId));
  assert.equal((await request(`/p/${arxivId}`)).status, 404);
  assert.equal((await request(`/review/attempts/${requestId}`)).status, 404);
  await withBrowserPage(async (page) => {
    await signBrowserIn(page);
    await page.goto(`${app.origin}/review/${arxivId}/1/slides/2/edit`);
    await page.getByLabel("Heading", { exact: true }).fill("Old revision edit");
    assert.equal((await action(`${api}/regenerate`, { note })).status, 200);
    const second = { ...first, requestId: (await list()).requestId };
    assert.equal((await post("decks", second)).status, 409);
    second.chargeId = await charge(second.requestId);
    assert.equal((await post("decks", { ...second, requestId })).status, 409);
    await promisify(execFile)("uv", ["run", "--offline", "--locked", "--no-sync", "python",
      "-m", "pipeline.tests.replay_daily", app.origin, pipelineToken, note]);
    assert.equal(await list(), undefined);
    const revised = await (await request(api, reviewer)).json();
    assert.equal(revised.state, "in_review");
    assert.equal(revised.evidence.length, 13);
    const illustration = revised.deck.slides[0].figure;
    assert.equal(illustration.source.type, "illustration");
    assert.match(illustration.image, /^\/figures\/[a-f0-9]{64}\.png$/);
    assert.equal((await request(illustration.image, reviewer)).status, 200);
    const restricted = await (await request("/api/review/decks/2612.06141/1", reviewer)).json();
    assert.equal(restricted.deck.slides[0].figure.source.type, "illustration");
    assert.ok(!restricted.deck.slides.some((/** @type {{type: string}} */ slide) => slide.type === "figure"));
    assert.equal(revised.history[1].attemptId, second.requestId);
    assert.equal(revised.regenerationId, second.requestId);
    assert.equal((await action(`${api}/approve`, {})).status, 409);
    assert.equal((await action(`${api}/approve?attempt=${requestId}`, {})).status, 409);
    assert.equal((await action(`${api}/regenerate`, { note })).status, 409);
    await submitDeck(arxivId, 2);
    assert.equal((await action(`/api/review/decks/${arxivId}/2/regenerate`, { note })).status, 409);
    await page.getByRole("button", { name: "Save slide" }).click();
    await expect(page.getByRole("alert")).toContainText("The deck changed.");
    await page.goto(`${app.origin}/review/${arxivId}/1`);
    await expect(page.getByText("Regeneration limit reached.")).toBeVisible();
    await expect(page.getByText("Send back for regeneration")).toHaveCount(0);
    const links = page.getByRole("link", { name: "View earlier draft" });
    await expect(links).toHaveCount(2);
    await links.first().click();
    await expect(page.getByText("Earlier draft", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Approve and publish" })).toHaveCount(0);
    await page.goBack();
    await links.last().click();
    await expect(page.getByText("Updated evidence.")).toBeVisible();
    await page.getByRole("link", { name: "Back to current deck" }).click();
    await page.getByRole("button", { name: "Approve and publish" }).click();
    await expect(page).not.toHaveURL(`${app.origin}/review/${arxivId}/1`);
    assert.equal((await (await request(api, reviewer)).json()).state, "published");
  });
});

test("two unsuccessful generations return the unchanged draft to review and prevent further charges", async () => {
  const arxivId = "2612.04501";
  const api = `/api/review/decks/${arxivId}/1`;
  await submitDeck(arxivId, 1, "Original draft");
  assert.equal((await action(`${api}/regenerate`, { note: "Check the comparison." })).status, 200);
  const reviewer = { headers: { cookie: session } };
  const { regenerationId } = await (await request(api, reviewer)).json();
  const reserve = () => post("charges", {
    arxivId, paperVersion: 1, requestId: regenerationId, reserveUsdMicros: 100, dailyLimitUsdMicros: 500000,
  });
  assert.equal((await reserve()).status, 201);
  assert.equal((await reserve()).status, 201);
  assert.deepEqual(await (await reserve()).json(), { exhausted: true });
  const detail = await (await request(api, reviewer)).json();
  assert.equal(detail.state, "in_review");
  assert.equal(detail.paper.title, "Original draft");
  assert.equal(detail.history[0].attemptId, undefined);
  assert.match(await (await request(`/review/${arxivId}/1`, reviewer)).text(), /Regeneration failed/);
  assert.equal((await action(`${api}/approve`, {})).status, 409);
  assert.equal((await action(`${api}/approve?attempt=${regenerationId}`, {})).status, 200);
});

test("a reviewer must give a reason to reject a deck and cannot approve it afterward", async () => {
  const id = "2612.03903";
  const api = `/api/review/decks/${id}/1`;
  await submitDeck(id);
  assert.equal((await action(`${api}/reject`, {})).status, 422);

  await withBrowserPage(async (page) => {
    await signBrowserIn(page);
    await page.goto(`${app.origin}/review/${id}/1`);
    await page.getByText("Reject deck", { exact: true }).click();
    await page.getByRole("textbox", { name: "Rejection reason" }).fill("The paper does not support the central claim.");
    await page.getByRole("button", { name: "Reject", exact: true }).click();
    await expect(page).not.toHaveURL(`${app.origin}/review/${id}/1`);
    await page.goto(`${app.origin}/review/${id}/1`);
    await expect(page.getByRole("status").getByText("Deck rejected.")).toBeVisible();
  });

  const headers = { cookie: session };
  assert.ok(!(await (await request("/api/review/decks", { headers })).text()).includes(id));
  assert.equal((await action(`${api}/approve`, {})).status, 409);
  assert.equal((await action(`${api}/reject`, { note: "A different reason" })).status, 409);
  assert.equal((await request(`/p/${id}`)).status, 404);
  assert.equal((await request(`/api/og/${id}/1`)).status, 404);
});

test("pulling a published deck immediately removes it from reader responses and cached previews", async () => {
  const id = "2612.03904";
  const title = "Results from the extended benchmark";
  const paper = `/p/${id}`;
  const api = `/api/review/decks/${id}/2`;
  await submitDeck(id, 1, "Results from the initial benchmark");
  assert.equal((await action(`/api/review/decks/${id}/1/approve`, {})).status, 200);
  await submitDeck(id, 2, title);
  assert.equal((await action(`${api}/approve`, {})).status, 200);

  const feed = "/api/feed?sort=newest";
  const readerLists = [feed, `/api/search?q=${id}`, "/api/explore", "/?sort=newest", "/explore"];
  for (const path of readerLists) assert.ok((await (await request(path)).text()).includes(id), path);
  assert.equal((await request(`/explore?q=${id}`)).headers.get("location"), paper);
  const paperHtml = await (await request(paper)).text();
  const preview = /<meta property="og:image" content="([^"]+)">/.exec(paperHtml)?.[1];
  assert.ok(preview);
  const first = await request(preview);
  assert.equal(first.status, 200);
  await first.arrayBuffer();
  const cached = await request(preview);
  assert.equal(cached.headers.get("cache-status"), "searxiv; hit");
  await cached.arrayBuffer();

  const guest = cookie(await request("/api/me"), "__Host-searxiv-guest");
  const timeRead = () => request(`/api/telemetry/reading/${id}`, {
    method: "POST",
    headers: { cookie: guest, origin: app.origin, "sec-fetch-site": "same-origin",
      "user-agent": visitorUserAgent, "content-type": "application/json" },
    body: JSON.stringify({ paperVersion: 1, slide: 8 }),
  });
  assert.equal((await timeRead()).status, 204);
  assert.ok((await (await request("/api/library/recently-read", { headers: { cookie: guest } })).text()).includes(id));

  await withBrowserPage(async (page) => {
    await signBrowserIn(page);
    await page.goto(app.origin + paper);
    await expect(page.getByRole("status").getByText("Available offline")).toBeVisible();
    await page.goto(`${app.origin}/review`);
    await page.getByRole("link", { name: "Browse reviewed decks" }).click();
    await page.getByRole("link", { name: title, exact: true }).click();
    await page.getByText("Unpublish deck", { exact: true }).click();
    await page.getByRole("textbox", { name: "Unpublishing note (optional)" }).fill("The benchmark needs a correction.");
    await page.getByRole("button", { name: "Unpublish", exact: true }).click();
    await expect(page.getByRole("status").getByText("Deck unpublished.")).toBeVisible();

    await page.goto(app.origin + paper);
    await expect(page.getByRole("heading", { name: "There is no deck at this address" })).toBeVisible();
    await page.context().setOffline(true);
    await page.goto(app.origin + "/");
    await expect(page.getByRole("heading", { name: "Recent decks" })).toBeVisible();
    await expect(page.getByRole("link", { name: title, exact: true })).toHaveCount(0);
  });

  for (const path of readerLists) {
    const response = await request(path);
    assert.ok(!(await response.text()).includes(id), path);
    if (path === feed) assert.equal(response.headers.get("cache-control"), "public, max-age=0, must-revalidate");
  }
  assert.match(await (await request(`/explore?q=${id}`)).text(), /No published deck is available/);
  for (const path of [paper, `${paper}/2`, `${paper}/text`, `/flow?id=${id}`,
    `/offline/decks/${id}`, `/api/papers/${id}/comments`, preview]) {
    const response = await request(path);
    assert.equal(response.status, 404, path);
    assert.doesNotMatch(await response.text(), /property="og:image"/);
  }
  assert.equal((await timeRead()).status, 404);
  assert.ok(!(await (await request("/api/library/recently-read", { headers: { cookie: guest } })).text()).includes(id));
  assert.equal((await action(`${api}/unpublish`, {})).status, 409);
});

test("the review history shows each successful action with its reviewer, time and note", async () => {
  const id = "2612.03905";
  const api = `/api/review/decks/${id}/1`;
  const headers = { cookie: session };
  const { id: reviewerId } = await (await request("/api/me", { headers })).json();
  const before = Date.now();
  await submitDeck(id);
  assert.equal((await action(`${api}/slides/2`, { fields: { "/heading": " " } })).status, 422);
  assert.equal((await action(`${api}/slides/2`, {
    fields: { "/heading": "What does selective caching keep?" }, note: "Clarified the slide heading.",
  })).status, 200);
  assert.equal((await action(`${api}/approve`, {})).status, 200);
  assert.equal((await action(`${api}/unpublish`, { note: "Checking the updated benchmark." })).status, 200);
  assert.equal((await request(api)).status, 404);

  const detail = await (await request(api, { headers })).json();
  assert.ok(Array.isArray(detail.history), "The review detail includes a deck's history");
  assert.deepEqual(detail.history.map((/** @type {{action: string, reviewerId: string, note: string | null}} */ entry) =>
    [entry.action, entry.reviewerId, entry.note]), [
    ["edited", reviewerId, "Clarified the slide heading."],
    ["approved", reviewerId, null],
    ["unpublished", reviewerId, "Checking the updated benchmark."],
  ]);
  const timestamps = detail.history.map((/** @type {{actedAt: string}} */ entry) => Date.parse(entry.actedAt));
  assert.ok(timestamps.every((/** @type {number} */ time) => time >= before && time <= Date.now()));
  assert.deepEqual(timestamps, [...timestamps].sort((left, right) => left - right));

  await withBrowserPage(async (page) => {
    await signBrowserIn(page);
    await page.goto(`${app.origin}/review/${id}/1`);
    const history = page.getByRole("region", { name: "Review history" });
    const actions = history.getByRole("listitem");
    await expect(actions).toHaveCount(3);
    await expect(actions.nth(0)).toContainText("Slide edited");
    await expect(actions.nth(0)).toContainText("Clarified the slide heading.");
    await expect(actions.nth(1)).toContainText("Deck approved");
    await expect(actions.nth(1)).toContainText(reviewerId);
    await expect(actions.nth(1).locator("time")).toHaveAttribute("datetime", detail.approval.approvedAt);
    await expect(actions.nth(2)).toContainText("Checking the updated benchmark.");
  });

  await submitDeck("2612.03906");
  await submitDeck("2612.03907");
  for (const [path, verb, actionType, note] of [
    ["/api/review/decks/2612.03906/1", "regenerate", "regeneration_requested", "Explain the baseline."],
    ["/api/review/decks/2612.03907/1", "reject", "rejected", "The claim is unsupported."],
  ]) {
    assert.equal((await action(`${path}/${verb}`, { note })).status, 200);
    const { history: [entry] } = await (await request(path, { headers })).json();
    assert.equal(entry.action, actionType);
    assert.equal(entry.reviewerId, reviewerId);
    assert.equal(entry.note, note);
    assert.ok(Date.parse(entry.actedAt) >= before);
  }
});
