import * as THREE from "./lib/three.module.min.js";
import { getLiveSky } from "./sky.js";
import { SoundscapeEngine } from "./soundscape.js";

const WORLD_SIZE = 100;
const SHARE_URL = "https://yungdiesel-arch.github.io/games/deep-time/";

// Honest flat-basin elevation curve: flat coastal plain stays truly flat (Cypress ~15m),
// while Santa Ana Mountains (1,708m) rise dramatically without exaggerating the flatlands!
function elevToY(h) {
  if (h < 0) return h * 0.008;
  if (h <= 70) return h * 0.0055;
  return 70 * 0.0055 + (h - 70) * 0.0098;
}

// 9 Brighter, Richer Per-Era Presets
const ERA_STYLES = [
  // 0: Cretaceous (~100 Ma)
  {
    seaLevelM: 420, morph: 0.52,
    skyTop: "#143d61", skyHorizon: "#89bdd1", fog: "#326c85",
    waterDeep: "#0c4263", waterShallow: "#2fa9bd",
    low: "#265257", mid: "#5c6d63", high: "#877c6e", peak: "#bfb4a4",
    snow: 0.0, rivers: 0.0, pasture: 0.0, city: 0.0, stars: 0.05, rays: 0.65, amb: 0.60,
    lightDir: [0.58, 0.62, -0.42],
    cam: { az: -0.52, pol: 1.00, dist: 68, tx: -7, tz: -4 },
    landmarks: ["cypress", "santiago_peak"],
  },
  // 1: Miocene (~12 Ma)
  {
    seaLevelM: 215, morph: 0.74,
    skyTop: "#134b7a", skyHorizon: "#97d2e8", fog: "#3c83a6",
    waterDeep: "#094a75", waterShallow: "#2bc4d9",
    low: "#376e66", mid: "#878c62", high: "#a39474", peak: "#cfc3aa",
    snow: 0.0, rivers: 0.0, pasture: 0.0, city: 0.0, stars: 0.0, rays: 0.75, amb: 0.64,
    lightDir: [0.46, 0.76, -0.34],
    cam: { az: -0.68, pol: 1.02, dist: 64, tx: -8, tz: -4 },
    landmarks: ["cypress", "santiago_peak", "palos_verdes"],
  },
  // 2: Pleistocene (~18 ka)
  {
    seaLevelM: -120, morph: 1.0,
    skyTop: "#2b5882", skyHorizon: "#f2c98d", fog: "#98968a",
    waterDeep: "#104066", waterShallow: "#3891a8",
    low: "#859457", mid: "#a69763", high: "#8c7c66", peak: "#f2f7ff",
    snow: 1.0, rivers: 0.45, pasture: 0.0, city: 0.0, stars: 0.04, rays: 0.55, amb: 0.62,
    lightDir: [-0.62, 0.45, -0.40],
    cam: { az: -0.82, pol: 1.05, dist: 62, tx: -8, tz: -3 },
    landmarks: ["cypress", "santiago_peak", "palos_verdes", "coyote_hills"],
  },
  // 3: Tongva (~1000 CE)
  {
    seaLevelM: 0, morph: 1.0,
    skyTop: "#26537d", skyHorizon: "#f7bc7c", fog: "#878a82",
    waterDeep: "#0d446e", waterShallow: "#33a3b8",
    low: "#4e8753", mid: "#879458", high: "#968768", peak: "#c2b6a0",
    snow: 0.15, rivers: 1.0, pasture: 0.0, city: 0.0, stars: 0.08, rays: 0.72, amb: 0.64,
    lightDir: [0.76, 0.40, -0.34],
    cam: { az: -0.58, pol: 1.00, dist: 54, tx: -8, tz: -4 },
    landmarks: ["cypress", "puvungna", "coyote_creek", "santiago_peak"],
  },
  // 4: Rancho (1834)
  {
    seaLevelM: 0, morph: 1.0,
    skyTop: "#2865a0", skyHorizon: "#f2d8a8", fog: "#98a4a8",
    waterDeep: "#104c7d", waterShallow: "#38a4bd",
    low: "#b0a25e", mid: "#c2a866", high: "#9c8766", peak: "#cfc0a5",
    snow: 0.0, rivers: 0.58, pasture: 0.18, city: 0.0, stars: 0.0, rays: 0.45, amb: 0.66,
    lightDir: [0.38, 0.80, 0.25],
    cam: { az: -0.44, pol: 1.00, dist: 58, tx: -8, tz: -4 },
    landmarks: ["cypress", "puvungna", "coyote_hills", "santiago_peak"],
  },
  // 5: 1921 Oil Boom
  {
    seaLevelM: 0, morph: 1.0,
    skyTop: "#2e3660", skyHorizon: "#f0995b", fog: "#876359",
    waterDeep: "#0e3052", waterShallow: "#2f7894",
    low: "#8a7c4d", mid: "#9e8554", high: "#876e57", peak: "#baa38b",
    snow: 0.0, rivers: 0.35, pasture: 0.35, city: 0.14, stars: 0.18, rays: 0.80, amb: 0.58,
    lightDir: [-0.78, 0.28, 0.30],
    cam: { az: -0.74, pol: 1.02, dist: 56, tx: -12, tz: -2 },
    landmarks: ["cypress", "signal_hill", "port_lb", "knotts"],
  },
  // 6: Dairy City (1956)
  {
    seaLevelM: 0, morph: 1.0,
    skyTop: "#2f6fa8", skyHorizon: "#fae0ad", fog: "#a0a8ab",
    waterDeep: "#125082", waterShallow: "#3aa3bd",
    low: "#5d9454", mid: "#969e63", high: "#94856c", peak: "#c7baaa",
    snow: 0.0, rivers: 0.32, pasture: 1.0, city: 0.08, stars: 0.0, rays: 0.50, amb: 0.68,
    lightDir: [0.62, 0.58, 0.22],
    cam: { az: -0.48, pol: 1.00, dist: 48, tx: -8, tz: -3 },
    landmarks: ["cypress", "racetrack", "knotts", "santiago_peak"],
  },
  // 7: 1970s Freeways & Suburbs
  {
    seaLevelM: 0, morph: 1.0,
    skyTop: "#1a234d", skyHorizon: "#e08158", fog: "#59445c",
    waterDeep: "#0c2440", waterShallow: "#27627d",
    low: "#3c4357", mid: "#5c5763", high: "#6b6163", peak: "#8f827f",
    snow: 0.0, rivers: 0.14, pasture: 0.1, city: 0.62, stars: 0.42, rays: 0.45, amb: 0.46,
    lightDir: [-0.82, 0.24, 0.35],
    cam: { az: -0.68, pol: 1.02, dist: 52, tx: -7, tz: -3 },
    landmarks: ["cypress", "cypress_college", "racetrack", "long_beach", "knotts"],
  },
  // 8: Tonight & 2100+
  {
    seaLevelM: 0, morph: 1.0,
    skyTop: "#050b1c", skyHorizon: "#162f54", fog: "#0b182e",
    waterDeep: "#051429", waterShallow: "#123d61",
    low: "#141f33", mid: "#1d2a40", high: "#263347", peak: "#41526b",
    snow: 0.0, rivers: 0.12, pasture: 0.0, city: 1.0, stars: 1.0, rays: 0.0, amb: 0.32,
    lightDir: [0.3, 0.65, -0.5],
    cam: { az: -0.56, pol: 0.94, dist: 62, tx: -8, tz: -2 },
    landmarks: ["cypress", "seal_beach", "long_beach", "port_lb", "palos_verdes", "santiago_peak"],
  },
];

