import assert from "node:assert/strict";
import { test } from "node:test";
import { baseUrl, expect, expectBrowserState, useLocalApp, visitorUserAgent, withBrowserPage } from "./local-app.js";

useLocalApp();

test("the current Feed tab is yellow and the filter opens at the end of the row", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(baseUrl);
    const tabs = page.getByRole("tablist", { name: "Feed" });
    const selected = tabs.getByRole("tab", { name: "For you", selected: true });
    const filter = page.getByRole("button", { name: "Sort and filter", exact: true });
    const sheet = page.getByRole("dialog", { name: "Sort and filter" });
    const shortest = sheet.getByRole("radio", { name: "Shortest first" });
    await expect(filter).toBeVisible();
    await expect(selected.getByText("For you", { exact: true })).toHaveCSS("background-color", "rgb(255, 210, 31)");
    await expect(tabs.getByRole("tab", { name: "Trending" })).toHaveCSS("color", "rgb(92, 98, 109)");
    await expect(selected).toHaveCSS("font-size", "14.5px");
    await expectBrowserState(async () => {
      const [tabRow, current, control] = await Promise.all([tabs.boundingBox(), selected.boundingBox(), filter.boundingBox()]);
      assert.ok(tabRow && current && control);
      assert.ok(control.x >= tabRow.x + tabRow.width && control.y === current.y);
      assert.ok(control.width >= 44 && control.height >= 44 && current.height >= 44);
    });
    await expect(filter.locator("svg")).toHaveCSS("width", "22px");
    await expect(sheet).toBeHidden();
    await filter.press("Enter");
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole("button", { name: "Close" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(filter).toBeFocused();
    await expect(filter).toHaveCSS("outline-width", "2px");
    await filter.press("Enter");
    await shortest.check();
    await sheet.getByRole("button", { name: "Done" }).click();
    await expect(page).toHaveURL((url) => url.searchParams.get("sort") === "shortest");
    await expect(filter).toHaveAccessibleDescription("Filters active");
    await expect(filter).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(sheet).toBeHidden();
    await filter.click();
    await expect(shortest).toBeChecked();
  }, { viewport: { width: 390, height: 844 }, colorScheme: "light" });
});

test("the paper's affiliation, code and byline sit above a 520 px deck beside the desktop rail", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(baseUrl);
    const card = page.getByRole("article", { name: "Selective Caching for Repeated Requests" });
    const board = card.getByRole("img", { name: "Board 01, unread" });
    const affiliation = card.getByText("Example Lab", { exact: true });
    const byline = card.getByText("The Example Research Group in Efficient inference", { exact: true });
    const code = card.getByRole("link", { name: "Code", exact: true });
    const more = card.getByRole("button", { name: "More options", exact: true });
    const sheetOptions = card.getByRole("dialog", { name: "Selective Caching for Repeated Requests" });
    const sheet = card.getByRole("group", { name: "1 of 8", exact: true });
    await expect(affiliation).toHaveCSS("font-size", "14px");
    await expect(byline).toHaveCSS("font-size", "12.5px");
    await expect(byline).toHaveCSS("color", "rgb(155, 161, 172)");
    await expect(code).toHaveAttribute("href", "https://example.org/cache/code");
    await expect(code.getByText("Code")).toHaveCSS("font-size", "12px");
    await expect(sheet).toHaveCSS("background-color", "rgb(31, 34, 39)");
    await expectBrowserState(async () => {
      const [rail, tile, org, control, slide] = await Promise.all([
        page.getByRole("banner").boundingBox(), board.boundingBox(), affiliation.boundingBox(), more.boundingBox(), sheet.boundingBox(),
      ]);
      assert.ok(rail && tile && org && control && slide);
      assert.deepEqual({ x: slide.x, width: slide.width, height: slide.height }, { x: 424, width: 520, height: 650 });
      assert.ok(rail.x + rail.width < slide.x && tile.x === slide.x);
      assert.deepEqual([tile.width, tile.height, org.x - tile.x - tile.width], [36, 36, 12]);
      assert.ok(control.width >= 44 && control.height >= 44);
      assert.ok(control.y + control.height < slide.y && org.x < control.x);
    });
    await expect(sheetOptions).toBeHidden();
    await more.press("Enter");
    await expect(sheetOptions.getByRole("button", { name: "Not interested" })).toBeVisible();
    await expect(sheetOptions.getByRole("link", { name: "Open in Flow" })).toBeVisible();
    await expect(sheetOptions.getByRole("link", { name: "Open the code" })).toHaveAttribute("href", "https://example.org/cache/code");
    await expect(sheetOptions.getByRole("link", { name: "Read the PDF" })).toHaveAttribute("href", "https://arxiv.org/pdf/2612.00001v2");
  }, { colorScheme: "dark" });
});

