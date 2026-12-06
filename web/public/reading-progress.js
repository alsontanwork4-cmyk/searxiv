/** @type {Map<string, { arxivId: string, paperVersion: number, slide: number }>} */
const pending = new Map();
/** @type {Set<Element>} */
const visibleCovers = new Set();
const visibilityThreshold = 0.5;
const readerInputs = ["pointerdown", "keydown", "wheel", "click"];
let readerActive = false;
/** @type {ReturnType<typeof globalThis.setTimeout> | undefined} */
let timer;

function flushReading() {
  globalThis.clearTimeout(timer);
  timer = undefined;
  for (const { arxivId, paperVersion, slide } of pending.values()) {
    void globalThis.fetch(`/api/telemetry/reading/${encodeURIComponent(arxivId)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paperVersion, slide }),
      keepalive: true,
    }).catch(() => {});
  }
  pending.clear();
}

/** @param {Element} deck @param {number} slide @param {boolean} [finished] */
function queueReading(deck, slide, finished = false) {
  const arxivId = deck.getAttribute("data-carousel");
  const paperVersion = Number(deck.getAttribute("data-paper-version"));
  if (!arxivId || !paperVersion) return;
  const key = `${arxivId}:${paperVersion}`;
  pending.set(key, { arxivId, paperVersion, slide: Math.max(slide, pending.get(key)?.slide ?? 0) });
  if (finished) flushReading();
  else timer ??= globalThis.setTimeout(flushReading, 250);
}

/** @param {Element} cover */
function recordCover(cover) {
  const deck = cover.closest("[data-carousel]");
  if (deck) queueReading(deck, 1);
  observer?.unobserve(cover);
}

const observer = navigator.webdriver ? null : new globalThis.IntersectionObserver((entries) => {
  for (const { target, intersectionRatio } of entries) {
    if (intersectionRatio < visibilityThreshold) visibleCovers.delete(target);
    else if (readerActive) recordCover(target);
    else visibleCovers.add(target);
  }
}, { threshold: visibilityThreshold });

/** @param {Event} event */
function activateReading(event) {
  if (!event.isTrusted) return;
  readerActive = true;
  for (const cover of visibleCovers) recordCover(cover);
  visibleCovers.clear();
  for (const type of readerInputs) document.removeEventListener(type, activateReading, true);
}

if (observer) {
  for (const type of readerInputs) document.addEventListener(type, activateReading, { capture: true, passive: true });
  globalThis.addEventListener("pagehide", flushReading);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushReading();
  });
}

/** @param {Element} deck @param {Element} cover @param {number} slideCount */
export function trackReading(deck, cover, slideCount) {
  if (!observer) return () => {};
  observer.observe(cover);
  let furthestSlide = 1;

  return (/** @type {number} */ slide) => {
    if (!readerActive || slide <= furthestSlide) return;
    furthestSlide = slide;
    queueReading(deck, slide, slide === slideCount);
  };
}
