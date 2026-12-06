import assert from "node:assert/strict";
import { test } from "node:test";
import { baseUrl, expect, expectBrowserState, useLocalApp, visitorUserAgent, withBrowserPage } from "./local-app.js";

useLocalApp();

test("More opens a bottom sheet on a phone and a centred dialog on desktop", async () => {
  await withBrowserPage(async (page) => {
    for (const [width, height] of [[360, 844], [390, 844], [520, 844], [1440, 900]]) {
      const phone = width < 820;
      await page.setViewportSize({ width, height });
      for (const colorScheme of /** @type {const} */ (["light", "dark"])) {
        await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
        await page.goto(baseUrl);
        const more = page.getByRole("button", { name: "More options" }).first();
        await more.press("Enter");
        const sheet = page.getByRole("dialog");
        const close = sheet.getByRole("button", { name: "Close" });
        await expect(sheet).toHaveCSS("background-color", colorScheme === "light" ? "rgb(255, 255, 255)" : "rgb(31, 34, 39)");
        await expect(sheet).toHaveCSS("color", colorScheme === "light" ? "rgb(20, 22, 26)" : "rgb(242, 243, 245)");
        await expect(sheet.getByRole("heading")).toHaveCSS("font-size", "21px");
        await expect(close).toBeFocused();
        await expect(close).toHaveCSS("min-height", "44px");
        await expectBrowserState(async () => {
          const box = await sheet.boundingBox();
          assert.ok(box);
          assert.equal(Math.round(box.width), phone ? width : 440);
          assert.equal(Math.round(box.x * 2 + box.width), width);
          assert.equal(Math.round(phone ? box.y + box.height : box.y * 2 + box.height), height);
          assert.ok(await sheet.evaluate((element) => element.scrollWidth <= element.clientWidth));
        });
        await page.keyboard.press("Shift+Tab");
        await expect(sheet.getByRole("button", { name: "Mute Efficient inference" })).toBeFocused();
        await page.keyboard.press("Tab");
        await expect(close).toBeFocused();
        await page.keyboard.press("Escape");
        await expect(sheet).toBeHidden();
        await expect(more).toBeFocused();
      }
    }
  });
});

test("a Feed comment link opens the thread in a sheet and posting updates its title", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(baseUrl);
    await page.getByRole("link", { name: "0 comments", exact: true }).first().click();
    await expect(page).toHaveURL(`${baseUrl}/p/2612.00001#comments`);
    const sheet = page.getByRole("dialog", { name: "Comments (0)", exact: true });
    await expect(sheet.getByRole("heading")).toBeVisible();
    await expect(sheet.getByRole("button", { name: "Post comment" })).toBeDisabled();
    await sheet.getByRole("textbox", { name: "Comment", exact: true }).fill("How does the cache handle an unfamiliar request?");
    await sheet.getByRole("button", { name: "Post comment" }).click();
    const updated = page.getByRole("dialog", { name: "Comments (1)", exact: true });
    const comment = updated.getByRole("listitem").getByText("How does the cache handle an unfamiliar request?", { exact: true });
    await expect(comment).toHaveCSS("font-size", "14.5px");
    await expect(updated.getByRole("textbox", { name: "Comment", exact: true })).toBeFocused();
    await updated.getByRole("button", { name: "Close" }).click();
    await expect(updated).toBeHidden();
    await expect(page.getByRole("button", { name: "Comments", exact: true })).toBeFocused();
  }, { viewport: { width: 390, height: 844 }, colorScheme: "dark", userAgent: visitorUserAgent });
});

