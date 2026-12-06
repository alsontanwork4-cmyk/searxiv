import assert from "node:assert/strict";
import { test } from "node:test";
import { baseUrl, expect, useLocalApp, visitorUserAgent, visitorWriteHeaders, withBrowserPage } from "./local-app.js";

useLocalApp();

const paper = "/p/2612.00001";
const comments = "/api/papers/2612.00001/comments";

test("a Feed card links to the published paper's comments", async () => {
  const response = await fetch(`${baseUrl}${comments}`);
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).comments, []);
  assert.equal((await fetch(`${baseUrl}/api/papers/2612.99999/comments`)).status, 404);

  await withBrowserPage(async (page) => {
    await page.goto(baseUrl);
    await page.getByRole("link", { name: "View all 0 comments", exact: true }).click();
    await expect(page).toHaveURL(`${baseUrl}${paper}#comments`);
    const discussion = page.getByRole("region", { name: "Comments", exact: true });
    await expect(discussion.getByRole("heading", { name: "Comments", exact: true })).toBeVisible();
    await expect(discussion.getByText("No comments yet.")).toBeVisible();
  }, { javaScriptEnabled: false });
});

async function newGuest() {
  const response = await fetch(`${baseUrl}/api/me`);
  const [cookie] = response.headers.getSetCookie();
  assert.ok(cookie);
  return { cookie: cookie.split(";")[0], profile: await response.json() };
}

/** @param {string} cookie @param {object} body */
function postComment(cookie, body) {
  return fetch(`${baseUrl}${comments}`, {
    method: "POST",
    headers: { ...visitorWriteHeaders(cookie), "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

test("guests post plain text under their display name within the 1,000 character limit", async () => {
  const { cookie, profile } = await newGuest();
  for (const body of ["   ", "x".repeat(1_001)]) {
    const invalid = await postComment(cookie, { body });
    assert.equal(invalid.status, 400);
    assert.match((await invalid.json()).error, /1.*1000/);
  }

  const post = await postComment(cookie, { body: "x".repeat(1_000), displayName: "Different name" });
  assert.equal(post.status, 201);
  assert.equal((await post.json()).displayName, profile.displayName);

  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}${paper}#comments`);
    const displayName = page.getByText(/^Posting as Guest /);
    await expect(displayName).toBeVisible();
    const author = (await displayName.innerText()).replace("Posting as ", "");
    const body = "<strong>Literal words</strong> **still plain**";
    await page.getByRole("textbox", { name: "Comment", exact: true }).fill(body);
    await page.getByRole("button", { name: "Post comment", exact: true }).click();
    const thread = page.getByRole("list", { name: "Comment thread" });
    await expect(thread.getByText(body, { exact: true })).toBeVisible();
    await expect(thread.getByText(author, { exact: true })).toBeVisible();
    await expect(thread.getByText("Literal words", { exact: true })).toHaveCount(0);

    await page.reload();
    await expect(thread.getByText(body, { exact: true })).toBeVisible();
    await page.goto(baseUrl);
    await expect(page.getByRole("link", { name: "View all 2 comments", exact: true })).toBeVisible();
  }, { userAgent: visitorUserAgent });
});

test("a guest can attach a comment to a slide and follow its link", async () => {
  const { cookie } = await newGuest();
  const invalid = await postComment(cookie, { body: "This slide does not exist", slideIndex: 9 });
  assert.equal(invalid.status, 400);

  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}${paper}#comments`);
    await page.getByRole("textbox", { name: "Comment", exact: true }).fill("The contrast explains the trade-off.");
    await page.getByRole("combobox", { name: /^Attach to slide/ }).selectOption({ label: "Slide 2" });
    await page.getByRole("button", { name: "Post comment" }).click();

    const comment = page.getByRole("listitem").filter({ hasText: "The contrast explains the trade-off." });
    await comment.getByRole("link", { name: "Slide 2", exact: true }).click();
    await expect(page).toHaveURL(`${baseUrl}${paper}/2`);
    await expect(page.getByText("Slide 2 of 8", { exact: true })).toBeVisible();
  }, { userAgent: visitorUserAgent });
});

test("replies stay under their parent and cannot have replies of their own", async () => {
  const { cookie } = await newGuest();
  const body = "What would change with a larger sample?";
  const replyBody = "The uncertainty might be smaller.";
  const post = await postComment(cookie, { body });
  assert.equal(post.status, 201);
  const parent = await post.json();

  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}${paper}#comments`);
    const parentItem = page.getByRole("listitem").filter({ hasText: body });
    await parentItem.locator("summary").filter({ hasText: /^Reply$/ }).click();
    await parentItem.getByRole("textbox", { name: "Reply" }).fill(replyBody);
    await parentItem.getByRole("combobox", { name: /^Attach to slide/ }).selectOption({ label: "Slide 3" });
    await parentItem.getByRole("button", { name: "Post reply" }).click();

    const replies = parentItem.getByRole("list", { name: "Replies" });
    await expect(replies.getByText(replyBody, { exact: true })).toBeVisible();
    await expect(replies.getByRole("link", { name: "Slide 3", exact: true })).toHaveAttribute("href", `${paper}/3`);
    await expect(replies.getByText("Reply", { exact: true })).toHaveCount(0);
  }, { userAgent: visitorUserAgent });

  const response = await fetch(`${baseUrl}${comments}`);
  const discussion = await response.json();
  const reply = discussion.comments.find((/** @type {{ body: string }} */ comment) => comment.body === replyBody);
  assert.equal(reply?.parentId, parent.id);
  assert.equal(reply.slideIndex, 3);
  for (const parentId of [reply.id, "missing-comment"]) {
    const nested = await postComment(cookie, { body: "A further reply", parentId });
    assert.equal(nested.status, 400);
  }
});

