export const offlineMessage = "You're offline. Reconnect to continue.";

const registration = "serviceWorker" in navigator
  ? navigator.serviceWorker.register("/service-worker.js", { updateViaCache: "none" }).catch(() => undefined)
  : undefined;

/** @param {Element} deck */
async function rememberDeck(deck) {
  const registered = await registration;
  const status = deck.querySelector("[data-offline-deck]");
  if (!registered || !status || !navigator.onLine) return;

  const { active } = await navigator.serviceWorker.ready;
  const channel = new globalThis.MessageChannel();
  channel.port1.onmessage = ({ data }) => {
    if (data === true) status.textContent = "Available offline";
    channel.port1.close();
  };
  active?.postMessage({ paper: deck.getAttribute("data-paper") }, [channel.port2]);
}

const visibleDecks = registration && globalThis.IntersectionObserver && new globalThis.IntersectionObserver((entries) => {
  if (!navigator.onLine) return;
  for (const { isIntersecting, target } of entries) {
    if (!isIntersecting) continue;
    visibleDecks?.unobserve(target);
    void rememberDeck(target).catch(() => {});
  }
}, { threshold: 0.25 });

/** @param {ParentNode} root */
export function observeOfflineDecks(root) {
  if (!visibleDecks) return;
  root.querySelectorAll("[data-paper]").forEach((deck) => visibleDecks.observe(deck));
}

const feedback = document.querySelector("[data-offline-feedback]");

/** @param {Event} event */
function requireConnection(event) {
  if (navigator.onLine) return;
  event.preventDefault();
  if (feedback) feedback.textContent = offlineMessage;
}

document.addEventListener("submit", (event) => {
  if (event.target instanceof globalThis.HTMLFormElement && event.target.method === "post") {
    requireConnection(event);
  }
});

document.addEventListener("click", (event) => {
  const link = event.target instanceof globalThis.Element && event.target.closest("a[href]");
  if (link instanceof globalThis.HTMLAnchorElement &&
      /^https?:$/.test(link.protocol) && link.origin !== globalThis.location.origin) {
    requireConnection(event);
  }
});

globalThis.addEventListener("online", () => {
  if (feedback) feedback.textContent = "";
  observeOfflineDecks(document);
});