test("Sort and filter shows the active choices and submits them to the Feed", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/?sort=shortest&window=7d`);
    const open = page.getByRole("button", { name: "Sort and filter" });
    await open.click();
    const sheet = page.getByRole("dialog", { name: "Sort and filter" });
    const shortest = sheet.getByRole("radio", { name: "Shortest first" });
    const week = sheet.getByRole("radio", { name: "7 days" });
    await expect(shortest).toBeChecked();
    await expect(week).toBeChecked();
    await expect(sheet.getByText("Shortest first", { exact: true })).toHaveCSS("background-color", "rgb(43, 47, 54)");
    await expect(sheet.getByText("7 days", { exact: true })).toHaveCSS("background-color", "rgb(255, 210, 31)");
    await sheet.getByRole("radio", { name: "All time" }).check();
    await sheet.getByRole("checkbox", { name: "Only papers with code" }).check();
    await sheet.getByRole("button", { name: "Done" }).click();
    await expect(page).toHaveURL((url) => url.searchParams.get("window") === "all"
      && url.searchParams.get("sort") === "shortest" && url.searchParams.get("codeOnly") === "true");
    await open.click();
    await expect(sheet.getByRole("radio", { name: "All time" })).toBeChecked();
    await expect(sheet.getByRole("checkbox", { name: "Only papers with code" })).toBeChecked();
  }, { viewport: { width: 360, height: 844 }, colorScheme: "dark" });
});

test("Undo and Try again are outlined actions on dark toasts and repeat the right write", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(baseUrl);
    const card = page.getByRole("article", { name: "Selective Caching for Repeated Requests" });
    await card.getByRole("button", { name: "More options" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Not interested" }).click();
    const hidden = page.getByRole("status").filter({ hasText: "Paper hidden." });
    const undo = page.getByRole("button", { name: "Undo" });
    await expect(hidden).toHaveCSS("background-color", "rgb(20, 22, 26)");
    await expect(undo).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(undo).toHaveCSS("border-top-style", "solid");
    await expectBrowserState(async () => {
      const box = await hidden.boundingBox();
      assert.ok(box);
      assert.equal(Math.round(844 - box.y - box.height), 78);
    });
    await undo.click();
    await expect(card).toBeVisible();

    await page.emulateMedia({ colorScheme: "dark" });
    const like = card.getByRole("button", { name: "Like", exact: true, pressed: false });
    await expect(like).toBeEnabled();
    await page.context().setOffline(true);
    await like.click();
    const retry = page.getByRole("button", { name: "Try again", exact: true });
    await expect(retry).toBeVisible();
    await expect(page.getByRole("alert").getByText("Could not update your like. Check your connection."))
      .toHaveCSS("color", "rgb(238, 240, 243)");
    await expect(retry).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(retry).toHaveCSS("border-top-style", "solid");
    await page.context().setOffline(false);
    await retry.click();
    await expect(card.getByRole("button", { name: "Like", exact: true, pressed: true })).toBeEnabled();
    await expect(retry).toBeHidden();
  }, { viewport: { width: 390, height: 844 }, colorScheme: "light", userAgent: visitorUserAgent });
});

test("going offline shows a grey status band below the top bar and reconnecting clears it", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(baseUrl);
    await page.context().setOffline(true);
    const band = page.getByRole("status").filter({ hasText: "You're offline. Reconnect to continue." });
    await expect(band).toHaveCSS("background-color", "rgb(225, 228, 234)");
    await expect(band).toHaveCSS("border-bottom-style", "solid");
    await expectBrowserState(async () => {
      const box = await band.boundingBox();
      assert.ok(box);
      assert.equal(Math.round(box.y), 52);
      assert.equal(Math.round(box.width), 390);
    });
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(band).toHaveCSS("background-color", "rgb(43, 47, 54)");
    await page.context().setOffline(false);
    await expect(band).toBeHidden();
  }, { viewport: { width: 390, height: 844 }, colorScheme: "light" });
});

test("an unknown deck address returns a 404 with the address in the explanation and a way back", async () => {
  const path = "/p/2106.0968";
  const response = await fetch(baseUrl + path, { redirect: "manual" });
  assert.equal(response.status, 404);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/);
  await withBrowserPage(async (page) => {
    const loaded = await page.goto(baseUrl + path);
    assert.equal(loaded?.status(), 404);
    const main = page.getByRole("main");
    const heading = main.getByRole("heading", { name: "There is no deck at this address" });
    await expect(heading).toHaveCSS("font-family", /^Besley,/);
    await expect(heading).toHaveCSS("font-size", "30px");
    await expect(main.getByText(`Nothing is published at ${path}.`, { exact: false })).toBeVisible();
    const feed = main.getByRole("link", { name: "Go to the feed" });
    await expect(feed).toHaveCSS("background-color", "rgb(242, 243, 245)");
    await expect(main.getByRole("link", { name: "Search for a paper" })).toHaveAttribute("href", "/explore#paper-search");
    await feed.click();
    await expect(page).toHaveURL(baseUrl + "/");
    await expect(page.getByRole("heading", { name: "Feed", exact: true })).toBeVisible();
  }, { viewport: { width: 390, height: 844 }, colorScheme: "dark" });
});