const cA = new THREE.Color();
const cB = new THREE.Color();
function lerpColor(hexA, hexB, f, out = new THREE.Color()) {
  cA.set(hexA); cB.set(hexB);
  return out.copy(cA).lerp(cB, f);
}
function lerp(a, b, f) { return a + (b - a) * f; }
function formatTime(sec) {
  if (!isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}

// App State
let research = null;
let terrainMeta = null;
let heightsData = null;
let narrationManifest = {};
let soundscape = new SoundscapeEngine();
let narrationAudio = new Audio();
narrationAudio.preload = "auto";
narrationAudio.setAttribute("playsinline", "true");

let webglOk = true;
let started = false;
let currentEraIdx = 0;
let sliderPos = 0;
let targetSliderPos = 0;
let futureSlrM = 0;
let autoTour = false;
let soundMuted = false;
let flyMode = false;
let pinDropMode = false;
let tvnActive = false;
let myPin = null; // { u, v, elev_m } — 100% localStorage only

const camState = {
  az: -0.52, pol: 1.00, dist: 68, tx: -7, tz: -4,
  targetAz: -0.52, targetPol: 1.00, targetDist: 68, targetTx: -7, targetTz: -4,
  userInteracting: false, autoRotateOffset: 0,
};

// DOM Refs
const $ = (id) => document.getElementById(id);
const canvas = $("scene");
const webglFallback = $("webgl-fallback");
const fallbackImg = $("fallback-img");
const landmarkLayer = $("landmark-layer");
const splashEl = $("splash");
const btnBegin = $("btn-begin");
const hudTop = $("hud-top");
const hudYear = $("hud-year");
const hudTitle = $("hud-title");
const hudSub = $("hud-sub");
const telemetryText = $("telemetry-text");
const toolRail = $("tool-rail");
const btnFly = $("btn-fly");
const btnHome = $("btn-home");
const btnPin = $("btn-pin");
const btnQuiz = $("btn-quiz");
const pinBanner = $("pin-banner");
const pinBannerText = $("pin-banner-text");
const btnPinClear = $("btn-pin-clear");
const btnPinDone = $("btn-pin-done");
const landmarkCard = $("landmark-card");
const lmCardTag = $("lm-card-tag");
const lmCardTitle = $("lm-card-title");
const lmCardSummary = $("lm-card-summary");
const lmCardFact = $("lm-card-fact");
const lmCardSrc = $("lm-card-src");
const lmCardClose = $("lm-card-close");
const captionBar = $("caption-bar");
const captionText = $("caption-text");
const toastEl = $("toast");
const bottomDock = $("bottom-dock");
const storyDrawer = $("story-drawer");
const drawerHandle = $("drawer-handle");
const eraArt = $("era-art");
const artCard = $("art-card");
const artOverlay = $("art-overlay");
const tvnNowWrap = $("tvn-now-wrap");
const tvnDivider = $("tvn-divider");
const tvnLabels = $("tvn-labels");
const tvnThenLbl = $("tvn-then-lbl");
const tvnRange = $("tvn-range");
const btnTvnToggle = $("btn-tvn-toggle");
const btnNarrate = $("btn-narrate");
const narratePlayIcon = $("narrate-play-icon");
const narratePauseIcon = $("narrate-pause-icon");
const narrateLabel = $("narrate-label");
const audioProgress = $("audio-progress");
const audioTime = $("audio-time");
const depthGrid = $("depth-grid");
const futurePanel = $("future-panel");
const futureSlider = $("future-slider");
const futureVal = $("future-val");
const factsList = $("facts-list");
const timeSlider = $("time-slider");
const timelineNodes = $("timeline-nodes");
const btnTour = $("btn-tour");
const btnSound = $("btn-sound");
const iconSoundOn = $("icon-sound-on");
const iconSoundOff = $("icon-sound-off");
const btnShare = $("btn-share");
const btnSources = $("btn-sources");
const lightbox = $("lightbox");
const lightboxImg = $("lightbox-img");
const lightboxCap = $("lightbox-cap");
const lightboxClose = $("lightbox-close");
const quizModal = $("quiz-modal");
const quizBody = $("quiz-body");
const quizClose = $("quiz-close");
const sourcesModal = $("sources-modal");
const sourcesContent = $("sources-content");
const sourcesClose = $("sources-close");

// Three.js Globals
let renderer, scene, camera, raycaster;
let terrainMesh, terrainMat, waterMat, waterMesh, skyMat, starsPoints, celestialOrb, godRaysMesh;
let beaconGroup, beaconRing1, beaconRing2;
let myPinMesh = null;
let myPinEl = null;
let landmarkEls = {};
let landmarkWorldPos = {};
let lifeGroups = {};
let weatherPoints = null;
let meteorMesh = null;
let meteorTimer = 0;

let toastTimer = null;
function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.add("hidden"), 2600);
}

async function boot() {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }

  const [resJson, metaJson, manJson, demBuf] = await Promise.all([
    fetch("./assets/research.json").then((r) => r.json()),
    fetch("./assets/terrain_meta.json").then((r) => r.json()),
    fetch("./assets/audio/narration_manifest.json").then((r) => r.json()),
    fetch("./assets/terrain_256.bin").then((r) => r.arrayBuffer()),
  ]);

  research = resJson;
  terrainMeta = metaJson;
  heightsData = new Int16Array(demBuf);
  for (const m of manJson) narrationManifest[m.id] = m;

  try {
    initScene(heightsData, terrainMeta);
  } catch (e) {
    webglOk = false;
    webglFallback.classList.remove("hidden");
  }

  // Restore saved local-only personal pin if present
  try {
    const saved = localStorage.getItem("deep_time_my_pin_v2");
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed && typeof parsed.u === "number") placeMyPin(parsed.u, parsed.v, false);
    }
  } catch {}

  buildTimelineUI();
  buildSourcesModal();
  bindEvents();
  selectEra(0, false);
  if (webglOk) animate();
}

function uvToWorld(u, v, elevM = 0) {
  return new THREE.Vector3((u - 0.5) * WORLD_SIZE, elevToY(elevM), (v - 0.5) * WORLD_SIZE);
}

function sampleElev(u, v) {
  const N = terrainMeta.grid;
  const ix = Math.max(0, Math.min(N - 1, Math.round(u * (N - 1))));
  const iy = Math.max(0, Math.min(N - 1, Math.round(v * (N - 1))));
  return heightsData[iy * N + ix];
}

