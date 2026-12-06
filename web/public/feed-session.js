const strip = document.querySelector(".session-strip");
const tiles = [...(strip?.querySelectorAll("[data-session-board]") ?? [])];
const counts = document.querySelectorAll(".session-count");
const nextLink = document.querySelector("[data-session-next]");
const closeUrl = strip?.getAttribute("data-session-end");

/** @param {Element} link */
const isUnread = (link) => link.querySelector(".board-tile")?.getAttribute("data-read") === "false";

/** @param {Element | undefined} current */
function updateCurrent(current) {
  for (const link of document.querySelectorAll("[data-session-board]")) {
    const active = current && link.getAttribute("data-session-board") === current.getAttribute("data-session-board");
    if (active) link.setAttribute("aria-current", "true");
    else link.removeAttribute("aria-current");
  }
  const index = current ? tiles.indexOf(current) : -1;
  const next = tiles.slice(index + 1).find(isUnread) ?? tiles.slice(0, index).find(isUnread);
  if (nextLink instanceof globalThis.HTMLAnchorElement) {
    nextLink.hidden = !next;
    if (next) {
      nextLink.href = /** @type {HTMLAnchorElement} */ (next).href;
      nextLink.textContent = `Next: board ${next.textContent?.trim()}`;
    }
  }
}

/** @param {Element} element */
function markRead(element) {
  const tile = element.matches(".board-tile") ? element : element.querySelector(".board-tile");
  tile?.setAttribute("data-read", "true");
  const label = element.getAttribute("aria-label");
  if (label) element.setAttribute("aria-label", label.replace(", unread", ", read"));
}

document.addEventListener("deck-finished", (event) => {
  if (!(event instanceof globalThis.CustomEvent) || typeof event.detail !== "string") return;
  const id = event.detail;
  document.getElementById(`board-${id}`)?.querySelectorAll(".board-tile").forEach(markRead);
  const board = tiles.find((link) => link.getAttribute("data-session-board") === id);
  if (!board || !isUnread(board)) return;
  for (const link of document.querySelectorAll("[data-session-board]")) {
    if (link.getAttribute("data-session-board") === id) markRead(link);
  }
  const unread = tiles.filter(isUnread);
  for (const count of counts) count.textContent = `${tiles.length - unread.length} of ${tiles.length} read`;
  const current = unread.find((link) => link.getAttribute("aria-current") === "true")
    ?? unread.find((link) => tiles.indexOf(link) > tiles.indexOf(board)) ?? unread[0];
  updateCurrent(current);
  if (closeUrl && unread.length === 0) {
    globalThis.history.replaceState(null, "", closeUrl);
    globalThis.location.reload();
  }
});

if (closeUrl && tiles.some(isUnread)) {
  /** @type {Set<Element>} */
  const visible = new Set();
  const observer = new globalThis.IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.intersectionRatio >= 0.4) visible.add(entry.target);
      else visible.delete(entry.target);
    }
    const current = tiles.find((link) => {
      const article = document.getElementById(`board-${link.getAttribute("data-session-board")}`);
      return article && visible.has(article) && isUnread(link);
    });
    if (current) updateCurrent(current);
  }, { threshold: 0.4 });
  for (const card of document.querySelectorAll("[data-feed-cards] > article")) observer.observe(card);
}

if (globalThis.location.hash === "#session-finished") document.getElementById("session-finished")?.focus();
