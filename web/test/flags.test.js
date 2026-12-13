import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import sampleDeck from "../../contract/samples/valid-all-slide-types.json" with { type: "json" };
import { startGoogleApp } from "./fixtures/google.js";
import { expect, visitorUserAgent, withBrowserPage } from "./local-app.js";

const reviewerEmail = "reviewer@example.com";
const pipelineToken = "flags-test-pipeline-token";
const vars = { REVIEWER_EMAIL_ALLOWLIST: reviewerEmail, PIPELINE_INGEST_TOKEN: pipelineToken };
/** @type {Awaited<ReturnType<typeof startGoogleApp>>} */
let app;
before(async () => { app = await startGoogleApp(vars); });
after(async () => { await app?.close(); });

const paperId = "2612.00001";

/** @param {Response} response @param {"guest" | "session"} kind */
function responseCookie(response, kind) {
  const cookie = response.headers.getSetCookie().find((value) => value.startsWith(`__Host-searxiv-${kind}=`));
  assert.ok(cookie);
  return cookie.split(";")[0];
}

async function newGuest(origin = app.origin) {
  return responseCookie(await fetch(`${origin}/api/me`), "guest");
}

/** @param {string} cookie @param {string} origin */
function writeHeaders(cookie, origin) {
  return { cookie, origin, "sec-fetch-site": "same-origin", "user-agent": visitorUserAgent };
}

/** @param {string} cookie @param {object} flag @param {Record<string, string>} [headers] */
function report(cookie, flag, headers = {}, id = paperId, origin = app.origin) {
  return fetch(`${origin}/api/papers/${encodeURIComponent(id)}/flags`, {
    method: "POST",
    headers: { ...writeHeaders(cookie, origin), "content-type": "application/json", ...headers },
    body: JSON.stringify(flag),
  });
}

/** @param {string} subject */
async function signIn(subject, target = app, guest = "", email = reviewerEmail) {
  const { origin } = target;
  const cookie = guest || await newGuest(origin);
  const start = await fetch(`${origin}/auth/google`, {
    method: "POST", headers: writeHeaders(cookie, origin), redirect: "manual",
  });
  assert.equal(start.status, 303);
  const location = start.headers.get("location");
  assert.ok(location);
  const callback = target.authorize(location, { claims: { sub: subject, email, email_verified: true } });
  return responseCookie(await fetch(callback, { headers: { cookie }, redirect: "manual" }), "session");
}

/** @param {string} id @param {string} reviewer */
function approve(id, reviewer, origin = app.origin) {
  return fetch(`${origin}/api/review/decks/${id}/2/approve`, {
    method: "POST", headers: writeHeaders(reviewer, origin),
  });
}

/** @param {string} id @param {string} title @param {string} reviewer */
async function publishDeck(id, title, reviewer, origin = app.origin) {
  const deck = { ...sampleDeck, arxivId: id,
    slides: [{ ...sampleDeck.slides[0], originalTitle: title }, ...sampleDeck.slides.slice(1)] };
  const submitted = await fetch(`${origin}/api/ingest/decks`, {
    method: "POST", headers: { authorization: `Bearer ${pipelineToken}`, "content-type": "application/json" },
    body: JSON.stringify({ deck, evidence: [], costUsdMicros: 0 }),
  });
  assert.equal(submitted.status, 201, await submitted.text());
  const approved = await approve(id, reviewer, origin);
  assert.equal(approved.status, 200, await approved.text());
}

/** @param {string} id @param {string} reviewer */
async function queued(id, reviewer, origin = app.origin) {
  const response = await fetch(`${origin}/api/review/decks`, { headers: { cookie: reviewer } });
  assert.equal(response.status, 200);
  const { decks } = await response.json();
  return decks.filter((/** @type {{ arxivId: string }} */ deck) => deck.arxivId === id).length;
}