function initScene(heights, meta) {
  const lowPower = navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4;
  renderer = new THREE.WebGLRenderer({ canvas, antialias: !lowPower, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, lowPower ? 1.5 : 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 0.5, 600);
  raycaster = new THREE.Raycaster();

  // 1. Sky Dome
  skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: {
      uTop: { value: new THREE.Color("#143d61") },
      uHorizon: { value: new THREE.Color("#89bdd1") },
    },
    vertexShader: `
      varying vec3 vPos;
      void main() { vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: `
      uniform vec3 uTop; uniform vec3 uHorizon; varying vec3 vPos;
      void main() {
        float h = clamp(normalize(vPos).y * 1.4, 0.0, 1.0);
        vec3 col = mix(uHorizon, uTop, pow(h, 0.62));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(260, 32, 20), skyMat));

  // 2. Volumetric-Style Atmospheric God Rays Plane
  const rayMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uIntensity: { value: 0.6 }, uTime: { value: 0 } },
    vertexShader: `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: `
      uniform float uIntensity; uniform float uTime; varying vec2 vUv;
      void main() {
        float beam1 = pow(max(0.0, sin((vUv.x * 5.0 + vUv.y * 1.6) * 3.14159 + uTime * 0.12)), 6.0);
        float beam2 = pow(max(0.0, sin((vUv.x * 8.0 + vUv.y * 2.1) * 3.14159 - uTime * 0.08)), 8.0);
        float fade = smoothstep(0.0, 0.4, vUv.y) * smoothstep(1.0, 0.15, vUv.y) * smoothstep(0.0, 0.25, vUv.x) * smoothstep(1.0, 0.75, vUv.x);
        float a = (beam1 * 0.11 + beam2 * 0.07) * fade * uIntensity;
        gl_FragColor = vec4(1.0, 0.90, 0.68, a);
      }
    `,
  });
  godRaysMesh = new THREE.Mesh(new THREE.PlaneGeometry(170, 85), rayMat);
  godRaysMesh.position.set(22, 34, -65);
  scene.add(godRaysMesh);

  // 3. Astronomical Starfield
  const starCount = 1400;
  const starPos = new Float32Array(starCount * 3);
  const starCol = new Float32Array(starCount * 3);
  let seed = 1337;
  const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  for (let i = 0; i < starCount; i++) {
    const theta = rand() * Math.PI * 2;
    const phi = Math.acos(rand() * 0.96 + 0.02);
    const r = 235;
    starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPos[i * 3 + 1] = r * Math.cos(phi);
    starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    const tint = rand();
    starCol[i * 3] = tint > 0.7 ? 1.0 : 0.84;
    starCol[i * 3 + 1] = tint > 0.35 ? 0.94 : 0.90;
    starCol[i * 3 + 2] = tint < 0.35 ? 1.0 : 0.82;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute("color", new THREE.BufferAttribute(starCol, 3));
  starsPoints = new THREE.Points(starGeo, new THREE.PointsMaterial({
    size: 1.5, vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false,
  }));
  scene.add(starsPoints);

  // Shooting Star / Meteor for Tonight Era
  const metGeo = new THREE.CylinderGeometry(0.05, 0.22, 16, 6);
  metGeo.rotateZ(Math.PI / 2.6);
  meteorMesh = new THREE.Mesh(metGeo, new THREE.MeshBasicMaterial({
    color: 0xdcf4ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  scene.add(meteorMesh);

  // 4. Celestial Orb
  celestialOrb = new THREE.Mesh(
    new THREE.SphereGeometry(5.8, 20, 20),
    new THREE.MeshBasicMaterial({ color: 0xfff0c8, transparent: true, opacity: 0.94 })
  );
  scene.add(celestialOrb);

  // 5. Real 256x256 Terrain Mesh
  const N = meta.grid;
  const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, N - 1, N - 1);
  geo.rotateX(-Math.PI / 2);
  const posAttr = geo.attributes.position;
  const elevAttr = new Float32Array(posAttr.count);
  const riverAttr = new Float32Array(posAttr.count);

  const riverSegs = [];
  for (const pts of Object.values(meta.rivers || {})) {
    for (let i = 0; i < pts.length - 1; i++) riverSegs.push([pts[i].u, pts[i].v, pts[i + 1].u, pts[i + 1].v]);
  }
  const distToSeg = (px, py, x1, y1, x2, y2) => {
    const dx = x2 - x1, dy = y2 - y1;
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy + 1e-9)));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  };

  for (let i = 0; i < posAttr.count; i++) {
    const ix = i % N, iy = Math.floor(i / N);
    const h = heights[iy * N + ix];
    elevAttr[i] = h;
    posAttr.setY(i, elevToY(h));
    const u = ix / (N - 1), v = iy / (N - 1);
    let minD = 99;
    for (let s = 0; s < riverSegs.length; s++) {
      const seg = riverSegs[s];
      const d = distToSeg(u, v, seg[0], seg[1], seg[2], seg[3]);
      if (d < minD) minD = d;
    }
    riverAttr[i] = h > -2 && h < 180 ? Math.max(0, 1.0 - minD / 0.015) : 0.0;
  }
  geo.setAttribute("aElev", new THREE.BufferAttribute(elevAttr, 1));
  geo.setAttribute("aRiver", new THREE.BufferAttribute(riverAttr, 1));
  geo.computeVertexNormals();

  terrainMat = new THREE.ShaderMaterial({
    uniforms: {
      uMorph: { value: 1.0 },
      uSeaLevel: { value: 0.0 },
      uFutureSlr: { value: 0.0 },
      uAmb: { value: 0.62 },
      uLightDir: { value: new THREE.Vector3(0.5, 0.7, -0.4).normalize() },
      uFogColor: { value: new THREE.Color("#326c85") },
      uLow: { value: new THREE.Color("#4e8753") },
      uMid: { value: new THREE.Color("#879458") },
      uHigh: { value: new THREE.Color("#968768") },
      uPeak: { value: new THREE.Color("#c2b6a0") },
      uSnow: { value: 0.0 },
      uRivers: { value: 0.0 },
      uPasture: { value: 0.0 },
      uCity: { value: 0.0 },
      uTime: { value: 0.0 },
    },
    vertexShader: `
      attribute float aElev;
      attribute float aRiver;
      uniform float uMorph;
      varying float vElev;
      varying float vRiver;
      varying vec3 vNormal;
      varying vec3 vWorldPos;
      varying vec2 vUv;

      float elevCurve(float h) {
        if (h < 0.0) return h * 0.008;
        if (h <= 70.0) return h * 0.0055;
        return 0.385 + (h - 70.0) * 0.0098;
      }

      void main() {
        vUv = uv;
        vRiver = aRiver;
        float ancientElev = aElev < 0.0 ? aElev * 0.75 : aElev * mix(0.68, 1.0, uMorph) - (1.0 - uMorph) * 58.0;
        vElev = mix(ancientElev, aElev, uMorph);
        vec3 p = position;
        p.y = elevCurve(vElev);
        vNormal = normalize(normalMatrix * normal);
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uSeaLevel;
      uniform float uFutureSlr;
      uniform float uAmb;
      uniform vec3 uLightDir;
      uniform vec3 uFogColor;
      uniform vec3 uLow; uniform vec3 uMid; uniform vec3 uHigh; uniform vec3 uPeak;
      uniform float uSnow; uniform float uRivers; uniform float uPasture; uniform float uCity; uniform float uTime;

      varying float vElev; varying float vRiver; varying vec3 vNormal; varying vec3 vWorldPos; varying vec2 vUv;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      void main() {
        float h = vElev;
        vec3 n = normalize(vNormal);
        float diff = max(dot(n, normalize(uLightDir)), 0.0);
        float slope = 1.0 - clamp(n.y, 0.0, 1.0);

        vec3 col = mix(uLow, uMid, smoothstep(14.0, 220.0, h));
        col = mix(col, uHigh, smoothstep(220.0, 820.0, h));
        col = mix(col, uPeak, smoothstep(820.0, 1520.0, h));
        col = mix(col, uHigh * 0.84, smoothstep(0.18, 0.55, slope) * 0.48);

        // Ice Age snow
        if (uSnow > 0.01) {
          float snowMask = smoothstep(880.0, 1340.0, h) * (1.0 - smoothstep(0.35, 0.72, slope));
          col = mix(col, vec3(0.95, 0.98, 1.0), snowMask * uSnow);
        }

        // Dairy City patchwork
        if (uPasture > 0.01 && h > 2.0 && h < 75.0) {
          float r = hash21(floor(vUv * 56.0));
          vec3 patchCol = mix(vec3(0.28, 0.58, 0.28), vec3(0.72, 0.74, 0.38), r);
          float mask = smoothstep(75.0, 20.0, h) * smoothstep(1.0, 5.0, h);
          col = mix(col, patchCol, mask * uPasture * 0.56);
        }

        // Rivers & willow wetlands
        if (uRivers > 0.01 && vRiver > 0.02) {
          col = mix(col, vec3(0.24, 0.58, 0.30), smoothstep(0.05, 0.45, vRiver) * uRivers * 0.65);
          col = mix(col, vec3(0.22, 0.70, 0.85), smoothstep(0.55, 0.92, vRiver) * uRivers * 0.94);
        }

        // Subtle underwater caustic shimmer & shoreline foam
        float subDepth = uSeaLevel - h;
        if (subDepth > 0.0) {
          float caust = sin(vWorldPos.x * 1.4 + uTime * 1.8) * cos(vWorldPos.z * 1.3 - uTime * 1.4);
          col += vec3(0.08, 0.22, 0.26) * max(0.0, caust) * smoothstep(180.0, 0.0, subDepth) * 0.45;
          col = mix(col, vec3(0.05, 0.20, 0.30), smoothstep(0.0, 260.0, subDepth) * 0.62);
        }
        // Shoreline foam halo
        float shore = 1.0 - smoothstep(0.0, 14.0, abs(subDepth));
        col = mix(col, vec3(0.86, 0.95, 0.98), shore * 0.28 * (1.0 - uCity * 0.6));

        // Brighter hemisphere + directional sun lighting
        col *= (uAmb + diff * (1.18 - uAmb * 0.65));

        // Fine LAX-approach night city lights
        if (uCity > 0.01 && h > 2.5 && h < 170.0) {
          vec2 maj = abs(fract(vUv * 42.0) - 0.5);
          float arterial = smoothstep(0.475, 0.498, max(maj.x, maj.y));
          vec2 minG = abs(fract(vUv * 145.0) - 0.5);
          float street = smoothstep(0.465, 0.497, max(minG.x, minG.y)) * 0.45;
          float sp = hash21(floor(vUv * 360.0));
          float twinkle = 0.78 + 0.22 * sin(uTime * 2.4 + sp * 40.0);
          float dots = smoothstep(0.83, 0.99, sp) * twinkle;
          float plainMask = smoothstep(170.0, 38.0, h) * smoothstep(2.0, 6.5, h) * (1.0 - smoothstep(0.14, 0.30, slope));
          vec3 lights = vec3(1.0, 0.72, 0.32) * (arterial * 0.98 + street * 0.55) + mix(vec3(1.0, 0.72, 0.32), vec3(1.0, 0.95, 0.82), sp) * dots * 1.25;
          col += lights * plainMask * uCity * 0.92;
        }

        // Future Sea-Level Rise Flood Highlight
        if (uFutureSlr > 0.05 && h >= -1.0 && h <= uFutureSlr) {
          float pulse = 0.78 + 0.22 * sin(uTime * 3.0);
          col = mix(col, vec3(0.24, 0.90, 1.0) * pulse, 0.88);
        }

        float dist = length(cameraPosition - vWorldPos);
        col = mix(col, uFogColor, smoothstep(62.0, 195.0, dist) * 0.76);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  terrainMesh = new THREE.Mesh(geo, terrainMat);
  scene.add(terrainMesh);

  // 6. Animated Water Plane with Caustic Shimmer
  waterMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uDeep: { value: new THREE.Color("#0c4263") },
      uShallow: { value: new THREE.Color("#2fa9bd") },
      uLightDir: { value: new THREE.Vector3(0.5, 0.7, -0.4).normalize() },
      uFogColor: { value: new THREE.Color("#326c85") },
    },
    vertexShader: `
      uniform float uTime; varying vec3 vWorldPos; varying float vWave;
      void main() {
        vec3 p = position;
        float w = sin(p.x * 0.36 + uTime * 1.2) * 0.07 + cos(p.z * 0.44 - uTime * 0.95) * 0.06;
        p.y += w; vWave = w;
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime; uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uLightDir; uniform vec3 uFogColor;
      varying vec3 vWorldPos; varying float vWave;
      void main() {
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 N = normalize(vec3(vWave * 1.6, 1.0, -vWave * 1.4));
        float fresnel = pow(1.0 - max(dot(V, N), 0.0), 2.6);
        vec3 H = normalize(normalize(uLightDir) + V);
        float spec = pow(max(dot(N, H), 0.0), 42.0) * 0.78;
        float shimmer = pow(max(0.0, sin(vWorldPos.x * 0.9 + uTime * 1.6) * cos(vWorldPos.z * 1.1 - uTime * 1.2)), 4.0) * 0.14;
        vec3 col = mix(uDeep, uShallow, 0.42 + fresnel * 0.52) + vec3(1.0, 0.94, 0.80) * (spec + shimmer);
        float dist = length(cameraPosition - vWorldPos);
        col = mix(col, uFogColor, smoothstep(62.0, 195.0, dist) * 0.80);
        gl_FragColor = vec4(col, 0.74);
      }
    `,
  });
  const waterGeo = new THREE.PlaneGeometry(118, 118, 56, 56);
  waterGeo.rotateX(-Math.PI / 2);
  waterMesh = new THREE.Mesh(waterGeo, waterMat);
  scene.add(waterMesh);

  // 7. Glowing Cypress (90630) 3D Beacon
  const cyp = meta.landmarks.cypress;
  const cypPos = uvToWorld(cyp.u, cyp.v, cyp.elev_m);
  beaconGroup = new THREE.Group();
  beaconGroup.position.copy(cypPos);
  const spireGeo = new THREE.CylinderGeometry(0.12, 0.28, 10.5, 16, 1, true);
  spireGeo.translate(0, 5.25, 0);
  beaconGroup.add(new THREE.Mesh(spireGeo, new THREE.MeshBasicMaterial({
    color: 0xf4c570, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false,
  })));
  const orb = new THREE.Mesh(new THREE.SphereGeometry(0.6, 16, 16), new THREE.MeshBasicMaterial({ color: 0xfff3cc }));
  orb.position.y = 0.75;
  beaconGroup.add(orb);
  const ringGeo = new THREE.RingGeometry(1.0, 1.38, 32);
  ringGeo.rotateX(-Math.PI / 2);
  beaconRing1 = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({
    color: 0xf4c570, transparent: true, opacity: 0.78, side: THREE.DoubleSide, depthWrite: false,
  }));
  beaconRing1.position.y = 0.22;
  beaconGroup.add(beaconRing1);
  beaconRing2 = beaconRing1.clone();
  beaconRing2.material = beaconRing1.material.clone();
  beaconGroup.add(beaconRing2);
  scene.add(beaconGroup);

  // 8. Build Animated 3D Life & Weather Particles per Era!
  buildAnimatedLife(meta);
  buildWeatherParticles();

  // 9. Tappable HTML Landmark Hotspots
  for (const [key, lm] of Object.entries(meta.landmarks)) {
    if (!research.landmarks[key]) continue;
    const el = document.createElement("button");
    el.type = "button";
    el.className = "lm-pin" + (key === "cypress" ? " primary" : "");
    el.textContent = key === "cypress" ? "CYPRESS · 90630" : lm.name;
    el.addEventListener("click", (e) => {
      e.stopPropagation();
      openLandmarkCard(key);
    });
    landmarkLayer.appendChild(el);
    landmarkEls[key] = el;
    landmarkWorldPos[key] = uvToWorld(lm.u, lm.v, lm.elev_m + (key === "cypress" ? 1150 : 260));
  }
}

