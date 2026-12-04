/* PleyApp service worker: network-first shell cache with optional FCM support. */
var CACHE = "pley-v8";
var SHELL = [
  "/", "/index.html", "/manifest.json",
  "/css/base.css", "/css/components.css", "/css/pages.css", "/css/reviews.css", "/css/account.css", "/css/responsive.css",
  "/js/config.js", "/js/firebase.js", "/js/store.js", "/js/art.js", "/js/ui.js",
  "/js/share.js", "/js/home.js", "/js/search.js", "/js/preview.js", "/js/reviews.js", "/js/account.js", "/js/app.js",
  "/data/apps.js", "/data/pleyapp-logo.jpg"
];

var messaging = null;
try {
  importScripts("/js/firebase-config.js");
  importScripts("https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js");
  importScripts("https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js");
  var cfg = self.__PLEY_FIREBASE_CONFIG__ || {};
  if (self.firebase && cfg.apiKey && cfg.projectId && !firebase.apps.length) {
    firebase.initializeApp(cfg);
    if (firebase.messaging) {
      messaging = firebase.messaging();
      messaging.onBackgroundMessage(function (payload) {
        var n = payload.notification || {};
        self.registration.showNotification(n.title || "PleyApp", {
          body: n.body || "",
          icon: "/data/pleyapp-logo.jpg",
          data: { url: (payload.fcmOptions && payload.fcmOptions.link) || "/" }
        });
      });
    }
  }
} catch (e) {
  // Push is optional; the offline cache and navigation handling still work.
  console.warn("PleyApp background messaging unavailable:", e && e.message);
}

self.addEventListener("install", function (event) {
  event.waitUntil(caches.open(CACHE).then(function (cache) {
    return cache.addAll(SHELL);
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener("activate", function (event) {
  event.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (key) { return key !== CACHE; }).map(function (key) { return caches.delete(key); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener("fetch", function (event) {
  var request = event.request;
  if (request.method !== "GET") return;
  var url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(fetch(request).then(function (response) {
    if (response && response.ok) {
      var copy = response.clone();
      caches.open(CACHE).then(function (cache) { cache.put(request, copy); }).catch(function () {});
    }
    return response;
  }).catch(function () {
    return caches.match(request).then(function (cached) {
      if (cached) return cached;
      if (request.mode === "navigate") return caches.match("/index.html");
      return new Response("Offline", { status: 503, headers: { "Content-Type": "text/plain" } });
    });
  }));
});

self.addEventListener("notificationclick", function (event) {
  event.notification.close();
  var target = event.notification.data && event.notification.data.url || "/";
  event.waitUntil(self.clients.openWindow(target));
});
