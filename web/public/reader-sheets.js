/** @param {string} id @param {HTMLElement | null} [trigger] */
export function openSheet(id, trigger) {
  const sheet = document.getElementById(id);
  if (!(sheet instanceof globalThis.HTMLDialogElement) || sheet.open) return;
  trigger?.focus({ preventScroll: true });
  sheet.showModal();
}

document.addEventListener("click", (event) => {
  const trigger = event.target instanceof globalThis.Element && event.target.closest("button[data-show-sheet]");
  if (trigger instanceof globalThis.HTMLButtonElement && trigger.dataset.showSheet) {
    openSheet(trigger.dataset.showSheet, trigger);
  }
});

/** On a phone the sheet hangs from its handle: pull it down to put it away. */
document.addEventListener("pointerdown", (event) => {
  const target = event.target instanceof globalThis.Element ? event.target : null;
  const sheet = target?.closest("dialog.reader-sheet[open]");
  if (!(sheet instanceof globalThis.HTMLDialogElement) || !event.isPrimary || event.pointerType === "mouse") return;
  if (target !== sheet && (!target?.closest(".sheet-head") || target.closest("button, a"))) return;
  if (globalThis.matchMedia("(min-width: 820px)").matches) return;
  // A tap on the backdrop also targets the dialog, but lands outside its box.
  if (event.clientY < sheet.getBoundingClientRect().top) return;

  const start = event.clientY;
  let pulled = 0;
  sheet.setPointerCapture(event.pointerId);
  const move = (/** @type {PointerEvent} */ { clientY }) => {
    pulled = Math.max(0, clientY - start);
    sheet.style.transition = "none";
    sheet.style.translate = `0 ${pulled}px`;
  };
  const drop = (/** @type {PointerEvent} */ { type, clientY }) => {
    if (type === "pointerup") pulled = clientY - start;
    sheet.removeEventListener("pointermove", move);
    sheet.removeEventListener("pointerup", drop);
    sheet.removeEventListener("pointercancel", drop);
    sheet.style.transition = "";
    sheet.style.translate = "";
    if (type === "pointerup" && pulled > 90) sheet.close();
  };
  sheet.addEventListener("pointermove", move);
  sheet.addEventListener("pointerup", drop);
  sheet.addEventListener("pointercancel", drop);
});

document.addEventListener("keydown", (event) => {
  if (event.defaultPrevented || event.key !== "Tab") return;
  const sheet = document.activeElement?.closest(".reader-sheet:modal");
  if (!sheet) return;
  const stops = [...sheet.querySelectorAll("button, a[href], input, select, textarea, summary, [tabindex]")]
    .filter((element) => element instanceof globalThis.HTMLElement)
    .filter((element) => (element.tabIndex >= 0 || element.matches("summary"))
      && !element.matches(":disabled, input[type=radio]:not(:checked)")
      && globalThis.getComputedStyle(element).visibility === "visible" && element.getClientRects().length);
  const first = stops[0];
  const last = stops.at(-1);
  if (!first || !last || document.activeElement !== (event.shiftKey ? first : last)) return;
  event.preventDefault();
  (event.shiftKey ? last : first).focus();
});

document.documentElement.dataset.sheetsReady = "";