test("a guest can flag a slide in a published deck with a reason and an optional note", async () => {
  const guest = await newGuest();
  const flag = { paperVersion: 2, slideIndex: 2, reason: "The baseline is reversed." };
  const response = await report(guest, flag);
  assert.equal(response.status, 201, await response.text());
  const withNote = await report(guest, { ...flag, slideIndex: 6, note: "Compare Table 2." });
  assert.equal(withNote.status, 201, await withNote.text());
  assert.equal((await report(guest, { ...flag, reason: " " })).status, 400);
  assert.equal((await report(guest, { ...flag, slideIndex: 9 })).status, 400);
  assert.equal((await report(guest, { ...flag, paperVersion: 1 })).status, 409);
});

test("a guest can flag a slide only once, including concurrent submissions", async () => {
  const guest = await newGuest();
  const flag = { paperVersion: 2, slideIndex: 4, reason: "A step is missing." };
  const attempts = await Promise.all([report(guest, flag), report(guest, flag)]);
  assert.deepEqual(attempts.map((response) => response.status).sort(), [201, 409]);
  const duplicate = attempts.find((response) => response.status === 409);
  assert.equal((await duplicate?.json())?.error, "You already flagged this slide.");
});

test("flags use the shared browser gate and the per-visitor write limit", async () => {
  const guest = await newGuest();
  const flag = { paperVersion: 2, slideIndex: 1, reason: "The figure is misleading." };
  assert.equal((await report(guest, flag, { "user-agent": "test-crawler" })).status, 403);
  assert.equal((await report(guest, flag, { "sec-fetch-site": "cross-site" })).status, 403);
  assert.equal((await report("", flag)).status, 403);
  for (const slideIndex of [1, 2, 3, 4, 5]) {
    const response = await report(guest, { ...flag, slideIndex });
    assert.equal(response.status, 201, await response.text());
  }
  const limited = await report(guest, { ...flag, slideIndex: 6 });
  assert.equal(limited.status, 429);
  assert.match(limited.headers.get("retry-after") ?? "", /^\d+$/);
  assert.equal((await report(await newGuest(), flag)).status, 201);
});

test("three distinct visitors return a published deck to review while it stays public", async () => {
  const id = "2612.04001";
  const title = "A published deck that needs another review";
  const reviewer = await signIn("flag-queue-reviewer");
  await publishDeck(id, title, reviewer);
  const first = await newGuest();
  const flag = { paperVersion: 2, slideIndex: 1, reason: "The result lacks a qualification." };
  for (const slideIndex of [1, 2, 3]) {
    assert.equal((await report(first, { ...flag, slideIndex }, {}, id)).status, 201);
  }
  assert.equal(await queued(id, reviewer), 0);
  assert.equal((await report(await newGuest(), flag, {}, id)).status, 201);
  assert.equal(await queued(id, reviewer), 0);
  assert.equal((await report(await newGuest(), flag, {}, id)).status, 201);
  assert.equal(await queued(id, reviewer), 1);
  assert.equal((await fetch(`${app.origin}/p/${id}`)).status, 200);
  assert.match(await (await fetch(`${app.origin}/api/feed?sort=newest`)).text(), /A published deck that needs another review/);

  assert.equal((await approve(id, reviewer)).status, 200);
  assert.equal(await queued(id, reviewer), 0);
  assert.equal((await report(await newGuest(), flag, {}, id)).status, 201);
  assert.equal(await queued(id, reviewer), 0, "previously reviewed flags cannot send the deck straight back");
});

test("the review threshold can be set for a deployment", async () => {
  const configured = await startGoogleApp({ ...vars, FLAG_REVIEW_THRESHOLD: "2" });
  try {
    const { origin } = configured;
    const id = "2612.04002";
    const reviewer = await signIn("flag-threshold-reviewer", configured);
    await publishDeck(id, "A deck with a two-visitor threshold", reviewer, origin);
    const flag = { paperVersion: 2, slideIndex: 3, reason: "The caption is inaccurate." };
    assert.equal((await report(await newGuest(origin), flag, {}, id, origin)).status, 201);
    assert.equal(await queued(id, reviewer, origin), 0);
    assert.equal((await report(await newGuest(origin), flag, {}, id, origin)).status, 201);
    assert.equal(await queued(id, reviewer, origin), 1);
  } finally {
    await configured.close();
  }
});

