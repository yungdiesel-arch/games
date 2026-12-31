const CACHE_NAME = "deep-time-cypress-v2";
const PRECACHE = [
  "./",
  "./index.html",
  "./style.css",
  "./app.js",
  "./sky.js",
  "./soundscape.js",
  "./manifest.json",
  "./icon-192.png",
  "./icon-512.png",
  "./lib/three.module.min.js",
  "./assets/terrain_256.bin",
  "./assets/terrain_meta.json",
  "./assets/research.json",
  "./assets/og-preview.jpg",
  "./assets/audio/narration_manifest.json",
  "./assets/art/cretaceous.jpg",
  "./assets/art/miocene.jpg",
  "./assets/art/pleistocene.jpg",
  "./assets/art/tongva.jpg",
  "./assets/art/rancho.jpg",
  "./assets/art/oil_boom.jpg",
  "./assets/art/dairy.jpg",
  "./assets/art/suburbs.jpg",
  "./assets/art/tonight.jpg",
  "./assets/art/modern_day.jpg",
  "./assets/audio/cretaceous.mp3",
  "./assets/audio/miocene.mp3",
  "./assets/audio/pleistocene.mp3",
  "./assets/audio/tongva.mp3",
  "./assets/audio/rancho.mp3",
  "./assets/audio/oil_boom.mp3",
  "./assets/audio/dairy.mp3",
  "./assets/audio/suburbs.mp3",
  "./assets/audio/tonight.mp3"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((resp) => {
        if (resp && resp.status === 200 && resp.type === "basic") {
          const copy = resp.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return resp;
      }).catch(() => cached);
    })
  );
});
