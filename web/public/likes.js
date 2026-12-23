import { offlineMessage } from "./offline.js";
import { submitGuestWrite } from "./write-feedback.js";

/** @typedef {{ arxivId: string, liked: boolean, count: number }} LikeState */

const likesPath = "/api/reactions/likes";
const tapDelay = 350;
const retryToast = document.querySelector("[data-like-retry-toast]");
const retryAlert = retryToast?.querySelector("[role=alert]");
/** @type {(() => Promise<void>) | undefined} */
let retryLike;
retryToast?.querySelector("button")?.addEventListener("click", () => { void retryLike?.(); });

/** @param {PointerEvent} first @param {PointerEvent} second */
function tapsAreClose(first, second) {
  return Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY) <= 20;
}

/** @param {HTMLElement} deck @param {() => void} toggle */
function listenForDoubleTap(deck, toggle) {
  /** @type {{ event: PointerEvent, slide: Element } | undefined} */
  let press;
  /** @type {typeof press} */
  let lastTap;

  function reset() {
    press = undefined;
    lastTap = undefined;
  }

  deck.addEventListener("pointerdown", (event) => {
    const target = /** @type {Element | null} */ (event.target);
    const slide = target?.closest("[data-slide]");
    if (!slide || !event.isPrimary || event.button !== 0 ||
        target?.closest("a, button, input, label, select, textarea, summary, dialog, [contenteditable]")) {
      reset();
      return;
    }
    press = { event, slide };
  });

  deck.addEventListener("pointermove", (event) => {
    if (press?.event.pointerId === event.pointerId && !tapsAreClose(press.event, event)) reset();
  });
  deck.addEventListener("pointercancel", reset);
  deck.addEventListener("pointerup", (event) => {
    if (press?.event.pointerId !== event.pointerId) return;
    const { slide, event: start } = press;
    press = undefined;
    if (event.timeStamp - start.timeStamp > tapDelay || !tapsAreClose(start, event)) {
      reset();
      return;
    }

    if (lastTap?.slide === slide && lastTap.event.pointerType === event.pointerType &&
        event.timeStamp - lastTap.event.timeStamp <= tapDelay && tapsAreClose(lastTap.event, event)) {
      lastTap = undefined;
      toggle();
    } else {
      lastTap = { event, slide };
    }
  });
}

/** @param {Element} element @param {Keyframe[]} keyframes @param {number} duration */
function play(element, keyframes, duration) {
  if (globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  return element.animate(keyframes, { duration, easing: "cubic-bezier(0.22, 0.8, 0.24, 1)" });
}

/** @param {Element} button */
function celebrate(button) {
  const heart = button.querySelector("svg");
  if (heart) play(heart, [{ scale: 0.7 }, { scale: 1.25, offset: 0.45 }, { scale: 1 }], 320);
}

/** Show the like where the reader tapped, not only on the button below. @param {Element} deck */
function burst(deck) {
  const stage = deck.querySelector("[data-deck-stage]");
  const heart = deck.querySelector("[data-paper-likes] button svg")?.cloneNode(true);
  if (!stage || !(heart instanceof globalThis.SVGElement)) return;
  heart.classList.add("like-burst");
  const animation = play(stage.appendChild(heart), [
    { scale: 0.4, opacity: 0 }, { scale: 1.1, opacity: 1, offset: 0.3 },
    { scale: 1, opacity: 1, offset: 0.65 }, { scale: 1, opacity: 0 },
  ], 700);
  if (animation) animation.addEventListener("finish", () => heart.remove());
  else heart.remove();
}

/** @param {Element} controls @param {LikeState} initialState */
function enableLikes(controls, initialState) {
  const deck = /** @type {HTMLElement | null} */ (controls.closest("[data-carousel]"));
  const button = controls.querySelector("button");
  const count = deck?.querySelector("[data-like-count]");
  const feedback = controls.querySelector("[role=alert]");
  if (!deck || !button?.disabled || !count || !feedback) return;

  const announcement = count.querySelector("[data-like-count-announcement]") ?? count;
  const displayCount = count.querySelector("[data-like-count-display]");
  let state = initialState;
  let pending = false;

  const render = (/** @type {LikeState} */ next) => {
    button.setAttribute("aria-pressed", String(next.liked));
    const label = `${next.count} ${next.count === 1 ? "like" : "likes"}`;
    if (announcement.textContent !== label) announcement.textContent = label;
    if (displayCount && displayCount.textContent !== String(next.count)) displayCount.textContent = String(next.count);
  };

  const toggleLike = async () => {
    if (pending) return;
    if (retryLike === toggleLike) {
      if (retryToast?.contains(document.activeElement)) button.focus({ preventScroll: true });
      retryToast?.setAttribute("hidden", "");
      retryLike = undefined;
    }
    pending = true;
    button.setAttribute("aria-disabled", "true");
    const liked = !state.liked;
    render({ ...state, liked, count: state.count + (liked ? 1 : -1) });

    const failure = "Could not update your like. Try again.";
    const confirmed = await submitGuestWrite(
      `${likesPath}/${encodeURIComponent(state.arxivId)}`,
      { method: liked ? "PUT" : "DELETE" },
      feedback,
      failure,
      /** @returns {Promise<LikeState>} */ (response) => response.json(),
    );
    state = confirmed ?? state;
    render(state);
    pending = false;
    button.removeAttribute("aria-disabled");
    if (retryToast && retryAlert && (feedback.textContent === offlineMessage || feedback.textContent === failure)) {
      retryLike = toggleLike;
      retryToast.removeAttribute("hidden");
      retryAlert.textContent = feedback.textContent === offlineMessage
        ? "Could not update your like. Check your connection."
        : failure;
      feedback.textContent = "";
    }
  };

  button.addEventListener("click", () => {
    if (!state.liked && !pending) celebrate(button);
    void toggleLike();
  });

  render(state);
  feedback.textContent = "";
  button.disabled = false;
  listenForDoubleTap(deck, () => {
    if (!state.liked && !pending) burst(deck);
    button.click();
  });
}

/** @param {ParentNode} root */
export async function initializeLikes(root) {
  const controls = [...root.querySelectorAll("[data-paper-likes]:has(button:disabled)")];
  if (!controls.length) return;
  const query = new globalThis.URLSearchParams();
  for (const control of controls) query.append("paper", control.getAttribute("data-paper-likes") ?? "");

  /** @type {LikeState[]} */
  let items = [];
  if (navigator.onLine) {
    try {
      const response = await globalThis.fetch(`${likesPath}?${query}`);
      if (response.ok) ({ items } = await response.json());
    } catch {
      // Leave the controls disabled when the guest's state is unknown.
    }
  }

  for (const control of controls) {
    const state = items.find(({ arxivId }) => arxivId === control.getAttribute("data-paper-likes"));
    if (state) enableLikes(control, state);
    else {
      const feedback = control.querySelector("[role=alert]");
      if (feedback) feedback.textContent = navigator.onLine ? "Could not load likes." : offlineMessage;
    }
  }
}

globalThis.addEventListener("online", () => { void initializeLikes(document); });
