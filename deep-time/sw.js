const CACHE_NAME = "deep-time-cypress-v5";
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
  "./assets/audio/tonight.mp3",
  "./ice-age/",
  "./ice-age/index.html",
  "./ice-age/style.css",
  "./ice-age/main.js",
  "./ice-age/sky.js",
  "./ice-age/fauna.js",
  "./ice-age/vegetation.js",
  "./ice-age/audio.js",
  "./ice-age/assets/terrain_1024.png",
  "./ice-age/assets/terrain_1024_meta.json",
  "./ice-age/assets/hdri/spruit_sunrise_1k.hdr",
  "./ice-age/assets/textures/grass_diff_1k.jpg",
  "./ice-age/assets/textures/grass_nor_1k.jpg",
  "./ice-age/assets/textures/grass_rough_1k.jpg",
  "./ice-age/assets/textures/rock_diff_1k.jpg",
  "./ice-age/assets/textures/rock_nor_1k.jpg",
  "./ice-age/assets/textures/rock_rough_1k.jpg",
  "./ice-age/assets/textures/gravel_diff_1k.jpg",
  "./ice-age/assets/textures/gravel_nor_1k.jpg",
  "./ice-age/assets/textures/gravel_rough_1k.jpg",
  "./ice-age/assets/textures/snow_diff_1k.jpg",
  "./ice-age/assets/textures/snow_nor_1k.jpg",
  "./ice-age/assets/textures/snow_rough_1k.jpg",
  "./ice-age/assets/models/columbian_mammoth.glb",
  "./ice-age/assets/models/ancient_bison.glb",
  "./ice-age/assets/models/dire_wolf.glb",
  "./ice-age/assets/models/pleistocene_horse.glb",
  "./ice-age/assets/models/condor.glb",
  "./ice-age/assets/models/tree_small_02.glb",
  "./ice-age/assets/models/island_tree_01.glb",
  "./ice-age/assets/models/shrub_01.glb",
  "./ice-age/assets/models/grass_medium_01.glb",
  "./ice-age/assets/models/boulder_01.glb",
  "./ice-age/lib/loaders/GLTFLoader.js",
  "./ice-age/lib/loaders/DRACOLoader.js",
  "./ice-age/lib/loaders/RGBELoader.js",
  "./ice-age/lib/utils/SkeletonUtils.js",
  "./ice-age/lib/utils/BufferGeometryUtils.js",
  "./ice-age/lib/draco/draco_decoder.js",
  "./ice-age/lib/draco/draco_decoder.wasm",
  "./ice-age/lib/draco/draco_wasm_wrapper.js",
  "./ice-age/lib/postprocessing/SMAAPass.js",
  "./ice-age/lib/shaders/SMAAShader.js",
  "./ice-age/lib/postprocessing/EffectComposer.js",
  "./ice-age/lib/postprocessing/Pass.js",
  "./ice-age/lib/postprocessing/RenderPass.js",
  "./ice-age/lib/postprocessing/ShaderPass.js",
  "./ice-age/lib/postprocessing/UnrealBloomPass.js",
  "./ice-age/lib/postprocessing/OutputPass.js",
  "./ice-age/lib/postprocessing/MaskPass.js",
  "./ice-age/lib/shaders/CopyShader.js",
  "./ice-age/lib/shaders/LuminosityHighPassShader.js",
  "./ice-age/lib/shaders/OutputShader.js"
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
