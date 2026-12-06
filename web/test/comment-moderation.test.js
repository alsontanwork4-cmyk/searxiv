import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { startGoogleApp } from "./fixtures/google.js";
import { expect, visitorUserAgent, withBrowserPage } from "./local-app.js";

const paperPath = "/p/2612.00001";
const commentsPath = "/api/papers/2612.00001/comments";
const reviewPath = "/review/comments";
const reportedCommentsPath = `/api${reviewPath}`;
const reviewedDeckPath = "/review/2612.00001/2";
const reviewedDeckApi = "/api/review/decks/2612.00001/2";
const reviewerEmail = "reviewer@example.com";
/** @type {Awaited<ReturnType<typeof startGoogleApp>>} */
let app;

before(async () => { app = await startGoogleApp({ REVIEWER_EMAIL_ALLOWLIST: reviewerEmail }); });
after(async () => { await app?.close(); });

/** @param {string} path @param {RequestInit} [options] */
function request(path, options) {
  return fetch(`${app.origin}${path}`, { redirect: "manual", ...options });
}

/** @param {string} cookie */
function writeHeaders(cookie) {
  return { cookie, origin: app.origin, "sec-fetch-site": "same-origin", "user-agent": visitorUserAgent };
}

async function newGuest() {
  const response = await request("/api/me");
  const [cookie] = response.headers.getSetCookie();
  assert.ok(cookie);
  return cookie.split(";")[0];
}

