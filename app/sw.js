// Service worker: caches the app's own files so the dashboard installs as a PWA and works offline.
// It only ever handles requests for the app's code. The uploaded workbook is read with the File API
// in the page and never passes through here, and nothing is sent anywhere.
//
// Bump VERSION whenever app files change so users get the update.
const VERSION = "cleancar-v20";
const FILES = [
  "./",
  "index.html",
  "manifest.webmanifest",
  "css/styles.css",
  "js/main.js",
  "js/format.js",
  "js/theme.js",
  "js/theme-boot.js",
  "js/xlsx-reader.js",
  "js/statements.js",
  "js/wacc.js",
  "js/wacc-ui.js",
  "js/forecast.js",
  "js/forecast-ui.js",
  "js/compare-chart.js",
  "js/working-capital.js",
  "js/working-capital-ui.js",
  "js/summary.js",
  "js/summary-ui.js",
  "js/company.js",
  "js/company-ui.js",
  "fonts/newsreader-latin-600-normal.woff2",
  "fonts/newsreader-latin-700-normal.woff2",
  "fonts/ibm-plex-sans-latin-400-normal.woff2",
  "fonts/ibm-plex-sans-latin-500-normal.woff2",
  "fonts/ibm-plex-sans-latin-600-normal.woff2",
  "fonts/ibm-plex-sans-latin-700-normal.woff2",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon-maskable-512.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => Promise.all(FILES.map((f) => c.add(new Request(f, { cache: "reload" }))))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Network first (so a new deploy shows up right away), falling back to the cache when offline.
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    // "no-cache" makes the browser check with the server first, so new CSS and JS always arrive together.
    fetch(req, { cache: "no-cache" })
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || caches.match("index.html")))
  );
});
