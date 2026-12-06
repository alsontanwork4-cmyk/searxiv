import { downloadSlides } from "./downloads.js";

/** @param {Element} deck @param {HTMLProgressElement} progress */
export function initializeShare(deck, progress) {
  const arxivId = deck.getAttribute("data-carousel");
  const paper = deck.getAttribute("data-paper");
  const controls = deck.querySelector("[data-paper-share]");
  const buttons = deck.querySelectorAll(`button[data-show-sheet="share-${arxivId}"]`);
  const copy = controls?.querySelector("button[data-copy-slide-link]");
  const share = controls?.querySelector("button[data-native-share]");
  const slide = controls?.querySelector("[data-share-slide]");
  const status = controls?.querySelector("[role=status]");
  if (!arxivId || !paper || !copy || !slide || !status || !(share instanceof globalThis.HTMLButtonElement)) return;

  for (const button of buttons) {
    if (!(button instanceof globalThis.HTMLButtonElement)) continue;
    button.addEventListener("click", () => {
      slide.textContent = `Slide ${progress.value} of ${progress.max}. Links open on this slide.`;
      status.textContent = "";
    });
    button.hidden = false;
  }

  /** @param {boolean} native */
  const shareSlide = async (native) => {
    const url = new globalThis.URL(`${paper}/${progress.value}`, globalThis.location.origin).href;
    status.textContent = "";
    try {
      if (native) {
        await navigator.share({ title: deck.getAttribute("aria-label") ?? "", url });
        status.textContent = "Slide shared.";
      } else {
        await navigator.clipboard.writeText(url);
        status.textContent = "Slide link copied.";
      }
    } catch (error) {
      if (native && error instanceof globalThis.DOMException && error.name === "AbortError") {
        status.textContent = "Sharing canceled.";
      } else {
        status.textContent = native ? "Could not share the slide." : "Could not copy the slide link.";
      }
      return;
    }
    if (navigator.onLine) {
      void globalThis.fetch(`/api/papers/${encodeURIComponent(arxivId)}/share`, {
        method: "POST",
        keepalive: true,
      }).catch(() => {});
    }
  };

  copy.addEventListener("click", () => { void shareSlide(false); });
  share.addEventListener("click", () => { void shareSlide(true); });
  const button = controls?.querySelector("button[data-show-sheet]");
  const sheet = controls?.querySelector("dialog");
  if (button instanceof globalThis.HTMLButtonElement && sheet) {
    const path = `/api/papers/${encodeURIComponent(arxivId)}/download`;
    sheet.querySelector("[data-download-slide]")?.addEventListener("click", () => {
      void downloadSlides(button, sheet, `${path}/${progress.value}`, status);
    });
    sheet.querySelector("[data-download-deck]")?.addEventListener("click", () => {
      void downloadSlides(button, sheet, path, status);
    });
  }
  share.disabled = typeof navigator.share !== "function";
}
