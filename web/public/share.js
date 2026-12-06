/** @param {Element} deck @param {HTMLProgressElement} progress */
export function initializeShare(deck, progress) {
  const arxivId = deck.getAttribute("data-carousel");
  const paper = deck.getAttribute("data-paper");
  const controls = deck.querySelector("[data-paper-share]");
  const button = controls?.querySelector("button");
  const status = controls?.querySelector("[role=status]");
  if (!arxivId || !paper || !button || !status) return;

  button.addEventListener("click", async () => {
    const url = new globalThis.URL(`${paper}/${progress.value}`, globalThis.location.origin).href;
    const native = typeof navigator.share === "function";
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
  });
  button.hidden = false;
}