function buildAnimatedLife(meta) {
  const mkGroup = (key) => { const g = new THREE.Group(); g.visible = false; scene.add(g); lifeGroups[key] = g; return g; };

  // Whales & Sharks (Cretaceous & Miocene)
  const gSea = mkGroup("sea");
  const whaleMat = new THREE.MeshBasicMaterial({ color: 0x163854 });
  const sharkMat = new THREE.MeshBasicMaterial({ color: 0x1f5270 });
  for (let i = 0; i < 4; i++) {
    const w = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.55, 2.6, 6, 10), whaleMat);
    body.rotation.z = Math.PI / 2;
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.85, 1.1, 4), whaleMat);
    tail.position.x = -1.9; tail.rotation.z = -Math.PI / 2;
    w.add(body, tail);
    w.userData = { angle: i * 1.57, radius: 10 + i * 5.5, speed: 0.24 + i * 0.04, phase: i * 1.8 };
    gSea.add(w);
  }
  for (let i = 0; i < 5; i++) {
    const s = new THREE.Group();
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.32, 2.0, 6), sharkMat);
    body.rotation.z = -Math.PI / 2;
    const fin = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.75, 4), sharkMat);
    fin.position.set(0, 0.45, 0);
    s.add(body, fin);
    s.userData = { angle: i * 1.25, radius: 7 + i * 4.2, speed: -0.38 - i * 0.05, phase: i };
    gSea.add(s);
  }

  // Ice Age Mammoths & Soaring Birds (Pleistocene)
  const gIce = mkGroup("pleistocene");
  const mamMat = new THREE.MeshBasicMaterial({ color: 0x473324 });
  const tuskMat = new THREE.MeshBasicMaterial({ color: 0xf5ebd6 });
  for (let i = 0; i < 6; i++) {
    const m = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.65, 8, 8), mamMat);
    body.scale.set(1.3, 1.0, 0.85);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 8), mamMat);
    head.position.set(0.85, 0.25, 0);
    const tusk = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.85, 5), tuskMat);
    tusk.position.set(1.25, 0.0, 0); tusk.rotation.z = -Math.PI / 3;
    m.add(body, head, tusk);
    m.userData = { baseX: -14 + (i % 3) * 6, baseZ: -6 + Math.floor(i / 3) * 8, speed: 0.45 + i * 0.05, phase: i * 1.1 };
    gIce.add(m);
  }

  // Tongva Hearth Smoke Wisps & Tule Boats
  const gTongva = mkGroup("tongva");
  const smokeMat = new THREE.MeshBasicMaterial({ color: 0xf5e8d2, transparent: true, opacity: 0.36, depthWrite: false });
  const puv = meta.landmarks.puvungna;
  const puvW = uvToWorld(puv.u, puv.v, puv.elev_m);
  for (let i = 0; i < 12; i++) {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(0.45 + (i % 3) * 0.2, 8, 8), smokeMat.clone());
    puff.userData = { cx: puvW.x + (i % 3 - 1) * 4, cz: puvW.z + (i % 2) * 3, phase: i * 0.55 };
    gTongva.add(puff);
  }
  const boatMat = new THREE.MeshBasicMaterial({ color: 0x9c7442 });
  for (let i = 0; i < 3; i++) {
    const boat = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 1.3, 4, 6), boatMat);
    boat.rotation.z = Math.PI / 2;
    boat.userData = { isBoat: true, angle: i * 2.1, radius: 7 + i * 3, cx: -18, cz: 16 };
    gTongva.add(boat);
  }

  // Rancho Cattle Silhouettes
  const gRancho = mkGroup("rancho");
  const cowMat = new THREE.MeshBasicMaterial({ color: 0x5c361e });
  for (let i = 0; i < 9; i++) {
    const c = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.55, 0.45), cowMat);
    c.userData = { baseX: -14 + (i % 3) * 6, baseZ: -8 + Math.floor(i / 3) * 6, phase: i * 0.9 };
    gRancho.add(c);
  }

  // 1921 Signal Hill Oil Derricks & Nodding Pumpjacks
  const gOil = mkGroup("oil_boom");
  const sh = meta.landmarks.signal_hill;
  const shW = uvToWorld(sh.u, sh.v, sh.elev_m);
  const derrickMat = new THREE.MeshBasicMaterial({ color: 0x2a1d14 });
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xffb347 });
  for (let i = 0; i < 10; i++) {
    const d = new THREE.Group();
    const ang = (i / 10) * Math.PI * 2;
    const rad = i === 0 ? 0 : 1.6 + (i % 3) * 1.4;
    d.position.set(shW.x + Math.cos(ang) * rad, shW.y + 0.1, shW.z + Math.sin(ang) * rad);
    const tower = new THREE.Mesh(new THREE.ConeGeometry(0.45, 3.2 + (i % 3) * 0.6, 4), derrickMat);
    tower.position.y = 1.6;
    const beam = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.18, 0.18), derrickMat);
    beam.position.set(0.6, 1.3, 0);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.18, 6, 6), glowMat);
    lamp.position.y = 3.3;
    d.add(tower, beam, lamp);
    d.userData = { beam, phase: i * 0.7 };
    gOil.add(d);
  }

  // 1956 Dairy City Cows & Spinning Windmills
  const gDairy = mkGroup("dairy");
  const holMat = new THREE.MeshBasicMaterial({ color: 0xf4f4f2 });
  const millMat = new THREE.MeshBasicMaterial({ color: 0xd9c5a0 });
  for (let i = 0; i < 8; i++) {
    const cow = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.48, 0.4), holMat);
    cow.userData = { isCow: true, baseX: -12 + (i % 4) * 3.5, baseZ: -8 + Math.floor(i / 4) * 4.5, phase: i };
    gDairy.add(cow);
  }
  for (let i = 0; i < 3; i++) {
    const wm = new THREE.Group();
    wm.position.set(-11 + i * 4.5, elevToY(15), -2 - i * 2.5);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.22, 3.4, 6), millMat);
    post.position.y = 1.7;
    const blades = new THREE.Group();
    blades.position.set(0, 3.3, 0.25);
    const b1 = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.22, 0.08), millMat);
    const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.2, 0.08), millMat);
    blades.add(b1, b2);
    wm.add(post, blades);
    wm.userData = { blades };
    gDairy.add(wm);
  }

  // 1970s Suburbs Streaming Cars (Headlights + Taillights)
  const gCars = mkGroup("suburbs");
  const headMat = new THREE.MeshBasicMaterial({ color: 0xffe9a8 });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xff4b4b });
  for (let i = 0; i < 18; i++) {
    const car = new THREE.Mesh(new THREE.SphereGeometry(0.26, 6, 6), i % 2 === 0 ? headMat : tailMat);
    car.userData = { lane: i % 3, dir: i % 2 === 0 ? 1 : -1, offset: (i / 18) * 36 - 18, speed: 4.5 + (i % 4) };
    gCars.add(car);
  }
}

function buildWeatherParticles() {
  const count = 240;
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (Math.random() - 0.5) * 85;
    pos[i * 3 + 1] = Math.random() * 28;
    pos[i * 3 + 2] = (Math.random() - 0.5) * 85;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  weatherPoints = new THREE.Points(geo, new THREE.PointsMaterial({
    size: 0.7, color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false,
  }));
  scene.add(weatherPoints);
}

