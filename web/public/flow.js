const nextPaper = /** @type {HTMLAnchorElement | null} */ (document.querySelector("a[data-next-paper]"));
const main = document.querySelector("main");

/** @param {Element} region */
function canScrollDown(region) {
  return region.scrollTop + region.clientHeight < region.scrollHeight - 1;
}

/** @param {Touch} start @param {Touch} end @param {number} distance */
function swipedUp(start, end, distance) {
  const up = start.clientY - end.clientY;
  return up >= distance && up > Math.abs(start.clientX - end.clientX);
}

/** @param {HTMLElement} stage @param {HTMLAnchorElement} next */
function enableSwipes(stage, next) {
  /** @type {{ start: Touch, claimed: boolean } | undefined} */
  let swipe;

  stage.addEventListener("touchstart", (event) => {
    swipe = undefined;
    const target = event.target instanceof globalThis.Element ? event.target : null;
    if (event.touches.length !== 1 || !target || target.closest("dialog[open]")) return;

    const slide = target.closest("[data-slide]");
    if (canScrollDown(stage) || (slide && canScrollDown(slide))) return;
    swipe = { start: event.touches[0], claimed: false };
  }, { passive: true });

  stage.addEventListener("touchmove", (event) => {
    if (!swipe || !event.cancelable) return;
    if (!swipe.claimed && !swipedUp(swipe.start, event.touches[0], 8)) return;

    event.preventDefault();
    swipe.claimed = true;
  }, { passive: false });

  stage.addEventListener("touchend", (event) => {
    if (swipe?.claimed && swipedUp(swipe.start, event.changedTouches[0], 40)) next.click();
    swipe = undefined;
  });

  stage.addEventListener("touchcancel", () => { swipe = undefined; });
}

if (main && nextPaper) {
  enableSwipes(main, nextPaper);

  document.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowDown" || event.defaultPrevented || event.repeat
      || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (document.activeElement?.closest("input, textarea, select, [contenteditable], dialog[open]")) return;

    event.preventDefault();
    nextPaper.click();
  });
}