test("only the author can delete a comment, and a comment with replies leaves a placeholder", async () => {
  const reader = await newGuest();
  const original = "A parent message to remove";
  const replyBody = "A reply that stays visible";
  const standalone = "A standalone message to remove";
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}${paper}#comments`);
    for (const body of [original, standalone]) {
      await page.getByRole("textbox", { name: "Comment", exact: true }).fill(body);
      await page.getByRole("button", { name: "Post comment", exact: true }).click();
      await expect(page.getByText(body, { exact: true })).toBeVisible();
    }

    const response = await fetch(`${baseUrl}${comments}`);
    const discussion = await response.json();
    const parent = discussion.comments.find((/** @type {{ body: string }} */ item) => item.body === original);
    assert.equal((await postComment(reader.cookie, { body: replyBody, parentId: parent.id })).status, 201);
    assert.equal((await fetch(`${baseUrl}/api/comments/${parent.id}`, {
      method: "DELETE",
      headers: visitorWriteHeaders(reader.cookie),
    })).status, 403);

    await page.reload();
    const parentItem = page.getByRole("listitem").filter({ hasText: original });
    await expect(parentItem.getByText(replyBody, { exact: true })).toBeVisible();
    await parentItem.getByRole("button", { name: "Delete", exact: true }).click();
    const deleted = page.getByRole("listitem").filter({ hasText: "Comment deleted" });
    await expect(deleted.getByText("Comment deleted", { exact: true })).toBeVisible();
    const replies = deleted.getByRole("list", { name: "Replies" });
    await expect(replies.getByText(replyBody, { exact: true })).toBeVisible();
    await expect(replies.getByRole("button", { name: "Delete", exact: true })).toHaveCount(0);
    await expect(page.getByText(original, { exact: true })).toHaveCount(0);

    const leaf = page.getByRole("listitem").filter({ hasText: standalone });
    await leaf.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(leaf).toHaveCount(0);
    await page.reload();
    await expect(replies.getByText(replyBody, { exact: true })).toBeVisible();
    await expect(page.getByText(standalone, { exact: true })).toHaveCount(0);
  }, { userAgent: visitorUserAgent });

  const read = await fetch(`${baseUrl}${comments}`);
  const discussion = await read.json();
  const reply = discussion.comments.find((/** @type {{ body: string }} */ item) => item.body === replyBody);
  const marker = discussion.comments.find((/** @type {{ id: string }} */ item) => item.id === reply.parentId);
  assert.equal(marker.deleted, true);
  assert.equal(marker.body, "");
  assert.equal(marker.displayName, null);
});

test("a guest can toggle a comment like and sees the shared count", async () => {
  const { cookie } = await newGuest();
  const body = "A comment worth liking";
  const post = await postComment(cookie, { body });
  assert.equal(post.status, 201);
  const comment = await post.json();

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const like = await fetch(`${baseUrl}/api/comments/${comment.id}/like`, {
      method: "PUT",
      headers: visitorWriteHeaders(cookie),
    });
    assert.equal(like.status, 200);
    assert.deepEqual(await like.json(), { likes: 1, likedByMe: true });
  }

  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}${paper}#comments`);
    const item = page.getByRole("listitem").filter({ hasText: body });
    const like = item.getByRole("button", { name: "Like comment", pressed: false });
    const liked = item.getByRole("button", { name: "Like comment", pressed: true });
    await expect(like).toHaveAccessibleDescription("1 like");
    await like.click();
    await expect(liked).toBeEnabled();
    await expect(liked).toHaveAccessibleDescription("2 likes");

    await page.reload();
    await expect(liked).toBeEnabled();
    await liked.click();
    await expect(like).toBeEnabled();
    await expect(like).toHaveAccessibleDescription("1 like");
  }, { userAgent: visitorUserAgent });
});

test("the shared write protection refuses automated posts and limits each guest to five posts per minute", async () => {
  const { cookie } = await newGuest();
  const refused = await fetch(`${baseUrl}${comments}`, {
    method: "POST",
    headers: { ...visitorWriteHeaders(cookie), "user-agent": "TestBot", "content-type": "application/json" },
    body: JSON.stringify({ body: "Automated comment" }),
  });
  assert.equal(refused.status, 403);
  assert.deepEqual(await refused.json(), { error: "Open searxiv in a browser to make changes." });

  const posts = await Promise.all(Array.from({ length: 6 }, (_, index) => {
    return postComment(cookie, { body: `Rate limit example ${index + 1}` });
  }));
  assert.deepEqual(posts.map((response) => response.status).sort(), [201, 201, 201, 201, 201, 429]);
  const blocked = posts.find((response) => response.status === 429);
  assert.ok(blocked);
  const retryAfter = Number(blocked.headers.get("retry-after"));
  assert.ok(Number.isInteger(retryAfter) && retryAfter >= 1 && retryAfter <= 60);

  const other = await newGuest();
  assert.equal((await postComment(other.cookie, { body: "A separate guest can still post" })).status, 201);
  const read = await fetch(`${baseUrl}${comments}`);
  const discussion = await read.json();
  assert.equal(discussion.comments.filter((/** @type {{ body: string }} */ item) => item.body.startsWith("Rate limit example")).length, 5);
  assert.ok(!discussion.comments.some((/** @type {{ body: string }} */ item) => item.body === "Automated comment"));

  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}${paper}#comments`);
    const draft = page.getByRole("textbox", { name: "Comment", exact: true });
    await draft.fill("A draft to keep");
    await page.getByRole("button", { name: "Post comment", exact: true }).click();
    const error = page.getByRole("alert").filter({ hasText: "Open searxiv in a browser to make changes." });
    await expect(error).toBeVisible();
    await expect(draft).toHaveValue("A draft to keep");
  });
});
