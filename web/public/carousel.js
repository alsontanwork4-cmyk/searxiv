import { initializeFigureZoom } from "./figure-zoom.js";
import { initializeLikes } from "./likes.js";
import { observeOfflineDecks } from "./offline.js";
import { trackReading } from "./reading-progress.js";
import { initializeShare } from "./share.js";

/** @type {WeakMap<Element, (offset: number) => void>} */
const moveDeck = new WeakMap();

/** @param {Element | null} target */
function canScrollSideways(target) {
  const region = target?.closest("[data-slide-scroll]");
  return region && region.scrollWidth > region.clientWidth;
}

/** @param {Element} deck */
function initializeDeck(deck) {
  const slides = /** @type {NodeListOf<HTMLDivElement>} */ (deck.querySelectorAll("[data-slide]"));
  const controls = deck.querySelector("[data-slide-controls]");
  const previous = deck.querySelector("[data-previous-slide]");
  const next = deck.querySelector("[data-next-slide]");
  const progress = deck.querySelector("progress");
  const counter = deck.querySelector("[data-slide-counter]");
  const flowLink = /** @type {HTMLAnchorElement | null} */ (deck.querySelector("a[data-open-flow]"));
  if (!controls || !previous || !next || !progress || !counter) return;

  /** @type {((slide: number) => void) | undefined} */
  let recordSlide;
  let position = progress.value - 1;

  /** @param {number} offset */
  const move = (offset) => {
    const destination = position + offset;
    if (destination === position || !slides[destination]) return;

    const moveFocus = slides[position].contains(document.activeElement);
    slides[position].hidden = true;
    slides[position].classList.remove("slide-entering");
    position = destination;
    slides[position].hidden = false;
    slides[position].classList.add("slide-entering");
    previous.setAttribute("aria-disabled", String(position === 0));
    next.setAttribute("aria-disabled", String(position === slides.length - 1));
    progress.value = position + 1;
    counter.textContent = `Slide ${position + 1} of ${slides.length}`;
    if (flowLink) {
      const url = new globalThis.URL(flowLink.href);
      url.searchParams.set("slide", String(position + 1));
      flowLink.href = url.href;
    }
    if (moveFocus) slides[position].focus({ preventScroll: true });
    recordSlide?.(position + 1);
  };

  // The offline copy starts on the cover and serves every slide link for this paper.
  const paper = deck.getAttribute("data-paper");
  const path = globalThis.location.pathname;
  if (paper && path.startsWith(`${paper}/`)) move(Number(path.slice(paper.length + 1)) - progress.value);
  recordSlide = trackReading(deck, slides, position);
  initializeShare(deck, progress);

  previous.addEventListener("click", () => move(-1));
  next.addEventListener("click", () => move(1));
  moveDeck.set(deck, move);

  for (const slide of slides) {
    /** @type {{id: number, x: number, y: number} | undefined} */
    let swipeStart;
    slide.addEventListener("pointerdown", (event) => {
      const target = /** @type {Element | null} */ (event.target);
      if (!event.isPrimary || event.pointerType === "mouse" || target?.closest("dialog[open]")) return;
      if (canScrollSideways(target)) return;
      swipeStart = { id: event.pointerId, x: event.clientX, y: event.clientY };
    });
    slide.addEventListener("pointercancel", (event) => {
      if (event.pointerId === swipeStart?.id) swipeStart = undefined;
    });
    slide.addEventListener("pointerup", (event) => {
      if (event.pointerId !== swipeStart?.id) return;
      const dx = event.clientX - swipeStart.x;
      const dy = event.clientY - swipeStart.y;
      swipeStart = undefined;
      if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy)) move(dx < 0 ? 1 : -1);
    });
  }
  controls.removeAttribute("hidden");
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
}

initializeCarousels(document);

document.addEventListener("keydown", (event) => {
  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const focus = document.activeElement;
  if (focus?.closest("input, textarea, select, [contenteditable], dialog[open]")) return;
  if (canScrollSideways(focus)) return;
  const deck = focus?.closest("[data-carousel]") ??
    (focus === document.body ? document : focus?.closest(".flow-screen"))?.querySelector("[data-carousel]");
  const move = deck && moveDeck.get(deck);
  if (!move) return;

  event.preventDefault();
  move(event.key === "ArrowLeft" ? -1 : 1);
});