test("a reviewer can read each flag and jump to its slide", async () => {
  const id = "2612.04003";
  const title = "Inspect reader flags alongside the deck";
  const reviewer = await signIn("flag-detail-reviewer");
  await publishDeck(id, title, reviewer);
  for (const flag of [
    { slideIndex: 2, reason: "The contrast swaps the two conditions." },
    { slideIndex: 6, reason: "The result uses the wrong unit.", note: "Check <Table 2> for milliseconds." },
    { slideIndex: 6, reason: "The reported change has the wrong sign." },
  ]) {
    assert.equal((await report(await newGuest(), { ...flag, paperVersion: 2 }, {}, id)).status, 201);
  }
  const path = `/api/review/decks/${id}/2`;
  const unauthorized = await fetch(`${app.origin}${path}`, { headers: { cookie: await newGuest() } });
  assert.equal(unauthorized.status, 404);
  const detail = await fetch(`${app.origin}${path}`, { headers: { cookie: reviewer } });
  assert.equal(detail.status, 200);
  const { flags } = await detail.json();
  assert.deepEqual(flags, [
    { slideIndex: 2, reason: "The contrast swaps the two conditions.", note: null },
    { slideIndex: 6, reason: "The result uses the wrong unit.", note: "Check <Table 2> for milliseconds." },
    { slideIndex: 6, reason: "The reported change has the wrong sign.", note: null },
  ]);
  assert.doesNotMatch(await (await fetch(`${app.origin}/p/${id}`)).text(), /wrong unit|for milliseconds/);

  await withBrowserPage(async (page) => {
    const [name, value] = reviewer.split("=");
    await page.context().addCookies([{ name, value, domain: "127.0.0.1", path: "/", secure: true, httpOnly: true }]);
    await page.goto(`${app.origin}/review`);
    await expect(page.getByRole("heading", { name: "Review queue" })).toBeVisible();
    await page.getByRole("link", { name: title }).click();
    const list = page.getByRole("list", { name: "Reader flags" });
    const entries = list.getByRole("listitem");
    await expect(entries).toHaveCount(3);
    const flaggedResult = entries.filter({ hasText: "The result uses the wrong unit." });
    await expect(flaggedResult.getByText("Check <Table 2> for milliseconds.")).toBeVisible();
    await flaggedResult.getByRole("link", { name: "Slide 6" }).click();
    await expect(page.getByRole("region", { name: "Deck preview" })
      .getByRole("heading", { name: "Latency on repeated requests" })).toBeVisible();
    await page.getByText("Unpublish deck", { exact: true }).click();
    await page.getByRole("button", { name: "Unpublish", exact: true }).click();
    await expect(page).not.toHaveURL(new RegExp(id));
    assert.equal(await queued(id, reviewer), 0);
  });
});

