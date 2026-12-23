import assert from "node:assert/strict";
import { test } from "node:test";
import { shortAuthors } from "../post-text.js";
import { baseUrl, expect, useLocalApp, withBrowserPage } from "./local-app.js";

useLocalApp();

const moving = { reducedMotion: /** @type {const} */ ("no-preference") };
const phone = { ...moving, hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } };

/** Slide geometry relative to the stage, read in one step while a finger is still down.
 * @param {import("playwright").Page} page */
function slideOffsets(page) {
  return page.evaluate(() => {
    const stage = document.querySelector("[data-deck-stage]");
    if (!stage) throw new Error("The deck has no stage.");
    const left = stage.getBoundingClientRect().left;
    return [...stage.querySelectorAll("[data-slide]")]
      .filter((slide) => slide.getClientRects().length)
      .map((slide) => ({ label: slide.getAttribute("aria-label"), x: Math.round(slide.getBoundingClientRect().left - left) }));
  });
}

/** @param {import("playwright").Page} page */
async function touchscreen(page) {
  await page.goto(`${baseUrl}/p/2612.00001`);
  await expect(page.getByRole("button", { name: "Next slide" })).toBeVisible();
  const client = await page.context().newCDPSession(page);
  const frame = await page.getByRole("group", { name: "1 of 8" }).boundingBox();
  assert.ok(frame);
  const y = Math.round(frame.y + 200);
  return {
    /** @param {number} x */
    down: (x) => client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] }),
    /** @param {number} x */
    move: (x) => client.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y }] }),
    up: () => client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }),
  };
}

test("a slide stays under the finger and brings its neighbour with it", async () => {
  await withBrowserPage(async (page) => {
    const finger = await touchscreen(page);
    await finger.down(320);
    await finger.move(300);
    await finger.move(180);
    // The first six pixels decide whether the finger is swiping or scrolling.
    await expect.poll(() => slideOffsets(page)).toEqual([{ label: "1 of 8", x: -134 }, { label: "2 of 8", x: 256 }]);
    await finger.up();
    await expect(page.getByRole("group", { name: "2 of 8" })).toBeVisible();
    await expect.poll(() => slideOffsets(page)).toEqual([{ label: "2 of 8", x: 0 }]);
  }, phone);
});

test("a hesitant drag returns to the same slide, and the first slide resists being pulled back", async () => {
  await withBrowserPage(async (page) => {
    const finger = await touchscreen(page);
    await finger.down(300);
    await finger.move(285);
    await finger.move(265);
    await page.waitForTimeout(200);
    await finger.move(264);
    await finger.up();
    await expect.poll(() => slideOffsets(page)).toEqual([{ label: "1 of 8", x: 0 }]);

    await finger.down(100);
    await finger.move(120);
    await finger.move(300);
    const [edge] = await slideOffsets(page);
    assert.ok(edge.x > 0 && edge.x < 100, `the first slide moved ${edge.x}px for a 200px pull`);
    await finger.up();
    await expect.poll(() => slideOffsets(page)).toEqual([{ label: "1 of 8", x: 0 }]);
  }, phone);
});

test("desktop readers can use visible arrows, drag a figure, or swipe a trackpad", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/`);
    const deck = page.locator("[data-carousel]").first();
    const figure = deck.locator(".cover-figure img");
    await figure.scrollIntoViewIfNeeded();
    const next = deck.getByRole("button", { name: "Next slide" });
    await expect(next).toBeVisible();
    await expect(next).toHaveCSS("opacity", "1");
    const stage = await deck.locator("[data-deck-stage]").boundingBox();
    const arrow = await next.boundingBox();
    assert.ok(stage && arrow && arrow.x >= stage.x + stage.width, "the next arrow sits beside the slide");

    const frame = await figure.boundingBox();
    assert.ok(frame);
    await page.mouse.move(frame.x + 260, frame.y + 60);
    await page.mouse.down();
    await page.mouse.move(frame.x + 150, frame.y + 60, { steps: 4 });
    await page.mouse.move(frame.x + 20, frame.y + 60, { steps: 4 });
    await page.mouse.up();
    await expect(deck.getByRole("group", { name: "2 of 8" })).toBeVisible();

    // One flick arrives as a burst of wheel events and moves one slide.
    for (const deltaX of [12, 40, 60, 44, 30, 18, 9, 4, 2]) await page.mouse.wheel(deltaX, 0);
    await expect(deck.getByRole("group", { name: "3 of 8" })).toBeVisible();
    await page.waitForTimeout(400);
    await expect(deck.getByRole("group", { name: "3 of 8" })).toBeVisible();
  }, { ...moving, viewport: { width: 1440, height: 1000 } });
});

test("slides travel when they change, unless the reader prefers reduced motion", async () => {
  await withBrowserPage(async (page) => {
    for (const [reducedMotion, moves] of /** @type {["reduce" | "no-preference", boolean][]} */ ([["reduce", false], ["no-preference", true]])) {
      await page.emulateMedia({ reducedMotion });
      await page.goto(`${baseUrl}/p/2612.00001`);
      await expect(page.getByRole("button", { name: "Next slide" })).toBeVisible();
      const animations = await page.evaluate(() => {
        document.querySelector("button[data-next-slide]")?.dispatchEvent(new globalThis.MouseEvent("click", { bubbles: true }));
        return document.querySelector("[data-deck-stage]")?.getAnimations({ subtree: true }).length ?? 0;
      });
      assert.equal(animations > 0, moves, reducedMotion);
      await expect.poll(() => slideOffsets(page)).toEqual([{ label: "2 of 8", x: 0 }]);
    }
  });
});

test("a sheet can be closed and reopened while it is still moving", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/p/2612.00001`);
    const share = page.getByRole("button", { name: "Share", exact: true });
    const sheet = page.getByRole("dialog", { name: "Share" });
    for (let round = 0; round < 2; round++) {
      await share.press("Enter");
      await expect(sheet).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(share).toBeFocused();
    }
    await expect(sheet).toHaveCount(0);
  }, phone);
});

test("a phone reader can pull a sheet down to close it", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/p/2612.00001`);
    await page.getByRole("button", { name: "Share", exact: true }).press("Enter");
    const sheet = page.getByRole("dialog", { name: "Share" });
    const client = await page.context().newCDPSession(page);
    /** @param {number} distance */
    async function pull(distance) {
      await sheet.evaluate((element) => Promise.all(element.getAnimations().map(({ finished }) => finished)));
      const heading = await sheet.getByRole("heading", { name: "Share" }).boundingBox();
      assert.ok(heading);
      const x = heading.x + 20;
      const y = heading.y + 10;
      await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
      await client.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y + distance }] });
      await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    }
    await pull(40);
    await expect(sheet).toBeVisible();
    await pull(160);
    await expect(sheet).toHaveCount(0);
  }, phone);
});

test("a long author list stays short until the reader asks for it", () => {
  assert.equal(shortAuthors("Ada Lovelace, Alan Turing, Grace Hopper, Mary Jackson"), "Ada Lovelace, Alan Turing, Grace Hopper, Mary Jackson");
  assert.equal(shortAuthors("A, B, C, D, E"), "A, B, C and 2 more");
});
