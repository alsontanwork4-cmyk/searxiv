import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { test } from "node:test";
import { URL } from "node:url";
import { baseUrl, expect, useLocalApp, visitorUserAgent, withBrowserPage } from "./local-app.js";

const restartLocalApp = useLocalApp({ seed: seedDecks });

/** @param {string} directory */
function seedDecks(directory) {
  const fixtures = `WITH RECURSIVE papers_to_add(n) AS (
    SELECT 2 UNION ALL SELECT n + 1 FROM papers_to_add WHERE n < 13
  ), fixtures(id, state) AS (
    SELECT printf('2612.%05d', n), CASE n WHEN 12 THEN 'in_review' WHEN 13 THEN 'unpublished'
      ELSE 'published' END FROM papers_to_add
  )`;
  runFixtureSql(directory, `
    ${fixtures}
    INSERT INTO papers (arxiv_id, title) SELECT id, 'Paper ' || id FROM fixtures;

    ${fixtures}
    INSERT INTO decks (arxiv_id, paper_version, content, state, evidence, cost_usd_micros)
    SELECT id, 1, json_set(seed.content, '$.arxivId', id, '$.paperVersion', 1, '$.slides[0].date', '2026-11-30',
      '$.slides[0].headline', 'Deck ' || id, '$.slides[0].originalTitle', 'Paper ' || id), fixtures.state, '[]', 0
    FROM fixtures CROSS JOIN decks AS seed WHERE seed.arxiv_id = '2612.00001';
  `);
}

/** @param {string} directory @param {string} sql */
function runFixtureSql(directory, sql) {
  execFileSync(process.execPath, [
    "node_modules/wrangler/bin/wrangler.js", "d1", "execute", "DB", "--config", "web/wrangler.jsonc",
    "--local", "--persist-to", directory, "--command", sql,
  ], {
    env: { ...process.env, WRANGLER_LOG_PATH: join(directory, "fixtures.log"), WRANGLER_SEND_METRICS: "false" },
  });
}

test("Chromium can install searxiv with its name and home screen icons", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(baseUrl);
    await expect(page.locator('link[rel="manifest"]')).toBeAttached();
    const browser = await page.context().newCDPSession(page);
    const { url, errors } = await browser.send("Page.getAppManifest");
    assert.equal(url, `${baseUrl}/manifest.webmanifest`);
    assert.deepEqual(errors, []);
    const response = await fetch(url);
    assert.match(response.headers.get("content-type") ?? "", /application\/manifest\+json/);
    const manifest = await response.json();
    assert.equal(manifest.name, "searxiv");
    assert.equal(manifest.short_name, "searxiv");
    assert.equal(manifest.start_url, "/");
    assert.equal(manifest.display, "standalone");
    for (const size of [192, 512]) {
      const icon = manifest.icons.find((/** @type {{sizes: string}} */ item) => item.sizes === `${size}x${size}`);
      assert.ok(icon);
      const image = await fetch(new URL(icon.src, baseUrl));
      assert.equal(image.status, 200);
      assert.match(image.headers.get("content-type") ?? "", /image\/png/);
      const png = Buffer.from(await image.arrayBuffer());
      assert.equal(png.readUInt32BE(16), size);
      assert.equal(png.readUInt32BE(20), size);
    }
    await page.waitForFunction(async () => Boolean((await navigator.serviceWorker.ready).active));
    const { installabilityErrors } = await browser.send("Page.getInstallabilityErrors");
    assert.deepEqual(installabilityErrors, []);
  });
});

