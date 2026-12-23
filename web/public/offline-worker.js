const worker = /** @type {ServiceWorkerGlobalScope & { searxivRelease: string }} */ (/** @type {unknown} */ (globalThis));
const cachePrefix = "searxiv-offline-";
const cacheName = cachePrefix + worker.searxivRelease;
const preferenceCache = "searxiv-device-preferences";
const offlineDisabled = "/offline-decks-disabled";
const shell = [
  "/shell.css", "/carousel.css", "/cover.css", "/rich-slides.css", "/text-slides.css", "/carousel.js", "/slide-motion.js", "/figure-zoom.js", "/offline.js",
  "/likes.js", "/saves.js", "/collections.js", "/write-feedback.js", "/reading-progress.js", "/share.js", "/shortcuts.js", "/offline-theme.js",
  "/downloads.js", "/share-sheet.css", "/sign-in-sheet.css",
  "/fonts/besley.woff2", "/fonts/besley-italic.woff2", "/fonts/archivo.woff2", "/fonts/jetbrains-mono.woff2",
  "/icons/searxiv.svg", "/reader-sheets.css", "/reader-sheets.js", "/quiet-states.css", "/shortcuts.css",
  "/flags.css", "/flags.js",
];
const paperPath = /^\/p\/(?:\d{4}\.\d{4,5}|[a-z-]+(?:\.[a-z]{2})?%2f\d{7})$/i;
const recentDeckLimit = 10;
let pendingSave = Promise.resolve(false);

/** @param {string} path */
function publicRequest(path) {
  return new Request(path, { credentials: "omit", redirect: "error", cache: "no-store" });
}

async function previousCaches() {
  return (await caches.keys()).filter((name) => name.startsWith(cachePrefix) && name !== cacheName);
}

async function installOfflineReader() {
  const previousName = (await previousCaches()).at(-1);
  const files = await Promise.all(shell.map((path) => fetch(publicRequest(path))));
  if (!files.every(allowsOfflineCopy)) throw new Error("The offline reader needs public shell assets.");

  const cache = await caches.open(cacheName);
  try {
    await Promise.all(shell.map((path, index) => cache.put(path, files[index])));
    if (!previousName) return;
    const previous = await caches.open(previousName);
    for (const path of (await cachedPaths(previous)).filter((path) => paperPath.test(path))) {
      await rememberDeck(cache, path);
    }
  } catch (error) {
    await caches.delete(cacheName);
    throw error;
  }
}

async function activateOfflineReader() {
  await Promise.all((await previousCaches()).map((name) => caches.delete(name)));
  await worker.clients.claim();
}

worker.addEventListener("install", (event) => event.waitUntil(installOfflineReader()));
worker.addEventListener("activate", (event) => event.waitUntil(activateOfflineReader()));

/** @param {Response} response */
function allowsOfflineCopy(response) {
  const policy = response.headers.get("Cache-Control") ?? "";
  return response.status === 200 && /\bpublic\b/i.test(policy) && !/\b(?:private|no-store)\b/i.test(policy);
}

/** @param {Response} [response] */
function figurePaths(response) {
  return /** @type {string[]} */ (JSON.parse(response?.headers.get("X-Searxiv-Deck-Figures") ?? "[]"));
}

/** @param {Cache} cache */
async function cachedPaths(cache) {
  return (await cache.keys()).map(({ url }) => new URL(url).pathname);
}

/** @param {Cache} cache @param {number} [limit] */
async function trimRecentDecks(cache, limit = recentDeckLimit) {
  const paths = await cachedPaths(cache);
  const papers = paths.filter((path) => paperPath.test(path));
  const cutoff = Math.max(0, papers.length - limit);
  const kept = await Promise.all(papers.slice(cutoff).map((path) => cache.match(path)));
  const usedFigures = new Set(kept.flatMap(figurePaths));
  const removed = [
    ...papers.slice(0, cutoff),
    ...paths.filter((path) => path.startsWith("/figures/") && !usedFigures.has(path)),
  ];
  await Promise.all(removed.map((path) => cache.delete(path)));
}

/** @param {Cache} cache @param {string} paper */
async function rememberDeck(cache, paper) {
  if (!await keepsRecentDecks()) return false;
  const response = await fetch(publicRequest(`/offline/decks${paper.slice(2)}`));
  if (response.status === 404 && await cache.delete(paper)) await trimRecentDecks(cache);
  if (!response.headers.has("X-Searxiv-Deck-Title") || !allowsOfflineCopy(response)) return false;

  const figures = figurePaths(response);
  const images = await Promise.all(figures.map((path) => fetch(publicRequest(path))));
  if (images.some((image) => !allowsOfflineCopy(image) || !image.headers.get("Content-Type")?.startsWith("image/"))) {
    return false;
  }
  try {
    for (const [index, path] of figures.entries()) await cache.put(path, images[index]);
    await cache.put(paper, response);
  } finally {
    await trimRecentDecks(cache);
  }
  return true;
}