function placeMyPin(u, v, save = true) {
  const elev_m = sampleElev(u, v);
  myPin = { u, v, elev_m };
  if (save) {
    try { localStorage.setItem("deep_time_my_pin_v2", JSON.stringify(myPin)); } catch {}
  }
  if (webglOk) {
    if (!myPinMesh) {
      const g = new THREE.Group();
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.09, 0.2, 8.5, 12, 1, true),
        new THREE.MeshBasicMaterial({ color: 0x5be2ff, transparent: true, opacity: 0.65, side: THREE.DoubleSide, depthWrite: false })
      );
      beam.position.y = 4.25;
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 12), new THREE.MeshBasicMaterial({ color: 0xdffaff }));
      dot.position.y = 0.65;
      g.add(beam, dot);
      scene.add(g);
      myPinMesh = g;
    }
    myPinMesh.visible = true;
    myPinMesh.position.copy(uvToWorld(u, v, elev_m));
  }
  if (!myPinEl) {
    myPinEl = document.createElement("button");
    myPinEl.type = "button";
    myPinEl.className = "lm-pin mypin";
    myPinEl.textContent = "📍 MY SPOT";
    myPinEl.addEventListener("click", (e) => {
      e.stopPropagation();
      showMyPinStatus();
    });
    landmarkLayer.appendChild(myPinEl);
  }
  btnPinClear.classList.remove("hidden");
  updatePinBannerText();
}

function clearMyPin() {
  myPin = null;
  try { localStorage.removeItem("deep_time_my_pin_v2"); } catch {}
  if (myPinMesh) myPinMesh.visible = false;
  if (myPinEl) myPinEl.style.opacity = "0";
  btnPinClear.classList.add("hidden");
  pinBannerText.textContent = "Tap anywhere on the 3D map to drop your private local pin (saved on this device only).";
}

function describeMyPinForEra() {
  if (!myPin) return "";
  const era = research.eras[currentEraIdx];
  const st = ERA_STYLES[currentEraIdx];
  const sl = st.seaLevelM + (currentEraIdx === 8 ? futureSlrM : 0);
  const diff = Math.round(myPin.elev_m - sl);
  // Approx distance to Seal Beach coastline (~v=0.598, 1 degree lat ~111km, span 0.5 deg ~55km)
  const kmCoast = Math.max(0, Math.hypot((myPin.u - 0.349) * 92, (myPin.v - 0.598) * 55)).toFixed(1);
  if (diff < -1) {
    return `My Spot (${myPin.elev_m} m elev): ${Math.abs(diff)} m UNDERWATER in ${era.shortLabel}!`;
  }
  if (currentEraIdx === 8 && futureSlrM > 0.05 && myPin.elev_m <= futureSlrM) {
    return `My Spot (${myPin.elev_m} m elev): FLOODED under +${futureSlrM.toFixed(1)} m scenario.`;
  }
  return `My Spot (${myPin.elev_m} m elev): Dry land (${diff} m above sea level) in ${era.shortLabel} · ~${kmCoast} km from coast.`;
}

function updatePinBannerText() {
  if (!myPin) {
    pinBannerText.textContent = "Tap anywhere on the 3D map to drop your private local pin (saved on this device only).";
  } else {
    pinBannerText.textContent = describeMyPinForEra() + " (Private: device only)";
  }
}

function showMyPinStatus() {
  pinBanner.classList.remove("hidden");
  landmarkCard.classList.add("hidden");
  updatePinBannerText();
}

function openLandmarkCard(key) {
  const data = research.landmarks[key];
  const lm = terrainMeta.landmarks[key];
  if (!data || !lm) return;
  pinBanner.classList.add("hidden");
  lmCardTag.textContent = data.eraTag;
  lmCardTitle.textContent = data.title;
  lmCardSummary.textContent = data.summary;
  lmCardFact.textContent = data.fact;
  lmCardSrc.textContent = `Source: ${data.source} ↗`;
  lmCardSrc.href = data.url;
  landmarkCard.classList.remove("hidden");

  // Smoothly focus camera near tapped landmark
  const wp = uvToWorld(lm.u, lm.v, lm.elev_m);
  camState.targetTx = wp.x;
  camState.targetTz = wp.z;
  camState.targetDist = Math.min(camState.targetDist, 46);
}

function buildTimelineUI() {
  timelineNodes.innerHTML = "";
  research.eras.forEach((era, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "t-node" + (idx === 0 ? " active" : "");
    btn.textContent = era.shortLabel;
    btn.addEventListener("click", () => {
      stopAutoTour();
      selectEra(idx, true);
    });
    timelineNodes.appendChild(btn);
  });
}

function buildSourcesModal() {
  const groups = new Map();
  research.eras.forEach((era) => {
    const links = [];
    era.facts.forEach((f) => { if (!links.some((l) => l.url === f.url)) links.push({ source: f.source, url: f.url }); });
    groups.set(`${era.shortLabel} — ${era.title}`, links);
  });
  let html = `
    <div class="src-group">
      <h4>3D Elevation &amp; Bathymetry Model</h4>
      <p style="margin:0 0 6px;">Real 256×256 digital elevation model spanning Palos Verdes to the Santa Ana Mountains (-896.8 m San Pedro Channel to +1,707.9 m Santiago Peak), built from AWS Terrain Tiles (USGS 3DEP + GEBCO bathymetry).</p>
    </div>
  `;
  for (const [title, links] of groups.entries()) {
    html += `<div class="src-group"><h4>${title}</h4>`;
    for (const l of links) html += `<a href="${l.url}" target="_blank" rel="noopener noreferrer">↗ ${l.source}</a>`;
    html += `</div>`;
  }
  sourcesContent.innerHTML = html;
}

function setTvnMode(on) {
  tvnActive = on;
  btnTvnToggle.classList.toggle("active", on);
  btnTvnToggle.textContent = on ? "✕ Exit Then vs Now" : "⇄ Compare Then vs Now";
  tvnNowWrap.classList.toggle("hidden", !on);
  tvnDivider.classList.toggle("hidden", !on);
  tvnLabels.classList.toggle("hidden", !on);
  tvnRange.classList.toggle("hidden", !on);
  artOverlay.classList.toggle("hidden", on);
  if (on) updateTvnSplit(Number(tvnRange.value));
}

function updateTvnSplit(pct) {
  tvnNowWrap.style.clipPath = `inset(0 0 0 ${pct}%)`;
  tvnDivider.style.left = `${pct}%`;
}

function selectEra(idx, playAudio = false) {
  currentEraIdx = Math.max(0, Math.min(research.eras.length - 1, idx));
  targetSliderPos = currentEraIdx;
  timeSlider.value = String(Math.round(currentEraIdx * 100));

  const era = research.eras[currentEraIdx];
  const st = ERA_STYLES[currentEraIdx];

  hudYear.textContent = era.yearLabel;
  hudTitle.textContent = era.title;
  hudSub.textContent = era.subtitle;
  if (!webglOk) fallbackImg.src = `./assets/art/${era.id}.jpg`;

  Array.from(timelineNodes.children).forEach((el, i) => el.classList.toggle("active", i === currentEraIdx));
  const iceHdBtn = document.getElementById("btn-ice-age-hd");
  if (iceHdBtn) iceHdBtn.classList.toggle("hidden", currentEraIdx !== 2);

  eraArt.src = `./assets/art/${era.id}.jpg`;
  eraArt.alt = `${era.title} matte painting`;
  tvnThenLbl.textContent = era.shortLabel.toUpperCase();
  btnTvnToggle.classList.toggle("hidden", !era.thenVsNow);
  setTvnMode(false);

  // "What Was Here?" Depth Panel
  if (era.depth) {
    depthGrid.innerHTML = `
      <div class="depth-card"><strong>Climate</strong><span>${era.depth.climate}</span></div>
      <div class="depth-card"><strong>Sea Level</strong><span>${era.depth.seaLevel}</span></div>
      <div class="depth-card"><strong>Typical Life</strong><span>${era.depth.life}</span></div>
      <div class="depth-card"><strong>People</strong><span>${era.depth.people}</span></div>
    `;
  }

  factsList.innerHTML = era.facts.map((f) => `
    <div class="fact-item">
      <div>${f.text}</div>
      <a class="fact-src" href="${f.url}" target="_blank" rel="noopener noreferrer">Source: ${f.source} ↗</a>
    </div>`
  ).join("");

  const isTonight = era.id === "tonight";
  futurePanel.classList.toggle("hidden", !isTonight);
  if (!isTonight && futureSlrM !== 0) {
    futureSlrM = 0; futureSlider.value = "0"; futureVal.textContent = "Today (+0.0 m)";
  }

  if (!flyMode) {
    camState.targetAz = st.cam.az;
    camState.targetPol = st.cam.pol;
    camState.targetDist = st.cam.dist;
    camState.targetTx = st.cam.tx;
    camState.targetTz = st.cam.tz;
    camState.autoRotateOffset = 0;
  }

  if (started) soundscape.setEra(era.id);
  const audioSrc = `./assets/audio/${era.id}.mp3`;
  if (!narrationAudio.src.endsWith(audioSrc)) {
    narrationAudio.pause();
    narrationAudio.src = audioSrc;
    narrationAudio.load();
    updateAudioUI(false);
    captionBar.classList.add("hidden");
  }
  if (playAudio && started && !soundMuted) playNarration();
  updateTelemetry();
  if (myPin && !pinBanner.classList.contains("hidden")) updatePinBannerText();
}

function playNarration() {
  narrationAudio.play().then(() => {
    soundscape.setDucked(true);
    updateAudioUI(true);
  }).catch(() => {});
}
function pauseNarration() {
  narrationAudio.pause();
  soundscape.setDucked(false);
  updateAudioUI(false);
  captionBar.classList.add("hidden");
}
function updateAudioUI(playing) {
  narratePlayIcon.classList.toggle("hidden", playing);
  narratePauseIcon.classList.toggle("hidden", !playing);
  narrateLabel.textContent = playing ? "Pause Narration" : "Listen to Narration";
}

