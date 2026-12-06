import { initializeCarousels } from "./carousel.js";

/** @typedef {{ items: { html: string }[], nextCursor: string | null }} FeedPage */

/**
 * @param {HTMLElement} footer
 * @param {Element} cards
 * @param {HTMLElement} status
 * @param {HTMLButtonElement} retry
 */
function observeFeed(footer, cards, status, retry) {
  let cursor = footer.dataset.feedCursor;
  const observer = new globalThis.IntersectionObserver(([entry]) => {
    if (entry.isIntersecting) void loadMore();
  }, { rootMargin: "0px 0px 240px 0px" });

  async function loadMore() {
    if (!cursor) return;
    observer.unobserve(footer);
    status.textContent = "Loading more papers…";
    if (document.activeElement === retry) status.focus({ preventScroll: true });
    retry.hidden = true;

    try {
      const response = await globalThis.fetch(`/api/feed?cursor=${encodeURIComponent(cursor)}`, { credentials: "omit" });
      if (!response.ok) throw new Error("The feed request failed.");
      const next = /** @type {FeedPage} */ (await response.json());
      const fragment = document.createElement("template");
      fragment.innerHTML = next.items.map((item) => item.html).join("");
      initializeCarousels(fragment.content);
      cards.append(fragment.content);
      cursor = next.nextCursor ?? undefined;
    } catch {
      status.textContent = navigator.onLine
        ? "Could not load more papers."
        : "Could not load more papers. You're offline. Reconnect to try again.";
      retry.hidden = false;
      return;
    }

    status.textContent = cursor ? "Scroll for more papers." : footer.dataset.feedEnd ?? "";
    if (cursor) observer.observe(footer);
  }

  retry.addEventListener("click", loadMore);
  observer.observe(footer);
}

const footer = document.getElementById("feed-end");
const cards = document.querySelector("[data-feed-cards]");
const status = footer?.querySelector("p");
const retry = footer?.querySelector("button");
if (footer?.dataset.feedCursor && cards && status && retry) observeFeed(footer, cards, status, retry);