test("a reader can reopen a recent deck from the offline home page and zoom its figure", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/p/2612.00001`);
    await expect(page.getByRole("status").getByText("Available offline")).toBeVisible();

    await page.context().setOffline(true);
    const home = await page.goto(baseUrl);
    assert.ok(home?.fromServiceWorker());
    await expect(page.getByRole("heading", { name: "Recent decks" })).toBeVisible();
    await page.getByRole("link", { name: "Selective Caching for Repeated Requests" }).click();
    await expect(page).toHaveURL(`${baseUrl}/p/2612.00001`);
    const cover = page.getByRole("group", { name: "1 of 8", exact: true });
    await expect(cover.getByRole("heading", { name: "Selective Caching for Repeated Requests" })).toBeVisible();
    const coverImage = cover.getByRole("img", { name: "A request checks the cache before it returns a result" });
    await expect(coverImage).toBeVisible();
    await coverImage.evaluate((image) => (/** @type {HTMLImageElement} */ (image)).decode());
    await expect(cover).toHaveCSS("aspect-ratio", "4 / 5");
    const next = page.getByRole("button", { name: "Next slide" });
    await next.click();
    await next.click();

    const figure = page.getByRole("figure");
    await expect(figure.getByText("The cache is checked before the model runs.")).toBeVisible();
    const image = figure.getByRole("img", { name: "Figure 1" });
    await expect(image).toBeVisible();
    await image
      .evaluate((image) => (/** @type {HTMLImageElement} */ (image)).decode());
    await figure.getByRole("button", { name: "Zoom figure" }).click();
    const zoom = page.getByRole("dialog", { name: "Figure 1 enlarged" });
    const enlarged = zoom.getByRole("img", { name: "Figure 1" });
    await expect(enlarged).toBeVisible();
    await enlarged
      .evaluate((image) => (/** @type {HTMLImageElement} */ (image)).decode());

    const reloaded = await page.reload();
    assert.ok(reloaded?.fromServiceWorker());
    await expect(page.getByText("Slide 1 of 8", { exact: true })).toBeVisible();
  });
});

test("a slide link reopens at the requested slide of a recent deck offline", async () => {
  await withBrowserPage(async (page) => {
    const paper = `${baseUrl}/p/2612.00001`;
    await page.goto(`${paper}/6`);
    await expect(page.getByRole("status").getByText("Available offline")).toBeVisible();

    await page.context().setOffline(true);
    await page.reload();
    await expect(page.getByRole("heading", { name: "Latency on repeated requests" })).toBeVisible();
    await expect(page.getByText("Slide 6 of 8", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Previous slide" }).click();
    await expect(page.getByRole("heading", { name: "Score each result" })).toBeVisible();

    const unavailable = await page.goto(`${paper}/9`);
    assert.equal(unavailable?.status(), 503);
    await expect(page.getByText("This page needs a connection. Reconnect and try again.")).toBeVisible();
  });
});

test("offline Settings and paper links explain when an action needs a connection", async () => {
  await withBrowserPage(async (page) => {
    const paper = `${baseUrl}/p/2612.00001`;
    await page.goto(paper);
    await expect(page.getByRole("status").getByText("Available offline")).toBeVisible();

    await page.getByRole("link", { name: "Settings" }).click();
    const displayName = page.getByRole("textbox", { name: "Display name" });
    await displayName.fill("Offline edit");
    await page.context().setOffline(true);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("status").getByText("You're offline. Reconnect to continue.")).toBeVisible();
    await expect(displayName).toHaveValue("Offline edit");

    await page.goto(paper);
    await page.getByRole("link", { name: "arXiv:2612.00001" }).press("Enter");
    await expect(page.getByRole("status").getByText("You're offline. Reconnect to continue.")).toBeVisible();
    await expect(page).toHaveURL(paper);
    await page.getByRole("link", { name: "Settings" }).click();
    await expect(page.getByText("This page needs a connection. Reconnect and try again.")).toBeVisible();
    await expect(displayName).toHaveCount(0);

    await page.context().setOffline(false);
    await page.reload();
    await expect(displayName).toBeVisible();
    await expect(displayName).not.toHaveValue("Offline edit");
  });
});

test("liking from an open paper page explains the connection loss and can be retried", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/p/2612.00001`);
    const like = page.getByRole("button", { name: "Like", pressed: false, disabled: false });
    await expect(like).toBeVisible();
    await page.context().setOffline(true);
    await like.click();
    await expect(page.getByRole("alert").getByText("Could not update your like. Check your connection.")).toBeVisible();
    await expect(like).toBeVisible();
    await expect(page.getByText("0 likes", { exact: true })).toBeVisible();

    await page.context().setOffline(false);
    await like.click();
    const unlike = page.getByRole("button", { name: "Like", pressed: true, disabled: false });
    await expect(unlike).toBeVisible();
    await expect(page.getByText("1 like", { exact: true })).toBeVisible();
    await unlike.click();
    await expect(like).toBeVisible();
    await expect(page.getByText("0 likes", { exact: true })).toBeVisible();
  }, { userAgent: visitorUserAgent });
});