function updateTelemetry() {
  const fIdx = Math.max(0, Math.min(ERA_STYLES.length - 1, sliderPos));
  const i0 = Math.floor(fIdx), i1 = Math.min(ERA_STYLES.length - 1, i0 + 1);
  const frac = fIdx - i0;
  const sl = lerp(ERA_STYLES[i0].seaLevelM, ERA_STYLES[i1].seaLevelM, frac);

  if (currentEraIdx === 8 && frac < 0.05) {
    const sky = getLiveSky(new Date());
    if (futureSlrM > 0.05) {
      telemetryText.textContent = `Future Coast: +${futureSlrM.toFixed(1)} m (+${(futureSlrM * 3.28084).toFixed(1)} ft) · ${sky.summary}`;
    } else {
      telemetryText.textContent = `Live Sky · ${sky.summary}`;
    }
    return;
  }
  const slRound = Math.round(sl);
  const status =
    slRound > 20 ? `Cypress ${slRound - 15} m Underwater` :
    slRound < -20 ? `Coastline Miles Seaward` :
    `Cypress 15 m Above Sea Level`;
  telemetryText.textContent = `Sea Level: ${slRound > 0 ? "+" : ""}${slRound} m · ${status}`;
}

function stopAutoTour() { autoTour = false; btnTour.classList.remove("active"); }

// Share helper (Web Share API with copy-link fallback)
async function shareText(title, text, url = SHARE_URL) {
  if (navigator.share) {
    try { await navigator.share({ title, text, url }); return; } catch {}
  }
  try {
    await navigator.clipboard.writeText(`${text} ${url}`);
    showToast("Link copied — ready to text!");
  } catch {
    showToast("Share URL: " + url);
  }
}

// 9-Question Verified Quiz
let qIdx = 0, qScore = 0, qAnswered = false;
function openQuiz() {
  qIdx = 0; qScore = 0; qAnswered = false;
  renderQuiz();
  quizModal.classList.remove("hidden");
}
function renderQuiz() {
  const qs = research.quiz || [];
  if (qIdx >= qs.length) {
    const msg = `I scored ${qScore}/${qs.length} on Deep Time: Cypress — 100 million years beneath Cypress, CA!`;
    quizBody.innerHTML = `
      <div class="quiz-score-big">${qScore} / ${qs.length}</div>
      <p style="text-align:center;color:#e9eef8;margin:0 0 14px;">${qScore >= 7 ? "Deep Time Master! You know the ground beneath 90630." : "Great journey through 100 million years of Cypress!"}</p>
      <button id="btn-quiz-share" class="quiz-share-btn" type="button">Share My Score</button>
      <button id="btn-quiz-retry" class="quiz-next-btn" style="background:transparent;" type="button">Play Again</button>
    `;
    $("btn-quiz-share").addEventListener("click", () => shareText("Deep Time: Cypress Quiz", msg));
    $("btn-quiz-retry").addEventListener("click", () => openQuiz());
    return;
  }
  const item = qs[qIdx];
  qAnswered = false;
  quizBody.innerHTML = `
    <div class="quiz-progress">Question ${qIdx + 1} of ${qs.length} · Score ${qScore}</div>
    <h4 class="quiz-q">${item.q}</h4>
    <div class="quiz-opts">
      ${item.options.map((opt, i) => `<button class="quiz-opt" data-i="${i}" type="button">${opt}</button>`).join("")}
    </div>
    <div id="quiz-explain" class="quiz-explain hidden"></div>
    <button id="quiz-next" class="quiz-next-btn hidden" type="button">${qIdx === qs.length - 1 ? "See Final Score" : "Next Question →"}</button>
  `;
  quizBody.querySelectorAll(".quiz-opt").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (qAnswered) return;
      qAnswered = true;
      const pick = Number(btn.dataset.i);
      if (pick === item.answer) { qScore++; btn.classList.add("correct"); }
      else {
        btn.classList.add("wrong");
        quizBody.querySelector(`.quiz-opt[data-i="${item.answer}"]`).classList.add("correct");
      }
      const ex = $("quiz-explain");
      ex.textContent = item.explain;
      ex.classList.remove("hidden");
      $("quiz-next").classList.remove("hidden");
    });
  });
  $("quiz-next").addEventListener("click", () => { qIdx++; renderQuiz(); });
}

