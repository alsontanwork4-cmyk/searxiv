import { initializeFigureZoom } from "./figure-zoom.js";
import { initializeLikes } from "./likes.js";
import { observeOfflineDecks } from "./offline.js";
import { trackReading } from "./reading-progress.js";
import { initializeSaves } from "./saves.js";
import { initializeShare } from "./share.js";
import { enableSlideMotion, loadNearbyImages } from "./slide-motion.js";

const nearbyDecks = new globalThis.IntersectionObserver((entries) => {
  for (const { isIntersecting, target } of entries) {
    if (!isIntersecting) continue;
    nearbyDecks.unobserve(target);
    target.dispatchEvent(new globalThis.CustomEvent("deck-nearby"));
  }
}, { rootMargin: "600px 0px" });

/** @param {Element} deck */
function initializeDeck(deck) {
  const slides = /** @type {NodeListOf<HTMLDivElement>} */ (deck.querySelectorAll("[data-slide]"));
  const stage = /** @type {HTMLElement | null} */ (deck.querySelector("[data-deck-stage]"));
  const controls = deck.querySelectorAll("[data-slide-controls]");
  const previous = deck.querySelectorAll("[data-previous-slide]");
  const next = deck.querySelectorAll("[data-next-slide]");
  const segments = deck.querySelectorAll("[data-deck-segments] > span");
  const progress = deck.querySelector("progress");
  const counter = deck.querySelector("[data-slide-counter]");
  const compactCounter = counter?.querySelector("[data-counter-display]");
  const slideAnnouncement = counter?.querySelector("[data-counter-announcement]") ?? counter;
  const flowLink = /** @type {HTMLAnchorElement | null} */ (deck.querySelector("a[data-open-flow]"));
  if (!stage || !controls.length || !progress || !slideAnnouncement) return;

  /** @type {((slide: number) => void) | undefined} */
  let recordSlide;
  let position = progress.value - 1;
  const motion = enableSlideMotion(stage, slides, { position: () => position, turn: (offset, drag) => move(offset, { drag }) });

  /** @param {number} offset @param {{ travel?: boolean, drag?: { offset: number, speed: number } }} [options] */
  function move(offset, { travel = true, drag } = {}) {
    const origin = position;
    const destination = position + offset;
    if (destination === position || !slides[destination]) return;

    motion.finish();
    const heightBefore = slides[origin].offsetHeight;
    const moveFocus = slides[origin].contains(document.activeElement);
    slides[origin].hidden = true;
    slides[origin].style.translate = "";
    position = destination;
    slides[position].hidden = false;
    for (const button of previous) button.setAttribute("aria-disabled", String(position === 0));
    for (const button of next) button.setAttribute("aria-disabled", String(position === slides.length - 1));
    segments.forEach((segment, index) => segment.classList.toggle("slide-segment-read", index <= position));
    /** @type {HTMLProgressElement} */ (progress).value = position + 1;
    /** @type {Element} */ (slideAnnouncement).textContent = `Slide ${position + 1} of ${slides.length}`;
    if (compactCounter) compactCounter.textContent = `${position + 1}/${slides.length}`;
    if (flowLink) {
      const url = new globalThis.URL(flowLink.href);
      url.searchParams.set("slide", String(position + 1));
      flowLink.href = url.href;
    }
    if (moveFocus) slides[position].focus({ preventScroll: true });
    if (travel) {
      motion.travel(origin, position, heightBefore, drag);
      loadNearbyImages(slides, position);
    }
    recordSlide?.(position + 1);
  }

  // The offline copy starts on the cover and serves every slide link for this paper.
  const paper = deck.getAttribute("data-paper");
  const path = globalThis.location.pathname;
  if (paper) {
    if (path.startsWith(`${paper}/`)) move(Number(path.slice(paper.length + 1)) - progress.value, { travel: false });
    recordSlide = trackReading(deck, slides, position);
    initializeShare(deck, progress);
  }
  for (const button of previous) button.addEventListener("click", () => move(-1));
  for (const button of next) button.addEventListener("click", () => move(1));
  deck.addEventListener("deck-nearby", () => loadNearbyImages(slides, position), { once: true });
  nearbyDecks.observe(deck);
  for (const control of controls) control.removeAttribute("hidden");
}

/** @param {Element} citation */
function initializeCitation(citation) {
  const copy = citation.querySelector("button");
  const status = citation.querySelector("[role=status]");
  const entry = citation.querySelector("code")?.textContent;
  if (!copy || !status || !entry) return;

  copy.addEventListener("click", async () => {
    status.textContent = "";
    try {
      await navigator.clipboard.writeText(entry);
      status.textContent = "BibTeX copied.";
    } catch {
      status.textContent = "Could not copy BibTeX. Select and copy the entry below.";
      citation.querySelector("pre")?.removeAttribute("hidden");
    }
  });
  copy.hidden = false;
}

/** @param {ParentNode} root */
export function initializeCarousels(root) {
  root.querySelectorAll("[data-carousel]").forEach(initializeDeck);
  root.querySelectorAll("[data-bibtex-citation]").forEach(initializeCitation);
  initializeFigureZoom(root);
  observeOfflineDecks(root);
  void initializeLikes(root);
  void initializeSaves(root);
}

initializeCarousels(document);
