// Runs before the first paint, so the incoming paper can enter from the side the reader moved towards.
(() => {
  const key = "searxiv-flow-direction";
  document.addEventListener("click", (event) => {
    const link = event.target instanceof globalThis.Element && event.target.closest("a[data-next-paper], a.flow-mobile-previous, a[data-previous-paper]");
    if (!link) return;
    try {
      globalThis.sessionStorage.setItem(key, link.matches("[data-next-paper]") ? "flow-next" : "flow-previous");
    } catch {
      // Papers still change when the browser blocks session storage.
    }
  });
  /** @param {Event & { viewTransition?: { types: Set<string> } | null }} event */
  const choose = (event) => {
    try {
      const direction = globalThis.sessionStorage.getItem(key);
      if (direction) event.viewTransition?.types.add(direction);
      if (event.type === "pagereveal") globalThis.sessionStorage.removeItem(key);
    } catch {
      // The browser falls back to its plain page transition.
    }
  };
  globalThis.addEventListener("pageswap", choose);
  globalThis.addEventListener("pagereveal", choose);
})();