test("the phone deck has a single line of named actions with a live counter and Save at the end", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(baseUrl);
    const title = "Selective Caching for Repeated Requests";
    const card = page.getByRole("article", { name: title });
    const slide = card.getByRole("group", { name: "1 of 8", exact: true });
    const like = card.getByRole("button", { name: "Like", exact: true, pressed: false });
    const comments = card.getByRole("link", { name: "Comments", exact: true });
    const share = card.getByRole("button", { name: "Share", exact: true });
    const save = card.getByRole("button", { name: "Save paper", exact: true });
    const counter = card.getByText("1/8", { exact: true }).last();
    await expect(save).toBeEnabled();
    await expect(like).toBeEnabled();
    await expect(comments).toHaveAttribute("href", "/p/2612.00001#comments");
    await expect(card.getByText("1/8", { exact: true }).last()).toHaveCSS("font-family", /^"JetBrains Mono",/);
    await expectBrowserState(async () => {
      const [sheet, first, second, third, last] = await Promise.all(
        [slide, like, comments, share, save].map((element) => element.boundingBox()),
      );
      assert.ok(sheet && first && second && third && last);
      assert.deepEqual({ x: sheet.x, width: sheet.width, height: sheet.height }, { x: 0, width: 390, height: 487.5 });
      assert.ok(first.y >= sheet.y + sheet.height);
      assert.deepEqual([second.y, third.y, last.y], [first.y, first.y, first.y]);
      assert.ok(first.x < second.x && second.x < third.x && third.x < last.x);
      assert.ok(last.x + last.width <= 390 && last.x >= 330);
      for (const action of [first, second, third, last]) assert.ok(action.width >= 44 && action.height >= 44);
    });
    for (const action of [like, comments, share, save]) {
      await expect(action.locator("svg")).toHaveCSS("width", "24px");
      await expect(action.locator("svg")).toHaveCSS("fill", "none");
    }
    await expect(counter).toHaveText("1/8");
    await card.getByRole("button", { name: "Next slide" }).click();
    // A text slide shows its own counter in its frame, so the action row's counter is the last match.
    await expect(card.getByText("2/8", { exact: true }).last()).toBeVisible();
    await save.click();
    const signIn = page.getByRole("dialog", { name: "Sign in to save" });
    await expect(signIn).toBeVisible();
    await expect(signIn.getByText(title, { exact: true })).toBeVisible();
    await expect(signIn.getByText("Saving and downloading need an account, so your library follows you across devices. Reading, liking and commenting stay open to guests.")).toBeVisible();
  }, { viewport: { width: 390, height: 844 }, colorScheme: "light" });
});

test("the caption clamps the summary, expands to the abstract and reflects a double-tap like", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(baseUrl);
    const card = page.getByRole("article", { name: "Selective Caching for Repeated Requests" });
    const summary = card.getByText(/^The Example Research Group A selective cache reduces repeated work/);
    const abstract = card.getByText("We compare selective retention with a cache that retains every result.");
    const comments = card.getByRole("link", { name: "View all 0 comments" });
    const like = card.getByRole("button", { name: "Like", exact: true });
    const count = card.getByText("0 likes", { exact: true });
    const expand = card.locator("summary").filter({ hasText: "more" });
    await expect(summary).toHaveCSS("-webkit-line-clamp", "2");
    await expect(summary).toHaveCSS("font-size", "14px");
    await expect(summary).toHaveCSS("color", "rgb(201, 205, 212)");
    await expect(count).toHaveCSS("font-weight", "600");
    await expect(comments).toHaveAttribute("href", "/p/2612.00001#comments");
    await expect(abstract).toBeHidden();
    await expect(card.getByText("more", { exact: true })).toBeVisible();
    await expand.press("Enter");
    await expect(summary).toHaveCSS("-webkit-line-clamp", "none");
    await expect(abstract).toBeVisible();
    await expect(card.getByText("less", { exact: true })).toBeVisible();
    await expand.press("Enter");
    await expect(summary).toHaveCSS("-webkit-line-clamp", "2");
    await expect(abstract).toBeHidden();

    await expect(like).toBeEnabled();
    const slide = card.getByRole("group", { name: "1 of 8", exact: true });
    await slide.scrollIntoViewIfNeeded();
    const box = await slide.boundingBox();
    assert.ok(box);
    const session = await page.context().newCDPSession(page);
    const point = { x: box.x + box.width - 20, y: box.y + 20 };
    let time = Date.now() / 1_000;
    for (let tap = 0; tap < 2; tap++) {
      await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point], timestamp: time });
      await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [], timestamp: time + 0.05 });
      time += 0.12;
    }
    await expect(like).toHaveAttribute("aria-pressed", "true");
    await expect(like.locator("svg")).toHaveCSS("fill", "rgb(255, 107, 120)");
    await expect(card.getByText("1 like", { exact: true })).toBeVisible();
    await expect(like).toBeEnabled();
    await page.reload();
    await expect(like).toHaveAttribute("aria-pressed", "true");
    await expect(card.getByText("1 like", { exact: true })).toBeVisible();
  }, { viewport: { width: 390, height: 844 }, colorScheme: "dark", hasTouch: true, userAgent: visitorUserAgent });
});
