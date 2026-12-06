import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { test } from "node:test";
import {
  baseUrl, expect, expectBrowserState, useLocalApp, visitorUserAgent, visitorWriteHeaders, withBrowserPage,
} from "./local-app.js";

const sessionDate = "2026-12-04";
const firstId = "2612.07009";
const secondId = "2612.07001";

/** @param {string} directory @param {string} sql */
function seed(directory, sql) {
  execFileSync(process.execPath, [
    "node_modules/wrangler/bin/wrangler.js", "d1", "execute", "DB", "--config", "web/wrangler.jsonc",
    "--local", "--persist-to", directory, "--command", sql,
  ], { env: { ...process.env, WRANGLER_LOG_PATH: join(directory, "fixtures.log"), WRANGLER_SEND_METRICS: "false" } });
}

useLocalApp({ seed: (directory) => seed(directory, `
  INSERT INTO papers (arxiv_id, title) VALUES ('${firstId}', 'First board'), ('${secondId}', 'Second board');
  INSERT INTO decks (arxiv_id, paper_version, content, state, evidence, cost_usd_micros)
  SELECT paper.arxiv_id, 2, json_set(deck.content,
    '$.arxivId', paper.arxiv_id, '$.slides[0].originalTitle', paper.title, '$.slides[0].date', '${sessionDate}'
  ), 'published', '[]', 0
  FROM papers AS paper CROSS JOIN published_decks AS deck
  WHERE paper.arxiv_id IN ('${firstId}', '${secondId}') AND deck.arxiv_id = '2612.00001'
  ORDER BY paper.arxiv_id DESC;
  INSERT INTO paper_metadata (arxiv_id, paper_version, primary_topic, abstract)
  VALUES ('${firstId}', 2, 'Generative models', ''), ('${secondId}', 2, 'Language', '');

  -- Issue 32 owns this migration. Exercise the real data shape before it lands here.
  CREATE TABLE IF NOT EXISTS reading_list_saves (
    guest_id TEXT NOT NULL REFERENCES google_accounts (guest_id) ON DELETE CASCADE,
    arxiv_id TEXT NOT NULL REFERENCES papers (arxiv_id) ON DELETE CASCADE,
    saved_at TEXT NOT NULL DEFAULT current_timestamp,
    PRIMARY KEY (guest_id, arxiv_id)
  );
  INSERT INTO guests (id, cookie_token, display_name)
  VALUES ('saver-1', 'test-cookie-1', 'Paper Reader'), ('saver-2', 'test-cookie-2', 'Deck Reader');
  INSERT INTO google_accounts (google_subject, guest_id, theme)
  VALUES ('test-saver-1', 'saver-1', 'system'), ('test-saver-2', 'saver-2', 'system');
  INSERT INTO reading_list_saves (guest_id, arxiv_id, saved_at) VALUES
    ('saver-1', '${firstId}', datetime('now', '-2 days')),
    ('saver-2', '${firstId}', datetime('now', '-2 days')),
    ('saver-1', '${secondId}', datetime('now', '-1 day')),
    ('saver-2', '2612.00001', datetime('now', '-8 days'));
`) });

async function guestCookie() {
  const response = await fetch(`${baseUrl}/api/me`);
  const [cookie] = response.headers.getSetCookie();
  assert.ok(cookie);
  return cookie.split(";")[0];
}

test("published boards keep their numbers across readers, reloads and feed ordering", async () => {
  const reader = await guestCookie();
  const other = await guestCookie();
  const hidden = await fetch(`${baseUrl}/api/reactions/hides/${firstId}`, {
    method: "PUT", headers: visitorWriteHeaders(other),
  });
  assert.equal(hidden.status, 200);

  for (const [cookie, sort] of [[reader, "newest"], [other, "shortest"], [reader, "longest"]]) {
    const response = await fetch(`${baseUrl}/api/feed/personal?sort=${sort}`, { headers: { cookie } });
    assert.equal(response.status, 200);
    const { items } = /** @type {{ items: { arxivId: string, html: string }[] }} */ (await response.json());
    assert.match(items.find(({ arxivId }) => arxivId === secondId)?.html ?? "", /aria-label="Board 02, unread"/);
    if (cookie === other) assert.ok(!items.some(({ arxivId }) => arxivId === firstId));
    else assert.match(items.find(({ arxivId }) => arxivId === firstId)?.html ?? "", /aria-label="Board 01, unread"/);
  }
});

