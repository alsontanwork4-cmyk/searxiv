/** @param {ParentNode} root */
export function initializeFigureZoom(root) {
  for (const figure of root.querySelectorAll("[data-figure-zoom]")) {
    const zoom = /** @type {HTMLButtonElement | null} */ (figure.querySelector("[data-zoom-figure]"));
    const dialog = figure.querySelector("dialog");
    if (!zoom || !dialog) continue;

    zoom.addEventListener("click", () => dialog.showModal());
    dialog.addEventListener("close", () => zoom.focus({ preventScroll: true }));
    zoom.hidden = false;
  }
}
