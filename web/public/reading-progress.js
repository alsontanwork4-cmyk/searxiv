/** @type {Map<string, { arxivId: string, paperVersion: number, slide: number, finished: boolean }>} */
const pending = new Map();
/** @type {Set<Element>} */
const visibleSlides = new Set();
/** @type {WeakMap<Element, () => void>} */
const initialReads = new WeakMap();
const visibilityThreshold = 0.5;
const readerInputs = ["pointerdown", "keydown", "wheel", "click"];
let readerActive = false;
/** @type {ReturnType<typeof globalThis.setTimeout> | undefined} */
let timer;

function discardReading() {
  globalThis.clearTimeout(timer);
  timer = undefined;
  pending.clear();
}

function flushReading() {
  if (!navigator.onLine) {
    discardReading();
    return;
  }
  for (const { arxivId, paperVersion, slide, finished } of pending.values()) {
    void globalThis.fetch(`/api/telemetry/reading/${encodeURIComponent(arxivId)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paperVersion, slide }),
      keepalive: true,
      cache: "no-store",
    }).then((response) => {
      if (finished && response.ok) document.dispatchEvent(new globalThis.CustomEvent("deck-finished", { detail: arxivId }));
    }).catch(() => {});
  }
  discardReading();
}

/** @param {Element} deck @param {number} slide @param {boolean} [finished] */
function queueReading(deck, slide, finished = false) {
  if (!navigator.onLine) return false;
  const arxivId = deck.getAttribute("data-carousel");
  const paperVersion = Number(deck.getAttribute("data-paper-version"));
  if (!arxivId || !paperVersion) return false;
  const key = `${arxivId}:${paperVersion}`;
  pending.set(key, { arxivId, paperVersion, slide: Math.max(slide, pending.get(key)?.slide ?? 0), finished });
  if (finished) flushReading();
  else timer ??= globalThis.setTimeout(flushReading, 250);
  return true;
}

/** @param {Element} slide */
function recordVisibleSlide(slide) {
  initialReads.get(slide)?.();
  observer?.unobserve(slide);
}

const observer = navigator.webdriver ? null : new globalThis.IntersectionObserver((entries) => {
  for (const { target, intersectionRatio } of entries) {
    if (intersectionRatio < visibilityThreshold) visibleSlides.delete(target);
    else if (readerActive) recordVisibleSlide(target);
    else visibleSlides.add(target);
  }
}, { threshold: visibilityThreshold });

/** @param {Event} event */
function activateReading(event) {
  if (!event.isTrusted) return;
  readerActive = true;
  for (const slide of visibleSlides) recordVisibleSlide(slide);
  visibleSlides.clear();
  for (const type of readerInputs) document.removeEventListener(type, activateReading, true);
}

if (observer) {
  for (const type of readerInputs) document.addEventListener(type, activateReading, { capture: true, passive: true });
  globalThis.addEventListener("offline", discardReading);
  globalThis.addEventListener("pagehide", flushReading);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushReading();
  });
}

/** @param {Element} deck @param {NodeListOf<Element>} slides @param {number} initialPosition */
export function trackReading(deck, slides, initialPosition) {
  if (!observer) return () => {};
  let furthestSlide = 0;

  /** @param {number} slide */
  function recordSlide(slide) {
    if (!readerActive || slide <= furthestSlide) return;
    if (queueReading(deck, slide, slide === slides.length)) furthestSlide = slide;
  }

  const initialSlide = slides[initialPosition];
  initialReads.set(initialSlide, () => recordSlide(initialPosition + 1));
  observer.observe(initialSlide);
  return recordSlide;
}