/** @param {string} path @param {string} cookie @param {object} body */
function post(path, cookie, body) {
  return request(path, {
    method: "POST",
    headers: { ...writeHeaders(cookie), "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

/** @param {object} fields */
async function postComment(fields) {
  const response = await post(commentsPath, await newGuest(), fields);
  assert.equal(response.status, 201, await response.clone().text());
  return response.json();
}

/** @param {string} guest @param {string} subject @param {string} email */
async function signIn(guest, subject, email) {
  const start = await request("/auth/google", { method: "POST", headers: writeHeaders(guest) });
  const location = start.headers.get("location");
  assert.ok(location);
  const callback = app.authorize(location, { claims: { sub: subject, email, email_verified: true } });
  const response = await request(callback.pathname + callback.search, { headers: { cookie: guest } });
  const cookie = response.headers.getSetCookie().find((value) => value.startsWith("__Host-searxiv-session="));
  assert.ok(cookie);
  return cookie.split(";")[0];
}

/** @param {import("playwright").Page} page @param {string} session */
async function signBrowserIn(page, session) {
  const [name, value] = session.split("=");
  await page.context().addCookies([{
    name, value, domain: new globalThis.URL(app.origin).hostname, path: "/", secure: true, httpOnly: true, sameSite: "Lax",
  }]);
}

test("a reader can report a comment with a reason from the Comments sheet", async () => {
  const body = "A comment a reader wants reviewed.";
  const { id } = await postComment({ body });

  await withBrowserPage(async (page) => {
    await page.goto(`${app.origin}${paperPath}#comments`);
    const comment = page.getByRole("listitem").filter({ hasText: body });
    await comment.getByRole("button", { name: "Report comment" }).click();
    const report = page.getByRole("dialog", { name: "Report comment" });
    await expect(report).toBeVisible();
    const reason = report.getByRole("textbox", { name: "Reason" });
    const send = report.getByRole("button", { name: "Send report" });
    await reason.fill("   ");
    await send.click();
    await expect(report.getByRole("alert")).toHaveText("Enter a reason between 1 and 500 characters.");
    await reason.fill("This is a personal attack.");
    const recorded = page.waitForResponse(`${app.origin}/api/comments/${id}/report`);
    await send.click();
    await expect(report.getByRole("status")).toHaveText("Report sent.");
    assert.equal((await recorded).status(), 201);
    await report.getByRole("button", { name: "Close" }).click();
    await expect(comment.getByRole("button", { name: "Report comment" })).toBeFocused();
  }, { userAgent: visitorUserAgent, viewport: { width: 390, height: 844 } });
});

test("comment reports use guest write protection and its per-reader quota", async () => {
  const { id } = await postComment({ body: "A comment for checking report protection." });
  const path = `/api/comments/${id}/report`;
  const cookie = await newGuest();
  const blocked = await request(path, {
    method: "POST", headers: { ...writeHeaders(cookie), "user-agent": "searxiv-test-bot" },
  });
  assert.equal(blocked.status, 403);
  assert.equal((await post(path, "", { reason: "Missing cookie" })).status, 403);

  const attempts = await Promise.all(Array.from({ length: 6 }, () => post(path, cookie, { reason: "Spam" })));
  assert.deepEqual(attempts.map(({ status }) => status).sort(), [200, 200, 200, 200, 201, 429]);
  const retryAfter = Number(attempts.find(({ status }) => status === 429)?.headers.get("retry-after"));
  assert.ok(retryAfter > 0 && retryAfter <= 60);
  assert.equal((await post(path, await newGuest(), { reason: "Spam" })).status, 201);
});

test("reviewers see one entry per reported comment with its thread, deck and distinct reports", async () => {
  const parent = await postComment({ body: "Could the paper explain this result?" });
  const reply = await postComment({ body: "A reply needing review.", parentId: parent.id, slideIndex: 2 });
  const reportPath = `/api/comments/${reply.id}/report`;
  const guest = await newGuest();
  const reader = await signIn(await newGuest(), "reader", "reader@example.com");
  const reviewer = await signIn(await newGuest(), "reviewer", reviewerEmail);
  assert.equal((await post(reportPath, guest, { reason: "  Personal attack  " })).status, 201);
  assert.equal((await post(reportPath, guest, { reason: "A second report from the same guest" })).status, 200);
  assert.equal((await post(reportPath, reader, { reason: "Harassment" })).status, 201);
  for (const cookie of [guest, reader]) {
    for (const path of [reportedCommentsPath, reviewPath]) {
      assert.equal((await request(path, { headers: { cookie } })).status, 404);
    }
  }

  const response = await request(reportedCommentsPath, { headers: { cookie: reviewer } });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  const { comments } = await response.json();
  const matches = comments.filter((/** @type {{id: string}} */ entry) => entry.id === reply.id);
  assert.equal(matches.length, 1);
  assert.equal(matches[0].reportCount, 2);
  assert.deepEqual(matches[0].reports.map((/** @type {{reason: string}} */ report) => report.reason),
    ["Personal attack", "Harassment"]);

  await withBrowserPage(async (page) => {
    await signBrowserIn(page, reviewer);
    await page.goto(`${app.origin}/review`);
    await page.getByRole("link", { name: "Reported comments" }).click();
    await expect(page.getByRole("heading", { name: "Reported comments" })).toBeVisible();
    const entry = page.getByRole("article").filter({ hasText: reply.body });
    await expect(entry.getByText("2 reports", { exact: true })).toBeVisible();
    await expect(entry.getByText(reply.displayName, { exact: true })).toBeVisible();
    await expect(entry.getByText(parent.body, { exact: true })).toBeVisible();
    await expect(entry.getByText("Personal attack", { exact: true })).toBeVisible();
    await expect(entry.getByText("Harassment", { exact: true })).toBeVisible();
    await expect(entry.getByRole("link", { name: "Selective Caching for Repeated Requests" })).toBeVisible();
    await entry.getByRole("link", { name: "Slide 2" }).click();
    await expect(page).toHaveURL(`${app.origin}${reviewedDeckPath}?slide=2#review-deck`);
    await expect(page.getByText("Slide 2 of 8", { exact: true })).toBeVisible();
  });
});

test("a reviewer removes reported comments once and records who acted and when", async () => {
  const parent = await postComment({ body: "A reported parent to remove." });
  const reply = await postComment({ body: "This reply should stay.", parentId: parent.id });
  const leaf = await postComment({ body: "A reported comment without replies." });
  const reporter = await newGuest();
  const reviewer = await signIn(await newGuest(), "reviewer", reviewerEmail);
  for (const { id } of [parent, leaf]) {
    assert.equal((await post(`/api/comments/${id}/report`, reporter, { reason: "Personal attack" })).status, 201);
  }
  const removeParent = `${reportedCommentsPath}/${parent.id}/remove`;
  assert.equal((await post(removeParent, reporter, {})).status, 404);
  const foreign = await request(removeParent, {
    method: "POST", headers: { ...writeHeaders(reviewer), origin: "https://elsewhere.invalid" },
  });
  assert.equal(foreign.status, 403);
  const beforeRemoval = Date.now();

  await withBrowserPage(async (page) => {
    await signBrowserIn(page, reviewer);
    await page.goto(`${app.origin}${reviewPath}`);
    const entry = page.getByRole("article").filter({ hasText: parent.body });
    await expect(entry).toBeVisible();
    await entry.getByRole("button", { name: "Remove comment" }).click();
    await expect(page).toHaveURL(`${app.origin}${reviewPath}`);
    await expect(entry).toHaveCount(0);

    await page.goto(`${app.origin}${reviewedDeckPath}`);
    const history = page.getByRole("region", { name: "Review history" });
    await expect(history.getByText("Comment removed", { exact: true })).toBeVisible();
    await expect(history.getByText(parent.id, { exact: true })).toBeVisible();

    await page.context().clearCookies();
    await page.goto(`${app.origin}${paperPath}#comments`);
    const thread = page.getByRole("list", { name: "Comment thread" });
    await expect(thread.getByText("Comment deleted", { exact: true })).toBeVisible();
    await expect(thread.getByRole("list", { name: "Replies" }).getByText(reply.body)).toBeVisible();
    await expect(thread.getByText(parent.body, { exact: true })).toHaveCount(0);
  }, { userAgent: visitorUserAgent });

  const removeLeaf = `${reportedCommentsPath}/${leaf.id}/remove`;
  const results = await Promise.all([post(removeLeaf, reviewer, {}), post(removeLeaf, reviewer, {})]);
  assert.deepEqual(results.map(({ status }) => status).sort(), [200, 409]);
  assert.equal((await post(removeParent, reviewer, {})).status, 409);
  assert.equal((await post(`/api/comments/${leaf.id}/report`, reporter, { reason: "Already removed" })).status, 404);

  const { comments } = await (await request(commentsPath)).json();
  const placeholder = comments.find((/** @type {{id: string}} */ entry) => entry.id === parent.id);
  assert.equal(placeholder.deleted, true);
  assert.equal(placeholder.body, "");
  assert.equal(placeholder.displayName, null);
  assert.ok(comments.some((/** @type {{id: string}} */ entry) => entry.id === reply.id));
  assert.ok(!comments.some((/** @type {{id: string}} */ entry) => entry.id === leaf.id));

  const headers = { cookie: reviewer };
  const { id: reviewerId } = await (await request("/api/me", { headers })).json();
  const detail = await request(reviewedDeckApi, { headers });
  assert.equal(detail.status, 200);
  const { history } = await detail.json();
  assert.deepEqual(history.map((/** @type {{action: string, commentId: string, reviewerId: string}} */ entry) =>
    [entry.action, entry.commentId, entry.reviewerId]), [
    ["comment_removed", parent.id, reviewerId],
    ["comment_removed", leaf.id, reviewerId],
  ]);
  for (const { actedAt } of history) {
    assert.match(actedAt, /Z$/);
    assert.ok(Date.parse(actedAt) >= beforeRemoval && Date.parse(actedAt) <= Date.now());
  }
});

test("a reviewer dismisses pending reports and a new reporter can bring the comment back", async () => {
  const comment = await postComment({ body: "A comment that stays published after review." });
  const [reporter, secondReporter, guest] = await Promise.all([newGuest(), newGuest(), newGuest()]);
  const reviewer = await signIn(guest, "reviewer", reviewerEmail);
  const reportPath = `/api/comments/${comment.id}/report`;
  const remove = `${reportedCommentsPath}/${comment.id}/remove`;
  const dismiss = `${reportedCommentsPath}/${comment.id}/dismiss`;
  assert.equal((await post(dismiss, reviewer, {})).status, 409);
  assert.equal((await post(reportPath, reporter, { reason: "First reason reviewed" })).status, 201);
  assert.equal((await post(reportPath, secondReporter, { reason: "Second reason reviewed" })).status, 201);

  await withBrowserPage(async (page) => {
    await signBrowserIn(page, reviewer);
    await page.goto(`${app.origin}${reviewPath}`);
    const entry = page.getByRole("article").filter({ hasText: comment.body });
    await expect(entry.getByText("2 reports", { exact: true })).toBeVisible();
    await entry.getByRole("button", { name: "Dismiss reports" }).click();
    await expect(page).toHaveURL(`${app.origin}${reviewPath}`);
    await expect(entry).toHaveCount(0);
  });

  assert.equal((await post(dismiss, reviewer, {})).status, 409);
  assert.equal((await post(remove, reviewer, {})).status, 409);
  const { comments } = await (await request(commentsPath)).json();
  const live = comments.find((/** @type {{ id: string }} */ entry) => entry.id === comment.id);
  assert.equal(live.deleted, false);
  assert.equal(live.body, comment.body);

  const headers = { cookie: reviewer };
  const { history } = await (await request(reviewedDeckApi, { headers })).json();
  const entries = history.filter((/** @type {{commentId: string}} */ entry) => entry.commentId === comment.id);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].action, "comment_reports_dismissed");
  assert.equal((await post(reportPath, reporter, { reason: "A repeat after dismissal" })).status, 200);
  assert.equal((await post(reportPath, await newGuest(), { reason: "A new reader's reason" })).status, 201);
  const queue = await (await request(reportedCommentsPath, { headers })).json();
  const reopened = queue.comments.find((/** @type {{id: string}} */ entry) => entry.id === comment.id);
  assert.equal(reopened.reportCount, 1);
  assert.equal(reopened.reports[0].reason, "A new reader's reason");
});

test("reports follow a guest into an existing account and are cleared if the account is deleted", async () => {
  const duplicate = await postComment({ body: "A comment reported from two devices." });
  const single = await postComment({ body: "A comment reported before signing in." });
  const [accountGuest, deviceGuest, reviewerGuest] = await Promise.all([newGuest(), newGuest(), newGuest()]);
  const account = await signIn(accountGuest, "reports-reader", "reader@example.com");
  const reviewer = await signIn(reviewerGuest, "reviewer", reviewerEmail);
  const headers = { cookie: reviewer };
  const submissions = [
    [duplicate.id, account, "Account report"],
    [duplicate.id, deviceGuest, "Guest report for the same comment"],
    [single.id, deviceGuest, "Report to carry into the account"],
    [duplicate.id, await newGuest(), "Report from another reader"],
  ];
  for (const [id, cookie, reason] of submissions) {
    assert.equal((await post(`/api/comments/${id}/report`, cookie, { reason })).status, 201);
  }

  async function reportsForTestComments() {
    const response = await request(reportedCommentsPath, { headers });
    assert.equal(response.status, 200);
    const { comments } = await response.json();
    return [duplicate.id, single.id].flatMap((id) => comments.filter((/** @type {{id: string}} */ entry) => entry.id === id));
  }
  const beforeSignIn = await reportsForTestComments();
  assert.deepEqual(beforeSignIn.map((/** @type {{ reportCount: number }} */ entry) => entry.reportCount), [3, 1]);

  const mergedSession = await signIn(deviceGuest, "reports-reader", "reader@example.com");
  const afterSignIn = await reportsForTestComments();
  assert.deepEqual(afterSignIn.map((/** @type {{ reportCount: number }} */ entry) => entry.reportCount), [2, 1]);
  assert.deepEqual(afterSignIn[0].reports.map((/** @type {{ reason: string }} */ entry) => entry.reason),
    ["Account report", "Report from another reader"]);

  const settings = await request("/settings", { headers: { cookie: mergedSession } });
  const confirmation = (await settings.text()).match(/name="confirmation" value="([\w-]+)"/);
  assert.ok(confirmation);
  const deletion = await request("/api/me", {
    method: "DELETE", headers: { ...writeHeaders(mergedSession), "content-type": "application/json" },
    body: JSON.stringify({ confirmation: confirmation[1] }),
  });
  assert.equal(deletion.status, 204);
  const remaining = await reportsForTestComments();
  assert.equal(remaining.length, 1);
  assert.equal(remaining[0].id, duplicate.id);
  assert.equal(remaining[0].reportCount, 1);
  assert.equal(remaining[0].reports[0].reason, "Report from another reader");
});
