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
  const deck = stage.querySelector("[data-carousel]");
  const still = globalThis.matchMedia("(prefers-reduced-motion: reduce)");

  /** The paper lifts with the finger, then leaves or drops back. @param {number} lift */
  function liftTo(lift) {
    if (!(deck instanceof globalThis.HTMLElement) || still.matches) return;
    deck.style.translate = lift ? `0 ${-lift}px` : "";
  }

  function dropBack() {
    if (!(deck instanceof globalThis.HTMLElement) || !deck.style.translate) return;
    const { translate } = deck.style;
    deck.style.translate = "";
    deck.animate([{ translate }, { translate: "0 0" }], { duration: 240, easing: "cubic-bezier(0.22, 0.8, 0.24, 1)" });
  }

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
    liftTo(Math.max(0, swipe.start.clientY - event.touches[0].clientY));
  }, { passive: false });

  stage.addEventListener("touchend", (event) => {
    if (swipe?.claimed && swipedUp(swipe.start, event.changedTouches[0], 40)) next.click();
    else dropBack();
    swipe = undefined;
  });

  stage.addEventListener("touchcancel", () => {
    dropBack();
    swipe = undefined;
  });
  // The browser may restore this page with the paper still lifted.
  globalThis.addEventListener("pageshow", () => liftTo(0));
}

if (main && nextPaper) enableSwipes(main, nextPaper);
