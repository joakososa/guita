// Service worker: caches the app shell so the app opens instantly and offline.
// Never caches /api (private data, and Access must see every API request).
// Bump VERSION whenever a shell file changes.

const VERSION = "guita-shell-v16";
// "/" and not "/index.html": the assets server redirects /index.html to /, and a redirected response cannot be
// used to answer a navigation (the app would not open offline).
const SHELL = [
  "/",
  "/app.js",
  "/fonts/archivo.woff2",
  "/lib/api.js",
  "/lib/format.js",
  "/lib/html.js",
  "/rules/buy.js",
  "/rules/categories.js",
  "/rules/credit.js",
  "/rules/days.js",
  "/rules/debts.js",
  "/rules/download.js",
  "/rules/draft.js",
  "/rules/expense.js",
  "/rules/first-categories.js",
  "/rules/learned.js",
  "/rules/month.js",
  "/rules/phrase.js",
  "/shell.js",
  "/store.js",
  "/styles.css",
  "/views/build.js",
  "/views/buy.js",
  "/views/cards.js",
  "/views/categories.js",
  "/views/category.js",
  "/views/days.js",
  "/views/debts.js",
  "/views/discarded.js",
  "/views/downloads.js",
  "/views/due.js",
  "/views/earlier.js",
  "/views/income.js",
  "/views/learned.js",
  "/views/lists.js",
  "/views/load.js",
  "/views/month.js",
  "/views/more.js",
  "/views/pieces.js",
  "/views/recurring.js",
  "/views/split.js",
  "/manifest.webmanifest",
  "/icons/favicon.svg",
  "/icons/wad-192.png",
  "/icons/wad-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(VERSION).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== VERSION).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) {
    return; // straight to the network
  }

  // Navigations: network first, so an expired Access session redirects to the login page.
  // Offline: the cached shell.
  if (event.request.mode === "navigate") {
    event.respondWith(fetch(event.request).catch(() => caches.match("/")));
    return;
  }

  // Shell files: cached copy at once, refreshed in the background.
  event.respondWith(
    caches.open(VERSION).then(async (cache) => {
      const cached = await cache.match(event.request);
      const fresh = fetch(event.request)
        .then((response) => {
          if (response.ok && response.type === "basic") cache.put(event.request, response.clone());
          return response;
        })
        .catch(() => cached);
      return cached ?? fresh;
    }),
  );
});
