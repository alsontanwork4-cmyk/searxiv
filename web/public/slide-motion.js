/** @typedef {{ id: number, x: number, y: number, slop: number, offset: number, claimed: boolean,
 * trail: { x: number, time: number }[] }} Drag */

const claimDistance = 6;
const flickSpeed = 0.35;
const turnShare = 0.3;
const edgeResistance = 0.25;
const wheelDistance = 40;
const settleEasing = "cubic-bezier(0.22, 0.8, 0.24, 1)";
const reducedMotion = globalThis.matchMedia("(prefers-reduced-motion: reduce)");

/** @param {Element | null} target */
function canScrollSideways(target) {
  const region = target?.closest("[data-slide-scroll]");
  return !!region && region.scrollWidth > region.clientWidth;
}

/** A mouse drags pictures and blank paper, so slide text can still be selected. @param {Element | null} target */
function isMouseHandle(target) {
  return !!target?.matches("img, [data-slide], .slide-body, .slide-header, .slide-foot, .cover-well");
}

/** @param {HTMLElement} slide */
function showBeside(slide) {
  slide.classList.add("slide-beside");
  slide.inert = true;
}

/** @param {HTMLElement} slide */
function putAway(slide) {
  slide.classList.remove("slide-beside");
  slide.inert = false;
  slide.style.translate = "";
}

/** @param {NodeListOf<HTMLElement>} slides @param {number} position */
export function loadNearbyImages(slides, position) {
  for (const index of [position, position + 1, position - 1]) {
    for (const image of slides[index]?.querySelectorAll("img") ?? []) {
      if (image.loading !== "lazy") continue;
      image.loading = "eager";
      void image.decode().catch(() => {});
    }
  }
}

/**
 * Moves slides with the reader's finger, mouse, or trackpad. The carousel owns which slide is current.
 * @param {HTMLElement} stage @param {NodeListOf<HTMLElement>} slides
 * @param {{ position: () => number, turn: (offset: number, drag?: { offset: number, speed: number }) => void }} carousel
 */