test("a deck read in the Feed is available offline and loading more papers explains the connection loss", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(baseUrl);
    const viewed = page.getByRole("article", { name: "Selective Caching for Repeated Requests" });
    await viewed.getByRole("group", { name: "1 of 8" }).scrollIntoViewIfNeeded();
    await expect(viewed.getByRole("status").getByText("Available offline")).toBeVisible();
    await page.context().setOffline(true);
    await page.keyboard.press("End");
    await expect(page.getByRole("status").getByText("You're offline. Reconnect to try again.")).toBeVisible();

    await page.goto(baseUrl);
    await expect(page.getByRole("link", { name: "Selective Caching for Repeated Requests" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Paper 2612.00002" })).toHaveCount(0);
  }, { viewport: { width: 375, height: 667 } });
});

test("only the ten most recently viewed decks remain available offline", async () => {
  await withBrowserPage(async (page) => {
    /** @param {string} id */
    const view = async (id) => {
      await page.goto(`${baseUrl}/p/2612.${id}`);
      await expect(page.getByRole("status").getByText("Available offline")).toBeVisible();
    };
    for (let n = 1; n <= 10; n++) await view(String(n).padStart(5, "0"));
    await view("00001");
    await view("00011");

    await page.context().setOffline(true);
    await page.goto(baseUrl);
    const recent = page.getByRole("list").getByRole("link");
    await expect(recent.nth(9)).toBeVisible();
    await expect(recent).toHaveCount(10);
    await expect.poll(async () => (await recent.allTextContents()).slice(0, 2)).toEqual([
      "Paper 2612.00011", "Selective Caching for Repeated Requests",
    ]);
    await expect(page.getByRole("link", { name: "Paper 2612.00002" })).toHaveCount(0);
    await page.goto(`${baseUrl}/p/2612.00002`);
    await expect(page.getByText("This page needs a connection. Reconnect and try again.")).toBeVisible();
  });
});

test("the public offline deck is independent of the guest and excludes unpublished decks", async () => {
  const profile = await fetch(`${baseUrl}/api/me`);
  const guest = await profile.json();
  const guestCookie = profile.headers.getSetCookie()[0].split(";")[0];
  const personalized = { headers: { cookie: `${guestCookie}; theme=dark` } };
  const paper = await fetch(`${baseUrl}/p/2612.00001`, personalized);
  assert.match(paper.headers.get("cache-control") ?? "", /private, no-store/);
  assert.match(await paper.text(), /data-theme="dark"/);

  const url = `${baseUrl}/offline/decks/2612.00001`;
  const publicDeck = await fetch(url, personalized);
  assert.equal(publicDeck.status, 200);
  assert.match(publicDeck.headers.get("cache-control") ?? "", /\bpublic\b/);
  assert.deepEqual(publicDeck.headers.getSetCookie(), []);
  const snapshot = await publicDeck.text();
  assert.equal(snapshot, await (await fetch(url)).text());
  assert.match(snapshot, /data-theme="system"/);
  assert.ok(!snapshot.includes(guest.id) && !snapshot.includes(guest.displayName));

  for (const id of ["2612.00012", "2612.00013"]) {
    const unavailable = await fetch(`${baseUrl}/offline/decks/${id}`, personalized);
    assert.equal(unavailable.status, 404);
    assert.equal(unavailable.headers.get("cache-control"), "no-store");
    assert.deepEqual(unavailable.headers.getSetCookie(), []);
  }
});

