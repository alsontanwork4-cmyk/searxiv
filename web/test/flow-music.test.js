import assert from "node:assert/strict";
import { test } from "node:test";
import { baseUrl, expect, useLocalApp, withBrowserPage } from "./local-app.js";

useLocalApp();

test("Flow is silent until the reader turns on ambient music and lets them turn it off again", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/flow?id=2612.00001`);
    const play = page.getByRole("button", { name: "Play ambient music" });
    const pause = page.getByRole("button", { name: "Pause ambient music" });
    const audio = page.locator("audio");
    await expect(play).toBeEnabled();
    await expect(audio).toHaveJSProperty("paused", true);

    await play.evaluate((button) => /** @type {HTMLButtonElement} */ (button).click());
    await expect(play).toBeVisible();
    await expect(audio).toHaveJSProperty("paused", true);

    await play.click();
    await expect(pause).toBeVisible();
    await expect(audio).toHaveJSProperty("paused", false);
    await expect.poll(() => audio.evaluate((media) => /** @type {HTMLAudioElement} */ (media).currentTime))
      .toBeGreaterThan(0);

    await pause.click();
    await expect(play).toBeVisible();
    await expect(audio).toHaveJSProperty("paused", true);
  });
});

test("Flow remembers the reader's music choice across visits without starting playback", async () => {
  await withBrowserPage(async (page) => {
    const address = `${baseUrl}/flow?id=2612.00001`;
    await page.goto(address);
    await page.getByRole("button", { name: "Play ambient music" }).click();
    await expect(page.getByRole("button", { name: "Pause ambient music" })).toBeVisible();

    const revisit = await page.context().newPage();
    await revisit.goto(address);
    const resume = revisit.getByRole("button", { name: "Resume ambient music" });
    const pause = revisit.getByRole("button", { name: "Pause ambient music" });
    const audio = revisit.locator("audio");
    await expect(resume).toBeEnabled();
    await expect(audio).toHaveJSProperty("paused", true);
    await resume.click();
    await expect(pause).toBeVisible();
    await pause.click();
    await expect(revisit.getByRole("button", { name: "Play ambient music" })).toBeVisible();

    await revisit.reload();
    await expect(revisit.getByRole("button", { name: "Play ambient music" })).toBeEnabled();
    await expect(audio).toHaveJSProperty("paused", true);
  });
});

test("hiding the Flow tab pauses music until the reader taps to resume", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/flow?id=2612.00001`);
    await page.getByRole("button", { name: "Play ambient music" }).click();
    const pause = page.getByRole("button", { name: "Pause ambient music" });
    const resume = page.getByRole("button", { name: "Resume ambient music" });
    const audio = page.locator("audio");
    await expect(pause).toBeVisible();

    // The headless Chromium shell keeps its tabs visible when another tab is opened.
    /** @param {"hidden" | "visible"} state */
    const changeVisibility = (state) => page.evaluate((visibilityState) => {
      Object.defineProperties(document, {
        visibilityState: { configurable: true, value: visibilityState },
        hidden: { configurable: true, value: visibilityState === "hidden" },
      });
      document.dispatchEvent(new globalThis.Event("visibilitychange"));
    }, state);

    await changeVisibility("hidden");
    await expect(audio).toHaveJSProperty("paused", true);
    await changeVisibility("visible");
    await expect(resume).toBeEnabled();
    await expect(audio).toHaveJSProperty("paused", true);

    await resume.click();
    await expect(pause).toBeVisible();
    await expect(audio).toHaveJSProperty("paused", false);
  });
});

test("leaving Flow pauses the music before the page is released", async () => {
  await withBrowserPage(async (page) => {
    await page.goto(`${baseUrl}/flow?id=2612.00001`);
    await page.getByRole("button", { name: "Play ambient music" }).click();
    await expect(page.getByRole("button", { name: "Pause ambient music" })).toBeVisible();
    const audio = page.locator("audio");
    await expect(audio).toHaveJSProperty("paused", false);

    await audio.evaluate((element) => {
      const media = /** @type {HTMLAudioElement} */ (element);
      globalThis.addEventListener("pagehide", () => {
        globalThis.sessionStorage.setItem("playback-on-exit", media.paused ? "paused" : "playing");
      }, { once: true });
    });
    await page.getByRole("link", { name: "Back to the feed" }).click();
    await expect(page.getByRole("heading", { name: "Feed", exact: true })).toBeVisible();
    await expect.poll(() => page.evaluate(() => globalThis.sessionStorage.getItem("playback-on-exit")))
      .toBe("paused");

    await page.goBack();
    await expect(page.getByRole("button", { name: "Resume ambient music" })).toBeEnabled();
    await expect(audio).toHaveJSProperty("paused", true);
  });
});

test("Flow points out the music control on the reader's first visit only", async () => {
  await withBrowserPage(async (page) => {
    const address = `${baseUrl}/flow?id=2612.00001`;
    const hintText = "Use the music button to turn sound on.";
    await page.goto(address);
    const hint = page.getByText(hintText, { exact: true });
    const play = page.getByRole("button", { name: "Play ambient music" });
    await expect(hint).toBeVisible();
    await expect(play).toHaveAccessibleDescription(hintText);

    const laterVisit = await page.context().newPage();
    await laterVisit.goto(address);
    await expect(laterVisit.getByRole("button", { name: "Play ambient music" })).toBeEnabled();
    await expect(laterVisit.getByText(hintText, { exact: true })).toBeHidden();

    await page.bringToFront();
    await play.click();
    await expect(hint).toBeHidden();
  });
});

test("the running app serves the Flow music and its licence", async () => {
  const [track, licence] = await Promise.all([
    fetch(`${baseUrl}/flow-ambient.mp3`),
    fetch(`${baseUrl}/flow-ambient.licence.txt`),
  ]);
  assert.equal(licence.status, 200);
  assert.match(licence.headers.get("content-type") ?? "", /^text\/plain\b/);
  assert.match(await licence.text(), /permission to copy, serve, and play this recording/i);
  assert.equal(track.status, 200);
  assert.match(track.headers.get("content-type") ?? "", /^audio\/mpeg\b/);
  assert.ok((await track.arrayBuffer()).byteLength > 0);
});