test("the phone strip and desktop panel navigate the same numbered session", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/?session=${sessionDate}`);
    const strip = page.getByRole("main").getByRole("region", { name: "Friday's session" });
    const first = strip.getByRole("link", { name: "Board 01, unread" });
    const second = strip.getByRole("link", { name: "Board 02, unread" });
    await expect(strip.getByText("Fri 4 Dec")).toBeVisible();
    await expect(strip.getByText("0 of 2 read")).toBeVisible();
    await expect(first).toHaveAttribute("aria-current", "true");
    await expect(first.getByText("01")).toHaveCSS("background-color", "rgb(242, 85, 61)");
    await expect(first.getByText("01")).toHaveCSS("outline-color", "rgb(20, 22, 26)");
    await expect(first.getByText("01")).toHaveCSS("outline-width", "2px");
    await expect(first.getByText("01")).toHaveCSS("outline-offset", "2px");
    await expect(first.getByText("01")).toHaveCSS("font-size", "12px");
    await expect(first.getByText("01")).toHaveCSS("font-family", /^"JetBrains Mono",/);
    await expectBrowserState(async () => {
      const target = await first.boundingBox();
      const tile = await first.getByText("01").boundingBox();
      assert.ok(target && tile && target.width >= 44 && target.height >= 44);
      assert.deepEqual([tile.width, tile.height], [36, 45]);
    });
    await expect(second.getByText("02")).toHaveCSS("background-color", "rgb(36, 71, 214)");
    await second.click();
    await expect(page.getByRole("article", { name: "Second board" })).toBeInViewport();
    await expect(second).toHaveAttribute("aria-current", "true");
    await expect(page.getByRole("article", { name: "Second board" }).getByRole("img", { name: "Board 02, unread" })).toBeVisible();

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto(`${baseUrl}/?session=${sessionDate}`);
    const panel = page.getByRole("complementary", { name: "Feed details" }).getByRole("region", { name: "Friday's session" });
    const next = panel.getByRole("link", { name: "Next: board 02" });
    await expect(panel.getByRole("heading", { name: "Friday's session" })).toHaveCSS("font-family", /^Besley,/);
    await expect(panel.getByText("01", { exact: true })).toHaveCSS("outline-color", "rgb(242, 243, 245)");
    await expect(panel.getByText("01", { exact: true })).toHaveCSS("width", "31px");
    await expect(next).toBeVisible();
    await next.click();
    await expect(page.getByRole("article", { name: "Second board" })).toBeInViewport();
  }, { viewport: { width: 390, height: 844 }, colorScheme: "light" });
});

test("finishing decks updates the strip, post and Library and closes the session at its real count", async () => {
  await withBrowserPage(async (page) => {
    await page.addInitScript(() => Object.defineProperty(navigator, "webdriver", { value: false }));
    await page.goto(`${baseUrl}/?session=${sessionDate}`);
    const session = page.getByRole("main").getByRole("region", { name: "Friday's session" });
    const first = page.getByRole("article", { name: "First board" });
    const second = page.getByRole("article", { name: "Second board" });

    /** @param {import("playwright").Locator} board @param {string} arxivId */
    async function finish(board, arxivId) {
      const next = board.getByRole("button", { name: "Next slide" });
      await expect(next).toBeVisible();
      const recorded = page.waitForResponse((response) => response.url().endsWith(`/api/telemetry/reading/${arxivId}`)
        && response.request().postDataJSON()?.slide === 8);
      for (let i = 1; i < 8; i++) {
        await next.press("Enter");
        if (i < 7) await expect(board.getByText(`Slide ${i + 1} of 8`, { exact: true })).toBeVisible();
      }
      assert.equal((await recorded).status(), 204);
    }

    await finish(first, firstId);
    await expect(session.getByText("1 of 2 read")).toBeVisible();
    await expect(session.getByText("01", { exact: true })).toHaveCSS("background-color", "rgb(58, 15, 8)");
    await expect(session.getByText("01", { exact: true })).toHaveCSS("color", "rgb(251, 238, 234)");
    await expect(first.getByRole("img", { name: "Board 01, read" })).toBeVisible();
    const history = await page.request.get(`${baseUrl}/api/library/recently-read`);
    assert.ok((await history.json()).items.some((/** @type {{ arxivId: string, finished: boolean }} */ item) =>
      item.arxivId === firstId && item.finished));

    await finish(second, secondId);
    await expect(page.getByRole("heading", { name: "That is the whole session" })).toBeVisible();
    await expect(session.getByText("2 of 2 read")).toBeVisible();
    await expect(session.locator('[aria-current="true"]')).toHaveCount(0);
    await expect(page.getByRole("article")).toHaveCount(0);
    const saved = page.getByRole("region", { name: "Most saved this week" });
    await expect(saved.getByRole("link")).toHaveText([/^\s*First board/, /^\s*Second board/]);
    await expect(page.getByRole("link", { name: "Read this week's most saved" })).toHaveAttribute("href", "#most-saved");

    await page.reload();
    await expect(page.getByRole("heading", { name: "That is the whole session" })).toBeVisible();
    await page.getByRole("link", { name: "Library", exact: true }).click();
    await page.getByRole("tab", { name: "Recently read" }).click();
    const recent = page.getByRole("tabpanel", { name: "Recently read" });
    await expect(recent.getByText("Finished", { exact: true })).toHaveCount(2);
  }, { viewport: { width: 390, height: 844 }, colorScheme: "dark", userAgent: visitorUserAgent });
});

test("the Fresh tab offers the last published weekday session when there are no new papers", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/?tab=fresh`);
    const [guest] = await page.context().cookies();
    const cookie = `${guest.name}=${guest.value}`;
    const history = await fetch(`${baseUrl}/api/telemetry/reading/${firstId}`, {
      method: "POST", headers: { ...visitorWriteHeaders(cookie), "Content-Type": "application/json" },
      body: JSON.stringify({ paperVersion: 2, slide: 8 }),
    });
    assert.equal(history.status, 204);
    await page.reload();
    await expect(page.getByRole("heading", { name: "No session today" })).toBeVisible();
    const preview = page.getByRole("region", { name: "Friday's session · 1 of 2 unread" });
    await expect(preview.getByRole("link", { name: /^Board 01, read:/ }).getByText("01")).toHaveCSS(
      "background-color", "rgb(251, 238, 234)",
    );
    const unread = preview.getByRole("link", { name: /^Board 02, unread:/ });
    await unread.click();
    await expect(page.getByRole("article", { name: "Second board" })).toBeInViewport();
    const strip = page.getByRole("main").getByRole("region", { name: "Friday's session" });
    await expect(strip.getByText("1 of 2 read")).toBeVisible();
  }, { viewport: { width: 390, height: 844 }, colorScheme: "light", javaScriptEnabled: false });
});