test("the reader can flag the current slide from the Feed, a paper link, and Flow", async () => {
  const id = "2612.04004";
  const title = "A deck readers can flag";
  const reviewer = await signIn("flag-form-reviewer");
  await publishDeck(id, title, reviewer);
  const reason = "The comparison leaves out the control.";
  await withBrowserPage(async (page) => {
    await page.goto(`${app.origin}/?sort=newest`);
    const card = page.getByRole("article", { name: title });
    await expect(card).toBeVisible();
    await card.getByRole("button", { name: "Next slide" }).click();
    const slide = card.getByRole("group", { name: "2 of 8", exact: true });
    await expect(slide.getByText("2/8", { exact: true })).toBeVisible();
    const more = card.getByRole("button", { name: "More options" });
    await more.click();
    await page.getByRole("dialog").getByRole("button", { name: "Flag an inaccuracy" }).click();
    const sheet = page.getByRole("dialog", { name: "Flag an inaccuracy" });
    await expect(sheet.getByText("Slide 2 of 8", { exact: true })).toBeVisible();
    await sheet.getByRole("textbox", { name: "Reason", exact: true }).fill(reason);
    await sheet.getByRole("textbox", { name: "Note (optional)" }).fill("Compare the two conditions in Section 3.");
    await sheet.getByRole("button", { name: "Send flag" }).click();
    await expect(sheet.getByRole("status")).toHaveText("Flag sent.");
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(more).toBeFocused();

    await page.goto(`${app.origin}/p/${id}/2`);
    await page.getByRole("button", { name: "More options" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Flag an inaccuracy" }).click();
    await expect(sheet.getByText("Slide 2 of 8", { exact: true })).toBeVisible();
    await sheet.getByRole("textbox", { name: "Reason", exact: true }).fill(reason);
    await sheet.getByRole("button", { name: "Send flag" }).click();
    await expect(sheet.getByRole("alert")).toHaveText("You already flagged this slide.");

    await page.goto(`${app.origin}/flow?id=${id}&slide=3`);
    await page.getByRole("button", { name: "More options" }).click();
    await page.getByRole("dialog", { name: "More options" }).getByRole("button", { name: "Flag an inaccuracy" }).click();
    await expect(sheet.getByText("Slide 3 of 8", { exact: true })).toBeVisible();
    await sheet.getByRole("textbox", { name: "Reason", exact: true }).fill("The diagram omits a connection.");
    await sheet.getByRole("button", { name: "Send flag" }).click();
    await expect(sheet.getByRole("status")).toHaveText("Flag sent.");
  }, { viewport: { width: 390, height: 844 }, userAgent: visitorUserAgent });

  const response = await fetch(`${app.origin}/api/review/decks/${id}/2`, { headers: { cookie: reviewer } });
  assert.equal(response.status, 200);
  const { flags } = await response.json();
  assert.deepEqual(flags.filter((/** @type {{ reason: string }} */ flag) => flag.reason === reason), [
    { slideIndex: 2, reason, note: "Compare the two conditions in Section 3." },
  ]);
});

test("guest flags merge into an existing account and are removed with that account", async () => {
  const id = "2612.04005";
  const reviewer = await signIn("flag-ownership-reviewer");
  await publishDeck(id, "A deck with guest and account flags", reviewer);
  const account = await signIn("flag-reader", app, "", "reader@example.com");
  const flag = { paperVersion: 2, slideIndex: 1, reason: "The title overstates the main claim." };
  assert.equal((await report(account, flag, {}, id)).status, 201);
  const guest = await newGuest();
  assert.equal((await report(guest, { ...flag, reason: "This is a duplicate from the same reader." }, {}, id)).status, 201);
  const secondSlide = { ...flag, slideIndex: 2, reason: "The baseline is missing." };
  assert.equal((await report(guest, secondSlide, {}, id)).status, 201);
  const merged = await signIn("flag-reader", app, guest, "reader@example.com");
  assert.equal((await report(merged, secondSlide, {}, id)).status, 409);

  const otherFlag = { ...flag, reason: "The duration uses the wrong time unit." };
  assert.equal((await report(await newGuest(), otherFlag, {}, id)).status, 201);
  assert.equal(await queued(id, reviewer), 0);
  const settings = await fetch(`${app.origin}/settings`, { headers: { cookie: merged } });
  const confirmation = (await settings.text()).match(/name="confirmation" value="([\w-]+)"/)?.[1];
  assert.ok(confirmation);
  const deleted = await fetch(`${app.origin}/api/me`, {
    method: "DELETE", headers: { ...writeHeaders(merged, app.origin), "content-type": "application/json" },
    body: JSON.stringify({ confirmation }),
  });
  assert.equal(deleted.status, 204);
  const detail = await fetch(`${app.origin}/api/review/decks/${id}/2`, { headers: { cookie: reviewer } });
  assert.equal(detail.status, 200);
  assert.deepEqual((await detail.json()).flags, [{ slideIndex: 1, reason: otherFlag.reason, note: null }]);
});