function bindEvents() {
  btnBegin.addEventListener("click", () => {
    started = true;
    soundscape.init();
    soundscape.setEra(research.eras[currentEraIdx].id);
    splashEl.classList.add("fade-out");
    hudTop.classList.remove("hidden");
    toolRail.classList.remove("hidden");
    bottomDock.classList.remove("hidden");
    playNarration();
  });

  timeSlider.addEventListener("input", () => {
    stopAutoTour();
    const val = Number(timeSlider.value) / 100;
    targetSliderPos = val;
    const nearest = Math.round(val);
    if (nearest !== currentEraIdx) {
      selectEra(nearest, false);
      targetSliderPos = val;
      timeSlider.value = String(Math.round(val * 100));
    }
  });
  timeSlider.addEventListener("change", () => {
    selectEra(Math.round(Number(timeSlider.value) / 100), started && !soundMuted);
  });

  drawerHandle.addEventListener("click", () => {
    const collapsed = storyDrawer.classList.toggle("collapsed");
    drawerHandle.setAttribute("aria-expanded", String(!collapsed));
  });

  btnTvnToggle.addEventListener("click", () => setTvnMode(!tvnActive));
  tvnRange.addEventListener("input", () => updateTvnSplit(Number(tvnRange.value)));

  btnNarrate.addEventListener("click", () => {
    if (narrationAudio.paused) playNarration(); else pauseNarration();
  });

  narrationAudio.addEventListener("timeupdate", () => {
    const dur = narrationAudio.duration || 1;
    const cur = narrationAudio.currentTime || 0;
    audioProgress.style.width = `${Math.min(100, (cur / dur) * 100)}%`;
    audioTime.textContent = formatTime(cur);
    const era = research.eras[currentEraIdx];
    if (!narrationAudio.paused && landmarkCard.classList.contains("hidden") && pinBanner.classList.contains("hidden")) {
      const sentences = era.narration.match(/[^.!?]+[.!?]+/g) || [era.narration];
      const sIdx = Math.min(sentences.length - 1, Math.floor((cur / dur) * sentences.length));
      captionText.textContent = sentences[sIdx].trim();
      captionBar.classList.remove("hidden");
    }
  });
  narrationAudio.addEventListener("ended", () => {
    soundscape.setDucked(false); updateAudioUI(false); captionBar.classList.add("hidden");
    if (autoTour) {
      if (currentEraIdx < research.eras.length - 1) setTimeout(() => { if (autoTour) selectEra(currentEraIdx + 1, true); }, 1200);
      else stopAutoTour();
    }
  });

  btnTour.addEventListener("click", () => {
    autoTour = !autoTour;
    btnTour.classList.toggle("active", autoTour);
    if (autoTour) { if (currentEraIdx === research.eras.length - 1) selectEra(0, true); else playNarration(); }
  });
  btnSound.addEventListener("click", () => {
    soundMuted = !soundMuted;
    soundscape.setMuted(soundMuted);
    narrationAudio.muted = soundMuted;
    iconSoundOn.classList.toggle("hidden", soundMuted);
    iconSoundOff.classList.toggle("hidden", !soundMuted);
  });
  btnShare.addEventListener("click", () => {
    shareText(
      "Deep Time: Cypress",
      "Explore 100 million years beneath Cypress, CA in interactive 3D — whales, Ice Age mammoths, Tongva wetlands, 1921 oil boom, Dairy City & tonight's live sky!"
    );
  });

  // Right Tool Rail
  btnFly.addEventListener("click", () => {
    flyMode = !flyMode;
    btnFly.classList.toggle("active", flyMode);
    showToast(flyMode ? "Fly Mode ON — drag to orbit, 2 fingers to pan & zoom" : "Fly Mode OFF");
  });
  btnHome.addEventListener("click", () => {
    flyMode = false;
    btnFly.classList.remove("active");
    landmarkCard.classList.add("hidden");
    const st = ERA_STYLES[currentEraIdx];
    camState.targetAz = st.cam.az; camState.targetPol = st.cam.pol;
    camState.targetDist = st.cam.dist; camState.targetTx = st.cam.tx; camState.targetTz = st.cam.tz;
    camState.autoRotateOffset = 0;
    showToast("Centered on Cypress · 90630");
  });
  btnPin.addEventListener("click", () => {
    pinDropMode = !pinDropMode;
    btnPin.classList.toggle("active", pinDropMode);
    landmarkCard.classList.add("hidden");
    if (pinDropMode) {
      pinBanner.classList.remove("hidden");
      updatePinBannerText();
    } else {
      pinBanner.classList.add("hidden");
    }
  });
  btnPinDone.addEventListener("click", () => {
    pinDropMode = false; btnPin.classList.remove("active"); pinBanner.classList.add("hidden");
  });
  btnPinClear.addEventListener("click", clearMyPin);
  btnQuiz.addEventListener("click", openQuiz);
  quizClose.addEventListener("click", () => quizModal.classList.add("hidden"));
  quizModal.addEventListener("click", (e) => { if (e.target === quizModal) quizModal.classList.add("hidden"); });

  lmCardClose.addEventListener("click", () => landmarkCard.classList.add("hidden"));

  const applySlr = (m) => {
    futureSlrM = m; futureSlider.value = String(m);
    futureVal.textContent = m < 0.05 ? "Today (+0.0 m)" : `+${m.toFixed(1)} m (+${(m * 3.28084).toFixed(1)} ft)`;
    updateTelemetry();
    if (myPin && !pinBanner.classList.contains("hidden")) updatePinBannerText();
  };
  futureSlider.addEventListener("input", () => applySlr(Number(futureSlider.value)));
  futurePanel.querySelectorAll("button[data-slr]").forEach((b) => b.addEventListener("click", () => applySlr(Number(b.dataset.slr))));

  artCard.addEventListener("click", (e) => {
    if (tvnActive) return;
    const era = research.eras[currentEraIdx];
    lightboxImg.src = `./assets/art/${era.id}.jpg`;
    lightboxCap.textContent = `${era.yearLabel} — ${era.title}`;
    lightbox.classList.remove("hidden");
  });
  lightboxClose.addEventListener("click", () => lightbox.classList.add("hidden"));
  lightbox.addEventListener("click", (e) => { if (e.target === lightbox) lightbox.classList.add("hidden"); });

  btnSources.addEventListener("click", () => sourcesModal.classList.remove("hidden"));
  sourcesClose.addEventListener("click", () => sourcesModal.classList.add("hidden"));
  sourcesModal.addEventListener("click", (e) => { if (e.target === sourcesModal) sourcesModal.classList.add("hidden"); });

  // Touch & Mouse Orbit + 2-Finger Pan (Fly Mode) + Tap-to-Drop-Pin
  let pointers = new Map();
  let lastDist = 0, lastMidX = 0, lastMidY = 0;
  let downX = 0, downY = 0, lastX = 0, lastY = 0;

  canvas.addEventListener("pointerdown", (e) => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    camState.userInteracting = true;
    downX = lastX = e.clientX; downY = lastY = e.clientY;
    if (pointers.size === 2) {
      const pts = Array.from(pointers.values());
      lastDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      lastMidX = (pts[0].x + pts[1].x) / 2;
      lastMidY = (pts[0].y + pts[1].y) / 2;
    }
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      const dx = e.clientX - lastX, dy = e.clientY - lastY;
      lastX = e.clientX; lastY = e.clientY;
      camState.targetAz -= dx * 0.0065;
      camState.targetPol = Math.max(0.36, Math.min(1.36, camState.targetPol - dy * 0.0055));
    } else if (pointers.size === 2) {
      const pts = Array.from(pointers.values());
      const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const midX = (pts[0].x + pts[1].x) / 2, midY = (pts[0].y + pts[1].y) / 2;
      if (lastDist > 0) camState.targetDist = Math.max(22, Math.min(120, camState.targetDist - (d - lastDist) * 0.14));
      if (flyMode) {
        const pdx = midX - lastMidX, pdy = midY - lastMidY;
        const cosA = Math.cos(camState.az), sinA = Math.sin(camState.az);
        camState.targetTx = Math.max(-42, Math.min(42, camState.targetTx - (pdx * cosA - pdy * sinA) * 0.08));
        camState.targetTz = Math.max(-42, Math.min(42, camState.targetTz - (pdx * sinA + pdy * cosA) * 0.08));
      }
      lastDist = d; lastMidX = midX; lastMidY = midY;
    }
  });
  const endPtr = (e) => {
    const moved = Math.hypot(e.clientX - downX, e.clientY - downY);
    if (pinDropMode && pointers.size === 1 && moved < 10 && webglOk) {
      const rect = canvas.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      raycaster.setFromCamera(ndc, camera);
      const hits = raycaster.intersectObject(terrainMesh);
      if (hits.length) {
        const pt = hits[0].point;
        const u = Math.max(0.02, Math.min(0.98, pt.x / WORLD_SIZE + 0.5));
        const v = Math.max(0.02, Math.min(0.98, pt.z / WORLD_SIZE + 0.5));
        placeMyPin(u, v, true);
        showToast("Private pin dropped (saved locally only)");
      }
    }
    pointers.delete(e.pointerId);
    if (pointers.size === 0) camState.userInteracting = false;
  };
  canvas.addEventListener("pointerup", endPtr);
  canvas.addEventListener("pointercancel", endPtr);
  canvas.addEventListener("wheel", (e) => {
    camState.targetDist = Math.max(22, Math.min(120, camState.targetDist + e.deltaY * 0.04));
  }, { passive: true });

  window.addEventListener("resize", () => {
    if (!webglOk) return;
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  // Expose automation helpers for dual-device screenshots & trailer v2
  window.__DEEP_TIME = {
    begin: () => btnBegin.click(),
    setEra: (idx) => {
      selectEra(idx, false);
      sliderPos = idx; targetSliderPos = idx;
      const st = ERA_STYLES[idx];
      camState.az = camState.targetAz = st.cam.az;
      camState.pol = camState.targetPol = st.cam.pol;
      camState.dist = camState.targetDist = st.cam.dist;
      camState.tx = camState.targetTx = st.cam.tx;
      camState.tz = camState.targetTz = st.cam.tz;
      camState.autoRotateOffset = 0;
      updateTelemetry();
    },
    openDrawer: (open) => {
      storyDrawer.classList.toggle("collapsed", !open);
      drawerHandle.setAttribute("aria-expanded", String(open));
    },
    setTvn: (on, pct = 50) => { setTvnMode(on); tvnRange.value = String(pct); updateTvnSplit(pct); },
    openLandmark: (key) => openLandmarkCard(key),
    closeLandmark: () => landmarkCard.classList.add("hidden"),
    dropPin: (u, v) => { placeMyPin(u, v, true); showMyPinStatus(); },
    closePinBanner: () => pinBanner.classList.add("hidden"),
    openQuiz: () => openQuiz(),
    closeQuiz: () => quizModal.classList.add("hidden"),
    setFutureSlr: (m) => {
      futureSlrM = m; futureSlider.value = String(m);
      futureVal.textContent = m < 0.05 ? "Today (+0.0 m)" : `+${m.toFixed(1)} m (+${(m * 3.28084).toFixed(1)} ft)`;
      updateTelemetry();
    },
    openSources: (open) => sourcesModal.classList.toggle("hidden", !open),
  };
}

const clock = new THREE.Clock();
const projVec = new THREE.Vector3();

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;

  sliderPos += (targetSliderPos - sliderPos) * Math.min(1, dt * 6.5);
  const fIdx = Math.max(0, Math.min(ERA_STYLES.length - 1, sliderPos));
  const i0 = Math.floor(fIdx), i1 = Math.min(ERA_STYLES.length - 1, i0 + 1);
  const frac = fIdx - i0;
  const s0 = ERA_STYLES[i0], s1 = ERA_STYLES[i1];

  const seaLevel = lerp(s0.seaLevelM, s1.seaLevelM, frac);
  terrainMat.uniforms.uMorph.value = lerp(s0.morph, s1.morph, frac);
  terrainMat.uniforms.uSeaLevel.value = seaLevel;
  terrainMat.uniforms.uFutureSlr.value = currentEraIdx === 8 ? futureSlrM : 0.0;
  terrainMat.uniforms.uAmb.value = lerp(s0.amb, s1.amb, frac);
  terrainMat.uniforms.uSnow.value = lerp(s0.snow, s1.snow, frac);
  terrainMat.uniforms.uRivers.value = lerp(s0.rivers, s1.rivers, frac);
  terrainMat.uniforms.uPasture.value = lerp(s0.pasture, s1.pasture, frac);
  terrainMat.uniforms.uCity.value = lerp(s0.city, s1.city, frac);
  terrainMat.uniforms.uTime.value = elapsed;

  lerpColor(s0.low, s1.low, frac, terrainMat.uniforms.uLow.value);
  lerpColor(s0.mid, s1.mid, frac, terrainMat.uniforms.uMid.value);
  lerpColor(s0.high, s1.high, frac, terrainMat.uniforms.uHigh.value);
  lerpColor(s0.peak, s1.peak, frac, terrainMat.uniforms.uPeak.value);
  lerpColor(s0.fog, s1.fog, frac, terrainMat.uniforms.uFogColor.value);
  lerpColor(s0.skyTop, s1.skyTop, frac, skyMat.uniforms.uTop.value);
  lerpColor(s0.skyHorizon, s1.skyHorizon, frac, skyMat.uniforms.uHorizon.value);
  lerpColor(s0.waterDeep, s1.waterDeep, frac, waterMat.uniforms.uDeep.value);
  lerpColor(s0.waterShallow, s1.waterShallow, frac, waterMat.uniforms.uShallow.value);
  waterMat.uniforms.uFogColor.value.copy(terrainMat.uniforms.uFogColor.value);
  waterMat.uniforms.uTime.value = elapsed;

  godRaysMesh.material.uniforms.uIntensity.value = lerp(s0.rays, s1.rays, frac);
  godRaysMesh.material.uniforms.uTime.value = elapsed;

  terrainMat.uniforms.uLightDir.value.set(
    lerp(s0.lightDir[0], s1.lightDir[0], frac),
    lerp(s0.lightDir[1], s1.lightDir[1], frac),
    lerp(s0.lightDir[2], s1.lightDir[2], frac)
  ).normalize();
  waterMat.uniforms.uLightDir.value.copy(terrainMat.uniforms.uLightDir.value);

  const liveSky = getLiveSky(new Date());
  starsPoints.rotation.y = liveSky.lstRad;
  starsPoints.material.opacity = lerp(s0.stars, s1.stars, frac);

  if (fIdx > 7.5) {
    const alt = Math.max(0.22, liveSky.isNight ? Math.max(0.28, liveSky.moonAlt) : Math.max(0.28, liveSky.sunAlt));
    const az = liveSky.isNight ? liveSky.moonAz : liveSky.sunAz;
    celestialOrb.position.set(Math.cos(alt) * Math.sin(az) * 210, Math.sin(alt) * 210, Math.cos(alt) * Math.cos(az) * 210);
    celestialOrb.material.color.set(liveSky.isNight ? 0xe6eeff : 0xfff0c2);
  } else {
    celestialOrb.position.copy(terrainMat.uniforms.uLightDir.value).multiplyScalar(210);
    celestialOrb.material.color.set(0xffe9ba);
  }

  const waterY = elevToY(seaLevel + (currentEraIdx === 8 ? futureSlrM : 0));
  waterMesh.position.y = waterY;

  // Update Animated 3D Life per Era
  lifeGroups.sea.visible = currentEraIdx <= 1;
  if (lifeGroups.sea.visible) {
    lifeGroups.sea.children.forEach((obj) => {
      const u = obj.userData;
      const a = u.angle + elapsed * u.speed;
      obj.position.set(-8 + Math.cos(a) * u.radius, waterY + Math.sin(elapsed * 1.4 + u.phase) * 0.42 - 0.15, -4 + Math.sin(a) * u.radius);
      obj.rotation.y = -a + (u.speed > 0 ? Math.PI / 2 : -Math.PI / 2);
      obj.rotation.z = Math.cos(elapsed * 1.4 + u.phase) * 0.18;
    });
  }

  lifeGroups.pleistocene.visible = currentEraIdx === 2;
  if (lifeGroups.pleistocene.visible) {
    lifeGroups.pleistocene.children.forEach((m) => {
      const u = m.userData;
      const x = u.baseX + Math.sin(elapsed * u.speed + u.phase) * 5.0;
      const z = u.baseZ + Math.cos(elapsed * u.speed * 0.7 + u.phase) * 3.5;
      m.position.set(x, elevToY(18) + 0.55, z);
      m.rotation.y = Math.atan2(Math.sin(elapsed * u.speed * 0.7 + u.phase), Math.cos(elapsed * u.speed + u.phase));
    });
  }

  lifeGroups.tongva.visible = currentEraIdx === 3;
  if (lifeGroups.tongva.visible) {
    lifeGroups.tongva.children.forEach((obj) => {
      const u = obj.userData;
      if (u.isBoat) {
        const a = u.angle + elapsed * 0.25;
        obj.position.set(u.cx + Math.cos(a) * u.radius, waterY + 0.15, u.cz + Math.sin(a) * u.radius);
        obj.rotation.y = -a;
      } else {
        const cyc = (elapsed * 0.35 + u.phase) % 1;
        obj.position.set(u.cx + Math.sin(elapsed + u.phase) * 0.6, elevToY(15) + 0.4 + cyc * 6.5, u.cz);
        obj.scale.setScalar(0.6 + cyc * 1.6);
        obj.material.opacity = (1 - cyc) * 0.34;
      }
    });
  }

  lifeGroups.rancho.visible = currentEraIdx === 4;
  if (lifeGroups.rancho.visible) {
    lifeGroups.rancho.children.forEach((c) => {
      const u = c.userData;
      c.position.set(u.baseX + Math.sin(elapsed * 0.35 + u.phase) * 3.2, elevToY(16) + 0.35, u.baseZ + Math.cos(elapsed * 0.28 + u.phase) * 2.5);
    });
  }

  lifeGroups.oil_boom.visible = currentEraIdx === 5;
  if (lifeGroups.oil_boom.visible) {
    lifeGroups.oil_boom.children.forEach((d) => {
      d.userData.beam.rotation.z = Math.sin(elapsed * 2.4 + d.userData.phase) * 0.35;
    });
  }

  lifeGroups.dairy.visible = currentEraIdx === 6;
  if (lifeGroups.dairy.visible) {
    lifeGroups.dairy.children.forEach((obj) => {
      if (obj.userData.isCow) {
        const u = obj.userData;
        obj.position.set(u.baseX + Math.sin(elapsed * 0.3 + u.phase) * 1.8, elevToY(15) + 0.3, u.baseZ);
      } else if (obj.userData.blades) {
        obj.userData.blades.rotation.z = -elapsed * 1.8;
      }
    });
  }

  lifeGroups.suburbs.visible = currentEraIdx === 7;
  if (lifeGroups.suburbs.visible) {
    lifeGroups.suburbs.children.forEach((car) => {
      const u = car.userData;
      const t = ((u.offset + elapsed * u.speed * u.dir + 22) % 44 + 44) % 44 - 22;
      car.position.set(-10 + (u.lane - 1) * 5.5, elevToY(16) + 0.25, t);
    });
  }

  // Tonight Meteor Streak
  if (currentEraIdx === 8) {
    meteorTimer += dt;
    const mCyc = meteorTimer % 5.5;
    if (mCyc < 1.1) {
      meteorMesh.visible = true;
      meteorMesh.position.set(-60 + mCyc * 120, 95 - mCyc * 38, -110);
      meteorMesh.material.opacity = Math.sin((mCyc / 1.1) * Math.PI) * 0.9;
    } else {
      meteorMesh.visible = false;
    }
  } else {
    meteorMesh.visible = false;
  }

  // Weather Particles (Snow in Ice Age, Marine Bubbles in Sea, Dawn Pollen in Tongva/Rancho)
  const wPos = weatherPoints.geometry.attributes.position;
  const isSnow = currentEraIdx === 2;
  const isSea = currentEraIdx <= 1;
  weatherPoints.material.color.set(isSnow ? 0xf0f7ff : isSea ? 0x8be9ff : 0xffe4a8);
  weatherPoints.material.opacity = currentEraIdx === 8 ? 0.14 : isSnow ? 0.55 : 0.30;
  for (let i = 0; i < wPos.count; i++) {
    let y = wPos.getY(i);
    y += (isSea ? 0.9 : isSnow ? -2.2 : -0.45) * dt;
    if (y < 0) y = 26;
    if (y > 26) y = 0.5;
    wPos.setY(i, y);
  }
  wPos.needsUpdate = true;

  // Pulse Cypress Beacon
  const p1 = (elapsed * 0.55) % 1, p2 = (elapsed * 0.55 + 0.5) % 1;
  beaconRing1.scale.setScalar(0.8 + p1 * 2.4); beaconRing1.material.opacity = (1 - p1) * 0.75;
  beaconRing2.scale.setScalar(0.8 + p2 * 2.4); beaconRing2.material.opacity = (1 - p2) * 0.75;

  // Camera Smooth Orbit
  if (!camState.userInteracting && !flyMode) {
    camState.autoRotateOffset += dt * (started ? 0.028 : 0.085);
  }
  const ease = Math.min(1, dt * 4.0);
  camState.az += (camState.targetAz + camState.autoRotateOffset - camState.az) * ease;
  camState.pol += (camState.targetPol - camState.pol) * ease;
  camState.dist += (camState.targetDist - camState.dist) * ease;
  camState.tx += (camState.targetTx - camState.tx) * ease;
  camState.tz += (camState.targetTz - camState.tz) * ease;

  camera.position.set(
    camState.tx + camState.dist * Math.sin(camState.pol) * Math.sin(camState.az),
    camState.dist * Math.cos(camState.pol) + 3.5,
    camState.tz + camState.dist * Math.sin(camState.pol) * Math.cos(camState.az)
  );
  camera.lookAt(camState.tx, 1.2, camState.tz);

  // Project Tappable Landmark Pins + Personal Local Pin
  const activeSet = new Set(ERA_STYLES[currentEraIdx].landmarks);
  const w = window.innerWidth, h = window.innerHeight;
  for (const [key, el] of Object.entries(landmarkEls)) {
    if (!started || !activeSet.has(key)) { el.style.opacity = "0"; el.style.pointerEvents = "none"; continue; }
    projVec.copy(landmarkWorldPos[key]).project(camera);
    const sx = (projVec.x * 0.5 + 0.5) * w, sy = (-projVec.y * 0.5 + 0.5) * h;
    if (projVec.z > 1 || sx < 24 || sx > w - 66 || sy < 102 || sy > h - 150) {
      el.style.opacity = "0"; el.style.pointerEvents = "none";
    } else {
      el.style.opacity = "1"; el.style.pointerEvents = "auto";
      el.style.left = `${sx.toFixed(1)}px`; el.style.top = `${sy.toFixed(1)}px`;
    }
  }
  if (myPin && myPinEl && started) {
    projVec.copy(uvToWorld(myPin.u, myPin.v, myPin.elev_m + 950)).project(camera);
    const sx = (projVec.x * 0.5 + 0.5) * w, sy = (-projVec.y * 0.5 + 0.5) * h;
    if (projVec.z > 1 || sx < 24 || sx > w - 66 || sy < 102 || sy > h - 150) {
      myPinEl.style.opacity = "0"; myPinEl.style.pointerEvents = "none";
    } else {
      myPinEl.style.opacity = "1"; myPinEl.style.pointerEvents = "auto";
      myPinEl.style.left = `${sx.toFixed(1)}px`; myPinEl.style.top = `${sy.toFixed(1)}px`;
    }
  }

  renderer.render(scene, camera);
}

boot();
