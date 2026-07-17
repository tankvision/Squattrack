/* Squat Tracker service worker
 *
 * Strategy:
 *   - Page HTML  -> network first, fall back to cache when offline.
 *     This means a new index.html is picked up on the next online launch,
 *     so you never get stuck on an old version.
 *   - Icons etc. -> cache first (they rarely change and should load instantly).
 *
 * Bump VERSION when you change the cached assets. You do NOT need to bump it
 * just to update index.html — network-first handles that on its own.
 */

var VERSION = "v1";
var CACHE = "squats-" + VERSION;

var ASSETS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./icon.png",
  "./icon-192.png",
  "./icon-512.png",
  "./icon-maskable-512.png"
];

/* Pre-cache everything on first install. */
self.addEventListener("install", function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      // addAll fails the whole install if any one file 404s, so add
      // them individually and tolerate misses.
      return Promise.all(
        ASSETS.map(function (url) {
          return c.add(url).catch(function () {});
        })
      );
    })
  );
});

/* Drop old caches, then take control of open pages. */
self.addEventListener("activate", function (e) {
  e.waitUntil(
    caches
      .keys()
      .then(function (keys) {
        return Promise.all(
          keys.map(function (k) {
            if (k !== CACHE) return caches.delete(k);
          })
        );
      })
      .then(function () {
        return self.clients.claim();
      })
  );
});

self.addEventListener("fetch", function (e) {
  var req = e.request;

  if (req.method !== "GET") return;

  var url;
  try {
    url = new URL(req.url);
  } catch (err) {
    return;
  }
  if (url.origin !== self.location.origin) return;

  var isPage =
    req.mode === "navigate" ||
    (req.headers.get("accept") || "").indexOf("text/html") > -1;

  if (isPage) {
    /* Network first: always try for a fresh page, fall back to cache offline. */
    e.respondWith(
      fetch(req)
        .then(function (res) {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) {
            c.put(req, copy).catch(function () {});
          });
          return res;
        })
        .catch(function () {
          return caches.match(req).then(function (hit) {
            return hit || caches.match("./index.html");
          });
        })
    );
    return;
  }

  /* Cache first for everything else. */
  e.respondWith(
    caches.match(req).then(function (hit) {
      if (hit) return hit;
      return fetch(req)
        .then(function (res) {
          if (res && res.status === 200 && res.type === "basic") {
            var copy = res.clone();
            caches.open(CACHE).then(function (c) {
              c.put(req, copy).catch(function () {});
            });
          }
          return res;
        })
        .catch(function () {
          return hit;
        });
    })
  );
});

/* Lets the page tell a waiting worker to activate immediately. */
self.addEventListener("message", function (e) {
  if (e.data === "skipWaiting") self.skipWaiting();
});
