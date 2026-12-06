export const offlineMessage = "You're offline. Reconnect to continue.";

// Copy saved themes from before the offline copy existed, using the server-rendered preference.
const readerTheme = document.documentElement.dataset.theme;
if ((readerTheme === "light" || readerTheme === "dark") && !/(?:^|;\s*)offline-theme=/.test(document.cookie)) {
  const secure = globalThis.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `offline-theme=${readerTheme}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
}

const registration = "serviceWorker" in navigator
  ? navigator.serviceWorker.register("/service-worker.js", { updateViaCache: "none" }).catch(() => undefined)
  : undefined;

/** @param {boolean | "get"} offlineDecks */
export async function offlineDeckPreference(offlineDecks) {
  if (!await registration) return null;
  const { active } = await navigator.serviceWorker.ready;
  if (!active) return null;
  return new Promise((resolve) => {
    const channel = new globalThis.MessageChannel();
    channel.port1.onmessage = ({ data }) => {
      channel.port1.close();
      resolve(typeof data === "boolean" ? data : null);
    };
    active.postMessage({ offlineDecks }, [channel.port2]);
  });
}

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
const offlineStatus = feedback?.querySelector("[data-offline-message]");

function syncOfflineStatus() {
  if (!feedback || !offlineStatus) return;
  feedback.toggleAttribute("hidden", navigator.onLine);
  offlineStatus.textContent = navigator.onLine ? "" : offlineMessage;
}

syncOfflineStatus();
globalThis.addEventListener("offline", syncOfflineStatus);

/** @param {Event} event */
function requireConnection(event) {
  if (navigator.onLine) return;
  event.preventDefault();
  syncOfflineStatus();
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
  syncOfflineStatus();
  observeOfflineDecks(document);
});
