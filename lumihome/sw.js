const CACHE = "lumihome-v2.2.0";
const ASSETS = [
  "./",
  "./index.html",
  "./style.css?v=2.2.0",
  "./app.js?v=2.2.0",
  "./spatial.js",
  "./detector.js",
  "./detector.worker.js",
  "./thumbdb.js",
  "./fetch.js",
  "./THIRD_PARTY_LICENSES.md",
  "./pet.js",
  "./pet3d.js",
  "./house.js",
  "./audio.js",
  "./manifest.webmanifest",
  "./lib/three.module.min.js",
  "./assets/room-backdrop.jpg",
  "./icon-192.png",
  "./icon-512.png"
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(ASSETS.map((u) => c.add(new Request(u, { cache: "reload" })).catch(() => {})))));
  self.skipWaiting();
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});
// Network-first so new builds reach the phone; cache is the offline fallback (also caches vendored ML model/WASM lazily).
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request, { cache: "no-cache" }).then((res) => {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
      }
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((c) => c || caches.match("./index.html")))
  );
});