export function enableSlideMotion(stage, slides, { position, turn }) {
  /** @type {(() => void) | undefined} */
  let finishTravel;
  /** @type {Drag | undefined} */
  let drag;
  /** @type {HTMLElement | undefined} */
  let beside;

  /**
   * Animate from where the slides are now. The leaving slide is already hidden from assistive technology.
   * @param {HTMLElement} current @param {HTMLElement | undefined} other @param {number} from
   * @param {number} side Where the other slide sits: 1 for right, -1 for left.
   * @param {number} to @param {number} speed @param {number} heightBefore
   */
  function settle(current, other, from, side, to, speed, heightBefore) {
    const width = stage.clientWidth;
    const done = () => {
      finishTravel = undefined;
      for (const animation of animations) animation.cancel();
      current.style.translate = "";
      if (other) putAway(other);
      stage.removeAttribute("data-moving");
    };
    /** @type {Animation[]} */
    const animations = [];
    if (reducedMotion.matches || from === to) return done();

    stage.setAttribute("data-moving", "");
    const duration = Math.min(320, Math.max(180, Math.abs(to - from) / Math.max(speed, 1.2)));
    const timing = { duration, easing: settleEasing, fill: /** @type {const} */ ("both") };
    /** @param {HTMLElement} slide @param {number} shift */
    const slideAlong = (slide, shift) => animations.push(slide.animate(
      [{ translate: `${from + shift}px` }, { translate: `${to + shift}px` }], timing,
    ));
    slideAlong(current, 0);
    if (other) slideAlong(other, side * width);
    const heightAfter = current.offsetHeight;
    if (Math.abs(heightAfter - heightBefore) > 1) {
      animations.push(stage.animate([{ blockSize: `${heightBefore}px` }, { blockSize: `${heightAfter}px` }], timing));
    }
    finishTravel = done;
    animations[0].addEventListener("finish", done);
  }

  /** @param {Drag} held */
  function follow(held) {
    const direction = held.offset < 0 ? 1 : -1;
    const index = position();
    const neighbour = slides[index + direction];
    if (beside && beside !== neighbour) putAway(beside);
    beside = neighbour;
    if (!neighbour) held.offset *= edgeResistance;
    slides[index].style.translate = `${held.offset}px`;
    if (!neighbour) return;
    if (!neighbour.classList.contains("slide-beside")) showBeside(neighbour);
    neighbour.style.translate = `${held.offset + direction * stage.clientWidth}px`;
  }

  /** @param {boolean} cancelled */
  function release(cancelled) {
    const held = drag;
    drag = undefined;
    if (!held?.claimed) return;
    const { offset } = held;
    const now = globalThis.performance.now();
    const recent = held.trail.filter(({ time }) => now - time < 90);
    const first = recent[0];
    const last = recent.at(-1);
    const speed = first && last && last.time > first.time ? (last.x - first.x) / (last.time - first.time) : 0;
    const neighbour = beside;
    beside = undefined;
    const direction = offset < 0 ? 1 : -1;
    const flicked = Math.abs(speed) > flickSpeed && Math.sign(speed) === Math.sign(offset);
    const pulledBack = Math.abs(speed) > flickSpeed && Math.sign(speed) !== Math.sign(offset);
    const farEnough = Math.abs(offset) > stage.clientWidth * turnShare && !pulledBack;
    if (!cancelled && neighbour && (flicked || farEnough)) {
      turn(direction, { offset, speed: Math.abs(speed) });
    } else {
      const current = slides[position()];
      settle(current, neighbour, offset, direction, 0, Math.abs(speed), current.offsetHeight);
    }
  }

  stage.addEventListener("pointerdown", (event) => {
    const target = event.target instanceof globalThis.Element ? event.target : null;
    if (drag && event.pointerId !== drag.id) return release(true);
    if (!event.isPrimary || event.button !== 0 || target?.closest("dialog[open]") || canScrollSideways(target)) return;
    if (event.pointerType === "mouse" && !isMouseHandle(target)) return;
    loadNearbyImages(slides, position());
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, slop: 0, offset: 0, claimed: false, trail: [] };
  });

  stage.addEventListener("pointermove", (event) => {
    if (event.pointerId !== drag?.id) return;
    const dx = event.clientX - drag.x;
    if (!drag.claimed) {
      const dy = event.clientY - drag.y;
      if (Math.hypot(dx, dy) < claimDistance) return;
      if (Math.abs(dx) <= Math.abs(dy)) {
        drag = undefined;
        return;
      }
      finishTravel?.();
      drag.claimed = true;
      drag.slop = Math.sign(dx) * claimDistance;
      stage.setAttribute("data-moving", "");
      stage.setPointerCapture(event.pointerId);
    }
    drag.offset = dx - drag.slop;
    drag.trail.push({ x: event.clientX, time: globalThis.performance.now() });
    if (drag.trail.length > 12) drag.trail.shift();
    follow(drag);
  });

  stage.addEventListener("pointerup", (event) => {
    if (event.pointerId !== drag?.id) return;
    if (drag.claimed) {
      // Letting go over a link or button ends the drag. It does not press what is underneath.
      const swallow = (/** @type {Event} */ click) => {
        click.preventDefault();
        click.stopPropagation();
      };
      stage.addEventListener("click", swallow, { capture: true, once: true });
      globalThis.setTimeout(() => stage.removeEventListener("click", swallow, { capture: true }), 0);
    }
    release(false);
  });
  stage.addEventListener("pointercancel", (event) => {
    if (event.pointerId === drag?.id) release(true);
  });
  stage.addEventListener("dragstart", (event) => {
    if (event.target instanceof globalThis.HTMLImageElement) event.preventDefault();
  });

  let wheelTotal = 0;
  let wheelSize = 0;
  let turnedAt = 0;
  /** @type {ReturnType<typeof globalThis.setTimeout> | undefined} */
  let wheelRest;
  stage.addEventListener("wheel", (event) => {
    const target = event.target instanceof globalThis.Element ? event.target : null;
    if (event.ctrlKey || Math.abs(event.deltaX) <= Math.abs(event.deltaY) || canScrollSideways(target)) return;
    globalThis.clearTimeout(wheelRest);
    wheelRest = globalThis.setTimeout(() => { wheelTotal = wheelSize = turnedAt = 0; }, 120);
    const size = Math.abs(event.deltaX);
    const pushedAgain = size > 24 && size > wheelSize * 1.6 && event.timeStamp - turnedAt > 320;
    wheelSize = size;
    if (turnedAt && !pushedAgain) {
      // A trackpad keeps sending events after the fingers lift. One flick turns one slide.
      event.preventDefault();
      return;
    }
    turnedAt = 0;
    const direction = Math.sign(event.deltaX);
    if (!slides[position() + direction]) return;
    event.preventDefault();
    if (Math.sign(wheelTotal) !== direction) wheelTotal = 0;
    wheelTotal += event.deltaX;
    if (Math.abs(wheelTotal) < wheelDistance) return;
    wheelTotal = 0;
    turnedAt = event.timeStamp;
    turn(direction);
  }, { passive: false });

  return {
    /** Call after the carousel shows the destination. @param {number} from @param {number} to
     * @param {number} heightBefore @param {{ offset: number, speed: number }} [released] */
    travel(from, to, heightBefore, released) {
      const direction = to > from ? 1 : -1;
      const leaving = slides[from];
      const entering = slides[to];
      putAway(entering);
      showBeside(leaving);
      const start = (released?.offset ?? 0) + direction * stage.clientWidth;
      settle(entering, leaving, start, -direction, 0, released?.speed ?? 0, heightBefore);
    },
    /** Finish a slide that is still moving before another change starts. */
    finish() {
      finishTravel?.();
      if (drag?.claimed) {
        drag = undefined;
        if (beside) putAway(beside);
        beside = undefined;
        stage.removeAttribute("data-moving");
      }
    },
  };
}
