/** @typedef {{ items: { html: string }[], nextCursor: string | null }} ExplorePage */

/**
 * @param {HTMLElement} footer
 * @param {Element} grid
 * @param {HTMLElement} status
 * @param {HTMLAnchorElement} nextLink
 */
function observeExplore(footer, grid, status, nextLink) {
  let loading = false;
  const observer = new globalThis.IntersectionObserver(([entry]) => {
    if (entry.isIntersecting) void loadMore();
  }, { rootMargin: "0px 0px 160px 0px" });

  async function loadMore() {
    if (loading || nextLink.hidden) return;
    loading = true;
    observer.unobserve(footer);
    status.textContent = "Loading more covers…";
    const url = new globalThis.URL(nextLink.href);
    url.pathname = url.searchParams.has("q") ? "/api/search" : "/api/explore";

    try {
      const response = await globalThis.fetch(url);
      if (!response.ok) throw new Error("The Explore request failed.");
      const page = /** @type {ExplorePage} */ (await response.json());
      const fragment = document.createElement("template");
      fragment.innerHTML = page.items.map((item) => item.html).join("");
      const focusTarget = document.activeElement === nextLink ? fragment.content.querySelector("a") ?? status : null;
      grid.append(fragment.content);

      status.textContent = page.nextCursor ? "" : "No more covers.";
      if (page.nextCursor) {
        url.pathname = "/explore";
        url.searchParams.set("cursor", page.nextCursor);
        nextLink.href = url.href;
        observer.observe(footer);
      } else {
        nextLink.hidden = true;
      }
      focusTarget?.focus();
    } catch {
      status.textContent = navigator.onLine
        ? "Could not load more covers."
        : "Could not load more covers. You're offline. Reconnect to try again.";
    } finally {
      loading = false;
    }
  }

  nextLink.addEventListener("click", (event) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    void loadMore();
  });
  observer.observe(footer);
}

const footer = document.getElementById("explore-pages");
const grid = document.querySelector(".explore-grid");
const status = footer?.querySelector("p");
const nextLink = footer?.querySelector("a");
if (footer && grid && status && nextLink && typeof globalThis.IntersectionObserver === "function") {
  observeExplore(footer, grid, status, nextLink);
}

const topics = document.getElementById("explore-topics");
const moreTopics = document.querySelector(".explore-more-topics");
if (topics && moreTopics instanceof globalThis.HTMLButtonElement && topics.parentElement) {
  const track = topics;
  const button = moreTopics;
  const row = topics.parentElement;

  function updateTopicScroll() {
    button.hidden = track.scrollWidth <= row.clientWidth;
    const atEnd = Math.ceil(track.scrollLeft + track.clientWidth) >= track.scrollWidth;
    button.dataset.direction = atEnd ? "back" : "forward";
    button.setAttribute("aria-label", atEnd ? "First topics" : "More topics");
  }

  track.addEventListener("scroll", updateTopicScroll, { passive: true });
  button.addEventListener("click", () => {
    track.scrollLeft = button.dataset.direction === "back" ? 0 : track.scrollLeft + track.clientWidth;
  });
  new globalThis.ResizeObserver(updateTopicScroll).observe(row);
  void document.fonts.ready.then(() => {
    updateTopicScroll();
    track.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  });
}
