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