test("a previously loaded guest profile stays unavailable offline", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/settings`);
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    const displayName = page.getByRole("textbox", { name: "Display name" });
    await displayName.fill("Private profile fixture");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("status").getByText("Settings saved.")).toBeVisible();
    assert.equal(await page.evaluate(async () => (await (await fetch("/api/me")).json()).displayName),
      "Private profile fixture");
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));

    await page.context().setOffline(true);
    const fallback = await page.reload();
    assert.equal(fallback?.status(), 503);
    await expect(page.getByRole("heading", { name: "You're offline" })).toBeVisible();
    await expect(displayName).toHaveCount(0);
    assert.doesNotMatch(await page.content(), /Private profile fixture/);
    assert.equal(await page.evaluate(() => fetch("/api/me").then(() => true, () => false)), false);
  });
});

test("an offline deck keeps the public like count while the guest's like and Library stay private", async () => {
  await withBrowserPage(async (page) => {
    const paper = `${baseUrl}/p/2612.00001`;
    const like = page.getByRole("button", { name: "Like", pressed: false, disabled: false });
    const unlike = page.getByRole("button", { name: "Like", pressed: true, disabled: false });
    await page.goto(paper);
    await like.click();
    await expect(unlike).toBeVisible();

    await page.getByRole("link", { name: "Library" }).click();
    await page.getByRole("link", { name: "Selective Caching for Repeated Requests" }).click();
    await expect(page).toHaveURL(paper);
    await expect(unlike).toBeVisible();
    await expect(page.getByRole("status").getByText("Available offline")).toBeVisible();

    await page.context().setOffline(true);
    await page.reload();
    await expect(page.getByRole("alert").getByText("You're offline. Reconnect to continue.")).toBeVisible();
    await expect(page.getByText("1 like", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Like", disabled: true })).toBeVisible();
    await expect(page.locator('button[aria-pressed]')).toHaveCount(0);
    assert.equal(await page.evaluate(() => fetch("/api/reactions/likes?paper=2612.00001")
      .then(() => true, () => false)), false);

    await page.getByRole("link", { name: "Library" }).click();
    await expect(page.getByText("This page needs a connection. Reconnect and try again.")).toBeVisible();
    await expect(page.getByRole("tab", { name: "Liked", exact: true })).toHaveCount(0);

    await page.getByRole("link", { name: "Selective Caching for Repeated Requests" }).click();
    await expect(page.getByRole("alert").getByText("You're offline. Reconnect to continue.")).toBeVisible();
    await page.context().setOffline(false);
    await unlike.click();
    await expect(like).toBeVisible();
    await expect(page.getByText("0 likes", { exact: true })).toBeVisible();
  }, { userAgent: visitorUserAgent });
});

test("the next release refreshes recent decks and drops a deck that is no longer public", async () => {
  await withBrowserPage(async (page) => {
    const paper = `${baseUrl}/p/2612.00001`;
    const withdrawn = `${baseUrl}/p/2612.00002`;
    for (const url of [paper, withdrawn]) {
      await page.goto(url);
      await expect(page.getByRole("status").getByText("Available offline")).toBeVisible();
    }
    const before = await (await fetch(`${baseUrl}/service-worker.js`)).text();

    await restartLocalApp((directory) => runFixtureSql(directory, `
      UPDATE decks SET state = 'unpublished' WHERE arxiv_id = '2612.00002';
      UPDATE decks SET content = json_set(content, '$.summary', 'A revised cache takeaway.')
        WHERE arxiv_id = '2612.00001';
    `));
    const after = await (await fetch(`${baseUrl}/service-worker.js`)).text();
    assert.notEqual(after, before, "the browser should detect a new service worker for the new release");
    assert.match(await (await fetch(paper)).text(), /A revised cache takeaway\./);

    const context = page.context();
    const updated = await context.newPage();
    const browser = await context.newCDPSession(updated);
    let waitingVersion = "";
    let activated = false;
    browser.on("ServiceWorker.workerVersionUpdated", ({ versions }) => {
      for (const version of versions) {
        if (version.scriptURL !== `${baseUrl}/service-worker.js`) continue;
        if (version.status === "installed") waitingVersion = version.versionId;
        if (version.status === "activated" && waitingVersion === version.versionId) {
          activated = true;
        }
      }
    });
    await browser.send("ServiceWorker.enable");
    await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      await registration.update();
    });
    await page.waitForFunction(async () => Boolean((await navigator.serviceWorker.getRegistration())?.waiting));

    await page.close();
    await expect.poll(() => activated, "the new worker should activate when the previous tab closes").toBe(true);
    await context.setOffline(true);
    await updated.goto(baseUrl);
    await updated.getByRole("link", { name: "Selective Caching for Repeated Requests" }).click();
    await expect(updated.getByRole("group", { name: "1 of 8" }).getByText("A revised cache takeaway.", { exact: true })).toBeVisible();
    await updated.goto(withdrawn);
    await expect(updated.getByText("This page needs a connection. Reconnect and try again.")).toBeVisible();
    await expect(updated.getByRole("link", { name: "Paper 2612.00002" })).toHaveCount(0);
  });
});
