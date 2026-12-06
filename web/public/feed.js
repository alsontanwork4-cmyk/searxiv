import { initializeCarousels } from "./carousel.js";
import { setFeedPageLoader } from "./shortcuts.js";

/** @typedef {{ items: { html: string }[], nextCursor: string | null }} FeedPage */

/** @param {Element} tablist */
function initializeTabs(tablist) {
  const tabs = [...tablist.querySelectorAll("a")];
  tablist.addEventListener("keydown", (event) => {
    if (!(event instanceof globalThis.KeyboardEvent)) return;
    const index = tabs.findIndex((tab) => tab === event.target);
    if (index < 0) return;

    const destinations = {
      ArrowLeft: (index + tabs.length - 1) % tabs.length,
      ArrowRight: (index + 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    };
    if (Object.hasOwn(destinations, event.key)) {
      event.preventDefault();
      tabs[index].tabIndex = -1;
      const next = tabs[destinations[/** @type {keyof typeof destinations} */ (event.key)]];
      next.tabIndex = 0;
      next.focus();
    } else if (event.key === " ") {
      event.preventDefault();
      tabs[index].click();
    }
  });

  tablist.addEventListener("focusout", (event) => {
    if (event instanceof globalThis.FocusEvent && event.relatedTarget instanceof globalThis.Node
      && tablist.contains(event.relatedTarget)) return;
    for (const tab of tabs) tab.tabIndex = tab.getAttribute("aria-selected") === "true" ? 0 : -1;
  });
}

/**
 * @param {HTMLElement} footer
 * @param {Element} cards
 * @param {HTMLElement} status
 * @param {HTMLButtonElement} retry
 */
function observeFeed(footer, cards, status, retry) {
  const endpoint = footer.dataset.feedEndpoint ?? "/api/feed";
  let cursor = footer.dataset.feedCursor;
  /** @type {Promise<void> | undefined} */
  let loading;
  const observer = new globalThis.IntersectionObserver(([entry]) => {
    if (entry.isIntersecting) void requestMore();
  }, { rootMargin: "0px 0px 240px 0px" });

  function requestMore() {
    if (!cursor) return;
    loading ??= loadMore(cursor).finally(() => { loading = undefined; });
    return loading;
  }

  /** @param {string} pageCursor */
  async function loadMore(pageCursor) {
    observer.unobserve(footer);
    status.textContent = "Loading more papers…";
    if (document.activeElement === retry) status.focus({ preventScroll: true });
    retry.hidden = true;

    try {
      const query = new globalThis.URLSearchParams(footer.dataset.feedQuery ?? globalThis.location.search);
      query.set("cursor", pageCursor);
      const response = await globalThis.fetch(`${endpoint}?${query}`, {
        credentials: endpoint === "/api/feed/personal" ? "same-origin" : "omit",
      });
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

  retry.addEventListener("click", requestMore);
  observer.observe(footer);
  return requestMore;
}

const footer = document.getElementById("feed-end");
const cards = document.querySelector("[data-feed-cards]");
const status = footer?.querySelector("p");
const retry = footer?.querySelector("button");
if (footer?.dataset.feedCursor && cards && status && retry) setFeedPageLoader(observeFeed(footer, cards, status, retry));

const tablist = document.querySelector(".feed-tabs");
if (tablist) initializeTabs(tablist);

const filter = document.getElementById("feed-filter");
const filterForm = filter?.querySelector("form.feed-filter-form");
if (filter instanceof globalThis.HTMLDialogElement && filterForm instanceof globalThis.HTMLFormElement) {
  filter.addEventListener("close", () => filterForm.reset());
  globalThis.addEventListener("pageshow", (event) => {
    if (event.persisted && filter.open) filter.close();
  });
}
