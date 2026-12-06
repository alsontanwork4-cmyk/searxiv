const progress = document.querySelector(".review-preview progress");
const thumbnails = document.querySelectorAll("a[data-review-slide]");
const edit = document.querySelector("a[data-review-edit]");

if (progress instanceof globalThis.HTMLProgressElement) {
  new globalThis.MutationObserver(() => {
    const slide = String(progress.value);
    for (const thumb of thumbnails) {
      thumb.setAttribute("aria-current", thumb.getAttribute("data-review-slide") === slide ? "step" : "false");
    }
    if (edit instanceof globalThis.HTMLAnchorElement) {
      edit.pathname = edit.pathname.replace(/\/\d+\/edit$/, `/${slide}/edit`);
    }
  }).observe(progress, { attributes: true, attributeFilter: ["value"] });
}