async function keepsRecentDecks() {
  return !(await caches.match(offlineDisabled, { cacheName: preferenceCache }));
}

/** @param {boolean | "get"} choice */
async function offlineDeckPreference(choice) {
  if (choice === "get") return keepsRecentDecks();
  const preferences = await caches.open(preferenceCache);
  if (choice) {
    await preferences.delete(offlineDisabled);
  } else {
    await preferences.put(offlineDisabled, new Response());
    await trimRecentDecks(await caches.open(cacheName), 0);
  }
  return choice;
}

worker.addEventListener("message", (event) => {
  const { paper, offlineDecks } = event.data ?? {};
  const task = offlineDecks === "get" || typeof offlineDecks === "boolean"
    ? pendingSave.then(() => offlineDeckPreference(offlineDecks))
    : typeof paper === "string" && paperPath.test(paper)
      ? pendingSave.then(async () => rememberDeck(await caches.open(cacheName), paper))
      : null;
  if (!task) return;
  pendingSave = task.catch(() => false);
  event.waitUntil(task.then(
    (value) => event.ports[0]?.postMessage(value),
    () => event.ports[0]?.postMessage(null),
  ));
});

/** @param {string} value */
function escapeHtml(value) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

/** @param {Cache} cache @param {boolean} home */
async function offlineHome(cache, home) {
  const links = [];
  for (const path of (await cachedPaths(cache)).reverse()) {
    if (!paperPath.test(path)) continue;
    const title = (await cache.match(path))?.headers.get("X-Searxiv-Deck-Title");
    if (title) links.push(`<li><a href="${path}">${escapeHtml(decodeURIComponent(title))}</a></li>`);
  }
  return new Response(`<!doctype html>
    <html lang="en">
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>Offline · searxiv</title>
        <script src="/offline-theme.js"></script>
        <link rel="stylesheet" href="/shell.css">
        <link rel="stylesheet" href="/quiet-states.css">
      </head>
      <body class="offline-page">
        <header><a class="shell-brand" href="/"><img src="/icons/searxiv.svg" alt="">searxiv</a></header>
        <main id="main-content">
          <p class="offline-band" role="status">You're offline. Reconnect to continue.</p>
          <h1>You're offline</h1>
          ${home ? "" : "<p>This page needs a connection. Reconnect and try again.</p>"}
          <h2>Recent decks</h2>
          ${links.length ? `<ul>${links.join("")}</ul>` : "<p>No decks available offline yet.</p>"}
        </main>
      </body>
    </html>`, {
    status: home ? 200 : 503,
    headers: {
      "Content-Type": "text/html; charset=UTF-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy": "default-src 'none'; style-src 'self'; script-src 'self'; font-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'",
    },
  });
}

/** @param {Cache} cache @param {string} pathname */
async function readCachedDeck(cache, pathname) {
  if (paperPath.test(pathname)) return cache.match(pathname);

  const separator = pathname.lastIndexOf("/");
  const paper = pathname.slice(0, separator);
  const slide = pathname.slice(separator + 1);
  if (!paperPath.test(paper) || !/^[1-9][0-9]*$/.test(slide)) return;

  const snapshot = await cache.match(paper);
  if (snapshot && Number(slide) <= Number(snapshot.headers.get("X-Searxiv-Deck-Slides"))) return snapshot;
}

worker.addEventListener("fetch", (event) => {
  const { request } = event;
  const { origin, pathname } = new URL(request.url);
  if (origin !== worker.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(fetch(request).then(async (response) => {
      if (response.headers.get("X-Searxiv-Deck-Unavailable") === "true") {
        const paper = paperPath.test(pathname) ? pathname : pathname.slice(0, pathname.lastIndexOf("/"));
        if (paperPath.test(paper)) {
          pendingSave = pendingSave.then(async () => {
            const cache = await caches.open(cacheName);
            if (await cache.delete(paper)) await trimRecentDecks(cache);
            return false;
          }).catch(() => false);
          await pendingSave;
        }
      }
      return response;
    }).catch(async () => {
      const cache = await caches.open(cacheName);
      const reading = request.method === "GET" && await keepsRecentDecks();
      return (reading && await readCachedDeck(cache, pathname))
        || offlineHome(cache, reading && pathname === "/");
    }));
  } else if (request.method === "GET" &&
      (shell.includes(pathname) || (request.destination === "image" && pathname.startsWith("/figures/")))) {
    event.respondWith(fetch(request).catch(async () => {
      const cache = await caches.open(cacheName);
      return (await cache.match(request)) ?? Response.error();
    }));
  }
});
