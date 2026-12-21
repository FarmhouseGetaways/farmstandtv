/* Caches the crawl wrap-up so the page reopens quickly.
   The tour URL redirects to the wrap-up. Live stand data stays on the network. */
var CACHE = "xmas-crawl-15";
var SHELL = [
  "/crawl2026/",
  "/css/crawl.css?v=20261221a",
  "/js/crawl.js?v=20261221a",
  "/js/crawl-logic.js?v=20261219c",
  "/js/crawl-data.js?v=20261218j",
  "/js/crawl-install.js?v=20261221a",
  "/images/crawl/crawl-2026-icon-192.png",
  "/images/crawl/crawl-2026-icon-512.png",
  "/images/crawl/crawl-2026-apple-touch-icon.png",
  "/images/crawl/crawl-2026-favicon-32.png",
  "/images/crawl/crawl-2026-logo-512.webp"
];

function crawlPath(path) {
  if (path.indexOf("/crawl2026-preview-") === 0) return false;
  return path === "/crawl2026" || path.indexOf("/crawl2026/") === 0 ||
    path.indexOf("/css/crawl.css") === 0 ||
    path.indexOf("/js/crawl") === 0 ||
    path.indexOf("/images/crawl/") === 0;
}

function retiredTour(path) {
  return path === "/crawl2026/map" || path.indexOf("/crawl2026/map/") === 0 || path === "/crawl2026/map.html";
}

self.addEventListener("install", function (event) {
  event.waitUntil(caches.open(CACHE).then(function (cache) {
    return cache.addAll(SHELL);
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener("activate", function (event) {
  event.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) {
      return caches.delete(k);
    }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener("fetch", function (event) {
  var url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (retiredTour(url.pathname)) {
    event.respondWith(Response.redirect("/crawl2026/", 301));
    return;
  }
  if (!crawlPath(url.pathname)) return;
  if (url.pathname.indexOf("/data/") === 0) return;
  event.respondWith(fetch(event.request).then(function (res) {
    if (res && res.ok) {
      var copy = res.clone();
      caches.open(CACHE).then(function (cache) { cache.put(event.request, copy); });
    }
    return res;
  }).catch(function () {
    return caches.match(event.request);
  }));
});
