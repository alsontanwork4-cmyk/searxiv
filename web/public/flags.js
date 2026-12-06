import { openSheet } from "./reader-sheets.js";
import { submitGuestWrite } from "./write-feedback.js";

document.addEventListener("click", (event) => {
  const trigger = event.target instanceof globalThis.Element && event.target.closest("button[data-flag-trigger]");
  if (!(trigger instanceof globalThis.HTMLButtonElement) || !trigger.dataset.flagTrigger) return;
  const sheet = document.getElementById(trigger.dataset.flagTrigger);
  const deck = sheet?.closest("[data-carousel]");
  const progress = deck?.querySelector("progress");
  const form = sheet?.querySelector("form[data-flag-form]");
  const slide = form?.querySelector("[data-flag-slide]");
  if (!progress || !(form instanceof globalThis.HTMLFormElement) || !slide) return;

  if (!form.querySelector("button")?.disabled) {
    form.reset();
    form.dataset.slideIndex = String(progress.value);
    form.dataset.paperVersion = deck?.getAttribute("data-paper-version") ?? "";
    slide.textContent = `Slide ${progress.value} of ${progress.max}`;
    form.querySelectorAll("[role=alert], [role=status]").forEach((message) => { message.textContent = ""; });
  }
  const menu = trigger.closest("dialog");
  menu?.close();
  const opener = menu ? document.activeElement : trigger;
  openSheet(trigger.dataset.flagTrigger, opener instanceof globalThis.HTMLElement ? opener : null);
});

document.addEventListener("submit", async (event) => {
  const form = event.target;
  if (!(form instanceof globalThis.HTMLFormElement) || !form.matches("[data-flag-form]")) return;
  event.preventDefault();
  const button = form.querySelector("button");
  const alert = form.querySelector("[role=alert]");
  const status = form.querySelector("[role=status]");
  if (!button || button.disabled || !alert || !status) return;

  const fields = new globalThis.FormData(form);
  button.disabled = true;
  status.textContent = "";
  const saved = await submitGuestWrite(form.action, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      paperVersion: Number(form.dataset.paperVersion),
      slideIndex: Number(form.dataset.slideIndex),
      reason: fields.get("reason"),
      note: fields.get("note"),
    }),
  }, alert, "Could not send your flag. Try again.", async () => true);
  if (saved) {
    form.reset();
    status.textContent = "Flag sent.";
  }
  button.disabled = false;
});

document.documentElement.dataset.flagsReady = "";