test("Flow opened from a board keeps the session order and returns to that session", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/?session=${sessionDate}`);
    const first = page.getByRole("article", { name: "First board" });
    await first.getByRole("button", { name: "More options" }).click();
    await first.getByRole("link", { name: "Open in Flow" }).click();
    await expect(page.getByRole("heading", { name: "First board" })).toBeVisible();
    await page.getByRole("link", { name: "Next paper" }).click();
    await expect(page.getByRole("heading", { name: "Second board" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Next paper" })).toHaveCount(0);
    await page.getByRole("link", { name: "Back to the feed" }).click();
    await expect(page).toHaveURL(`${baseUrl}/?session=${sessionDate}`);
    const panel = page.getByRole("complementary", { name: "Feed details" });
    await expect(panel.getByRole("heading", { name: "Friday's session" })).toBeVisible();
  });
});

test("browsing beyond a session restores the selected tab's all-time ordering", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/?session=${sessionDate}`);
    await page.getByRole("link", { name: "Browse more papers" }).click();
    await expect(page.getByRole("tab", { name: "For you", selected: true })).toBeVisible();
    await expect(page).toHaveURL((url) => url.searchParams.get("window") === "all");
    await expect(page.getByRole("article", { name: "Selective Caching for Repeated Requests" })).toBeVisible();
  });
});
