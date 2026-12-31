import * as THREE from "./lib/three.module.min.js";
import { getLiveSky } from "./sky.js";
import { SoundscapeEngine } from "./soundscape.js";

const ELEV_SCALE = 0.0095;
const WORLD_SIZE = 100;

const ERA_STYLES = [
  {
    seaLevelM: 420, morph: 0.48,
    skyTop: "#0f2942", skyHorizon: "#6892a3", fog: "#244a61",
    waterDeep: "#0a2e47", waterShallow: "#26879c",
    low: "#19333a", mid: "#3f4b49", high: "#696159", peak: "#9c9186",
    snow: 0.0, rivers: 0.0, pasture: 0.0, city: 0.0, stars: 0.12,
    lightDir: [0.55, 0.55, -0.45],
    cam: { az: -0.52, pol: 1.02, dist: 70, tx: -7, tz: -4 },
    landmarks: ["cypress", "santiago_peak"],
  },
  {
    seaLevelM: 215, morph: 0.72,
    skyTop: "#0c2d4d", skyHorizon: "#6fa9c4", fog: "#2c6180",
    waterDeep: "#062c4d", waterShallow: "#2099b0",
    low: "#295252", mid: "#6e7352", high: "#8c7f62", peak: "#b5aa94",
    snow: 0.0, rivers: 0.0, pasture: 0.0, city: 0.0, stars: 0.05,
    lightDir: [0.45, 0.72, -0.35],
    cam: { az: -0.68, pol: 1.04, dist: 66, tx: -8, tz: -4 },
    landmarks: ["cypress", "santiago_peak", "palos_verdes"],
  },
  {
    seaLevelM: -120, morph: 1.0,
    skyTop: "#1f3c5c", skyHorizon: "#d6b07c", fog: "#7a796e",
    waterDeep: "#0b2842", waterShallow: "#2d6d82",
    low: "#6d7849", mid: "#8a7e52", high: "#766957", peak: "#e5ecf5",
    snow: 1.0, rivers: 0.35, pasture: 0.0, city: 0.0, stars: 0.08,
    lightDir: [-0.65, 0.38, -0.42],
    cam: { az: -0.82, pol: 1.06, dist: 62, tx: -8, tz: -3 },
    landmarks: ["cypress", "santiago_peak", "palos_verdes", "coyote_hills"],
  },
  {
    seaLevelM: 0, morph: 1.0,
    skyTop: "#1a3554", skyHorizon: "#e4a46b", fog: "#666b6b",
    waterDeep: "#082947", waterShallow: "#267b8e",
    low: "#3d6b43", mid: "#6e7a48", high: "#807358", peak: "#a89d8a",
    snow: 0.15, rivers: 1.0, pasture: 0.0, city: 0.0, stars: 0.15,
    lightDir: [0.78, 0.32, -0.35],
    cam: { az: -0.58, pol: 1.02, dist: 56, tx: -8, tz: -4 },
    landmarks: ["cypress", "puvungna", "santiago_peak", "coyote_hills"],
  },
  {
    seaLevelM: 0, morph: 1.0,
    skyTop: "#1d4a7a", skyHorizon: "#d9c49e", fog: "#7a868c",
    waterDeep: "#093154", waterShallow: "#2c8299",
    low: "#8f854d", mid: "#a18a54", high: "#857256", peak: "#b5a68f",
    snow: 0.0, rivers: 0.55, pasture: 0.15, city: 0.0, stars: 0.0,
    lightDir: [0.35, 0.78, 0.25],
    cam: { az: -0.42, pol: 1.02, dist: 60, tx: -8, tz: -4 },
    landmarks: ["cypress", "puvungna", "santiago_peak", "seal_beach"],
  },
  {
    seaLevelM: 0, morph: 1.0,
    skyTop: "#245482", skyHorizon: "#ebd0a0", fog: "#8b9396",
    waterDeep: "#0b3559", waterShallow: "#2d839b",
    low: "#4c7847", mid: "#7d8553", high: "#7d715c", peak: "#afa391",
    snow: 0.0, rivers: 0.35, pasture: 1.0, city: 0.08, stars: 0.0,
    lightDir: [0.62, 0.52, 0.22],
    cam: { az: -0.48, pol: 1.02, dist: 50, tx: -8, tz: -3 },
    landmarks: ["cypress", "racetrack", "long_beach", "santiago_peak"],
  },
  {
    seaLevelM: 0, morph: 1.0,
    skyTop: "#131736", skyHorizon: "#c46c49", fog: "#423347",
    waterDeep: "#08172b", waterShallow: "#1f4961",
    low: "#2c3140", mid: "#45424a", high: "#544c4d", peak: "#756a68",
    snow: 0.0, rivers: 0.15, pasture: 0.1, city: 0.58, stars: 0.45,
    lightDir: [-0.82, 0.2, 0.35],
    cam: { az: -0.72, pol: 1.04, dist: 54, tx: -6, tz: -2 },
    landmarks: ["cypress", "racetrack", "long_beach", "anaheim", "santiago_peak"],
  },
  {
    seaLevelM: 0, morph: 1.0,
    skyTop: "#030712", skyHorizon: "#10213d", fog: "#081122",
    waterDeep: "#030c1a", waterShallow: "#0d2b45",
    low: "#101726", mid: "#172030", high: "#1e2736", peak: "#344154",
    snow: 0.0, rivers: 0.12, pasture: 0.0, city: 1.0, stars: 1.0,
    lightDir: [0.3, 0.65, -0.5],
    cam: { az: -0.56, pol: 0.94, dist: 64, tx: -8, tz: -2 },
    landmarks: ["cypress", "seal_beach", "long_beach", "palos_verdes", "santiago_peak"],
  },
];

const cA = new THREE.Color();
const cB = new THREE.Color();
function lerpColor(hexA, hexB, f, out = new THREE.Color()) {
  cA.set(hexA);
  cB.set(hexB);
  return out.copy(cA).lerp(cB, f);
}
function lerp(a, b, f) { return a + (b - a) * f; }
function formatTime(sec) {
  if (!isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}

let research = null;
let terrainMeta = null;
let narrationManifest = {};
let soundscape = new SoundscapeEngine();
let narrationAudio = new Audio();
narrationAudio.preload = "auto";

let started = false;
let currentEraIdx = 0;
let sliderPos = 0;
let targetSliderPos = 0;
let futureSlrM = 0;
let autoTour = false;
let soundMuted = false;

const camState = {
  az: -0.55, pol: 1.08, dist: 74, tx: 4, tz: 2,
  targetAz: -0.55, targetPol: 1.08, targetDist: 74, targetTx: 4, targetTz: 2,
  userInteracting: false, autoRotateOffset: 0,
};

const canvas = document.getElementById("scene");
const landmarkLayer = document.getElementById("landmark-layer");
const splashEl = document.getElementById("splash");
const btnBegin = document.getElementById("btn-begin");
const hudTop = document.getElementById("hud-top");
const hudYear = document.getElementById("hud-year");
const hudTitle = document.getElementById("hud-title");
const hudSub = document.getElementById("hud-sub");
const telemetryEl = document.getElementById("telemetry");
const telemetryText = document.getElementById("telemetry-text");
const captionBar = document.getElementById("caption-bar");
const captionText = document.getElementById("caption-text");
const bottomDock = document.getElementById("bottom-dock");
const storyDrawer = document.getElementById("story-drawer");
const drawerHandle = document.getElementById("drawer-handle");
const eraArt = document.getElementById("era-art");
const artCard = document.getElementById("art-card");
const btnNarrate = document.getElementById("btn-narrate");
const narratePlayIcon = document.getElementById("narrate-play-icon");
const narratePauseIcon = document.getElementById("narrate-pause-icon");
const narrateLabel = document.getElementById("narrate-label");
const audioProgress = document.getElementById("audio-progress");
const audioTime = document.getElementById("audio-time");
const futurePanel = document.getElementById("future-panel");
const futureSlider = document.getElementById("future-slider");
const futureVal = document.getElementById("future-val");
const factsList = document.getElementById("facts-list");
const timeSlider = document.getElementById("time-slider");
const timelineNodes = document.getElementById("timeline-nodes");
const btnTour = document.getElementById("btn-tour");
const btnSound = document.getElementById("btn-sound");
const iconSoundOn = document.getElementById("icon-sound-on");
const iconSoundOff = document.getElementById("icon-sound-off");
const btnSources = document.getElementById("btn-sources");
const lightbox = document.getElementById("lightbox");
const lightboxImg = document.getElementById("lightbox-img");
const lightboxCap = document.getElementById("lightbox-cap");
const lightboxClose = document.getElementById("lightbox-close");
const sourcesModal = document.getElementById("sources-modal");
const sourcesContent = document.getElementById("sources-content");
const sourcesClose = document.getElementById("sources-close");

let renderer, scene, camera;
let terrainMat, waterMat, waterMesh, skyMat, starsPoints, celestialOrb;
let beaconGroup, beaconRing1, beaconRing2;
let landmarkEls = {};
let landmarkWorldPos = {};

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
  for (const m of manJson) narrationManifest[m.id] = m;

  initScene(new Int16Array(demBuf), terrainMeta);
  buildTimelineUI();
  buildSourcesModal();
  bindEvents();
  selectEra(0, false);
  animate();
}

function uvToWorld(u, v, elevM = 0) {
  return new THREE.Vector3(
    (u - 0.5) * WORLD_SIZE,
    elevM * ELEV_SCALE,
    (v - 0.5) * WORLD_SIZE
  );
}

function initScene(heights, meta) {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 0.5, 600);

  skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTop: { value: new THREE.Color("#0a1c2e") },
      uHorizon: { value: new THREE.Color("#4b6b78") },
    },
    vertexShader: `
      varying vec3 vPos;
      void main() {
        vPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uTop;
      uniform vec3 uHorizon;
      varying vec3 vPos;
      void main() {
        float h = clamp(normalize(vPos).y * 1.45, 0.0, 1.0);
        vec3 col = mix(uHorizon, uTop, pow(h, 0.65));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(260, 32, 20), skyMat));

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
    starCol[i * 3] = tint > 0.7 ? 1.0 : 0.82;
    starCol[i * 3 + 1] = tint > 0.35 ? 0.92 : 0.88;
    starCol[i * 3 + 2] = tint < 0.35 ? 1.0 : 0.80;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute("color", new THREE.BufferAttribute(starCol, 3));
  const starMat = new THREE.PointsMaterial({
    size: 1.45, vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false,
  });
  starsPoints = new THREE.Points(starGeo, starMat);
  scene.add(starsPoints);

  celestialOrb = new THREE.Mesh(
    new THREE.SphereGeometry(5.5, 20, 20),
    new THREE.MeshBasicMaterial({ color: 0xfff0c8, transparent: true, opacity: 0.92 })
  );
  scene.add(celestialOrb);

  const N = meta.grid;
  const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, N - 1, N - 1);
  geo.rotateX(-Math.PI / 2);

  const posAttr = geo.attributes.position;
  const elevAttr = new Float32Array(posAttr.count);
  const riverAttr = new Float32Array(posAttr.count);

  const riverSegs = [];
  for (const pts of Object.values(meta.rivers || {})) {
    for (let i = 0; i < pts.length - 1; i++) {
      riverSegs.push([pts[i].u, pts[i].v, pts[i + 1].u, pts[i + 1].v]);
    }
  }
  function distToSeg(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1, dy = y2 - y1;
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy + 1e-9)));
    const cx = x1 + t * dx, cy = y1 + t * dy;
    return Math.hypot(px - cx, py - cy);
  }

  for (let i = 0; i < posAttr.count; i++) {
    const ix = i % N;
    const iy = Math.floor(i / N);
    const h = heights[iy * N + ix];
    elevAttr[i] = h;
    posAttr.setY(i, h * ELEV_SCALE);

    const u = ix / (N - 1);
    const v = iy / (N - 1);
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
      uLightDir: { value: new THREE.Vector3(0.5, 0.7, -0.4).normalize() },
      uFogColor: { value: new THREE.Color("#1b3648") },
      uLow: { value: new THREE.Color("#3d6b43") },
      uMid: { value: new THREE.Color("#6e7a48") },
      uHigh: { value: new THREE.Color("#807358") },
      uPeak: { value: new THREE.Color("#b5a68f") },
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

      void main() {
        vUv = uv;
        vRiver = aRiver;
        float ancientElev = aElev < 0.0 ? aElev * 0.75 : aElev * mix(0.65, 1.0, uMorph) - (1.0 - uMorph) * 65.0;
        vElev = mix(ancientElev, aElev, uMorph);
        vec3 p = position;
        p.y = vElev * 0.0095;
        vNormal = normalize(normalMatrix * normal);
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uSeaLevel;
      uniform float uFutureSlr;
      uniform vec3 uLightDir;
      uniform vec3 uFogColor;
      uniform vec3 uLow;
      uniform vec3 uMid;
      uniform vec3 uHigh;
      uniform vec3 uPeak;
      uniform float uSnow;
      uniform float uRivers;
      uniform float uPasture;
      uniform float uCity;
      uniform float uTime;

      varying float vElev;
      varying float vRiver;
      varying vec3 vNormal;
      varying vec3 vWorldPos;
      varying vec2 vUv;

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

        vec3 col = mix(uLow, uMid, smoothstep(12.0, 220.0, h));
        col = mix(col, uHigh, smoothstep(220.0, 820.0, h));
        col = mix(col, uPeak, smoothstep(820.0, 1550.0, h));
        col = mix(col, uHigh * 0.78, smoothstep(0.18, 0.55, slope) * 0.55);

        if (uSnow > 0.01) {
          float snowMask = smoothstep(920.0, 1380.0, h) * (1.0 - smoothstep(0.35, 0.7, slope));
          col = mix(col, vec3(0.92, 0.96, 1.0), snowMask * uSnow);
        }

        if (uPasture > 0.01 && h > 2.0 && h < 75.0) {
          vec2 cell = floor(vUv * 58.0);
          float r = hash21(cell);
          vec3 patchCol = mix(vec3(0.24, 0.48, 0.25), vec3(0.62, 0.65, 0.34), r);
          float mask = smoothstep(75.0, 20.0, h) * smoothstep(1.0, 5.0, h);
          col = mix(col, patchCol, mask * uPasture * 0.55);
        }

        if (uRivers > 0.01 && vRiver > 0.02) {
          vec3 riverCol = vec3(0.18, 0.58, 0.72);
          vec3 lushCol = vec3(0.20, 0.47, 0.26);
          col = mix(col, lushCol, smoothstep(0.05, 0.45, vRiver) * uRivers * 0.65);
          col = mix(col, riverCol, smoothstep(0.55, 0.92, vRiver) * uRivers * 0.92);
        }

        float subDepth = max(0.0, uSeaLevel - h);
        col = mix(col, vec3(0.04, 0.14, 0.22), smoothstep(0.0, 240.0, subDepth) * 0.72);

        float amb = mix(0.42, 0.26, uCity);
        col *= (amb + diff * (1.0 - amb) * 1.18);

        if (uCity > 0.01 && h > 2.5 && h < 170.0) {
          // Fine arterial grid (freeways & boulevards)
          vec2 maj = abs(fract(vUv * 42.0) - 0.5);
          float arterial = smoothstep(0.475, 0.498, max(maj.x, maj.y));
          vec2 minG = abs(fract(vUv * 145.0) - 0.5);
          float street = smoothstep(0.465, 0.497, max(minG.x, minG.y)) * 0.45;
          // Pinpoint twinkling neighborhood lights
          vec2 pCell = floor(vUv * 360.0);
          float sp = hash21(pCell);
          float twinkle = 0.78 + 0.22 * sin(uTime * 2.4 + sp * 40.0);
          float dots = smoothstep(0.84, 0.99, sp) * twinkle;
          float plainMask = smoothstep(170.0, 38.0, h) * smoothstep(2.0, 6.5, h) * (1.0 - smoothstep(0.14, 0.30, slope));
          vec3 amber = vec3(1.0, 0.70, 0.30);
          vec3 warmWhite = vec3(1.0, 0.94, 0.80);
          vec3 lights = amber * (arterial * 0.95 + street * 0.55) + mix(amber, warmWhite, sp) * dots * 1.15;
          col += lights * plainMask * uCity * 0.88;
        }

        if (uFutureSlr > 0.05 && h >= -1.0 && h <= uFutureSlr) {
          float pulse = 0.75 + 0.25 * sin(uTime * 3.0);
          col = mix(col, vec3(0.24, 0.88, 1.0) * pulse, 0.85);
        }

        float dist = length(cameraPosition - vWorldPos);
        float fogF = smoothstep(55.0, 175.0, dist);
        col = mix(col, uFogColor, fogF * 0.82);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  scene.add(new THREE.Mesh(geo, terrainMat));

  waterMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uDeep: { value: new THREE.Color("#072033") },
      uShallow: { value: new THREE.Color("#1c6b7c") },
      uLightDir: { value: new THREE.Vector3(0.5, 0.7, -0.4).normalize() },
      uFogColor: { value: new THREE.Color("#1b3648") },
    },
    vertexShader: `
      uniform float uTime;
      varying vec3 vWorldPos;
      varying float vWave;
      void main() {
        vec3 p = position;
        float w = sin(p.x * 0.35 + uTime * 1.1) * 0.06 + cos(p.z * 0.42 - uTime * 0.9) * 0.05;
        p.y += w;
        vWave = w;
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uDeep;
      uniform vec3 uShallow;
      uniform vec3 uLightDir;
      uniform vec3 uFogColor;
      varying vec3 vWorldPos;
      varying float vWave;
      void main() {
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 N = normalize(vec3(vWave * 1.4, 1.0, -vWave * 1.2));
        float fresnel = pow(1.0 - max(dot(V, N), 0.0), 3.0);
        vec3 H = normalize(normalize(uLightDir) + V);
        float spec = pow(max(dot(N, H), 0.0), 48.0) * 0.65;
        vec3 col = mix(uDeep, uShallow, 0.38 + fresnel * 0.55) + vec3(1.0, 0.92, 0.78) * spec;

        float dist = length(cameraPosition - vWorldPos);
        float fogF = smoothstep(55.0, 175.0, dist);
        col = mix(col, uFogColor, fogF * 0.85);
        gl_FragColor = vec4(col, 0.78);
      }
    `,
  });
  const waterGeo = new THREE.PlaneGeometry(118, 118, 56, 56);
  waterGeo.rotateX(-Math.PI / 2);
  waterMesh = new THREE.Mesh(waterGeo, waterMat);
  scene.add(waterMesh);

  const cyp = meta.landmarks.cypress;
  const cypPos = uvToWorld(cyp.u, cyp.v, cyp.elev_m);
  beaconGroup = new THREE.Group();
  beaconGroup.position.copy(cypPos);

  const spireGeo = new THREE.CylinderGeometry(0.14, 0.32, 11.5, 16, 1, true);
  spireGeo.translate(0, 5.75, 0);
  beaconGroup.add(new THREE.Mesh(spireGeo, new THREE.MeshBasicMaterial({
    color: 0xf4c570, transparent: true, opacity: 0.52, side: THREE.DoubleSide, depthWrite: false,
  })));

  const orb = new THREE.Mesh(
    new THREE.SphereGeometry(0.65, 16, 16),
    new THREE.MeshBasicMaterial({ color: 0xfff0c2 })
  );
  orb.position.y = 0.8;
  beaconGroup.add(orb);

  const ringGeo = new THREE.RingGeometry(1.1, 1.45, 32);
  ringGeo.rotateX(-Math.PI / 2);
  beaconRing1 = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({
    color: 0xf4c570, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false,
  }));
  beaconRing1.position.y = 0.25;
  beaconGroup.add(beaconRing1);

  beaconRing2 = beaconRing1.clone();
  beaconRing2.material = beaconRing1.material.clone();
  beaconGroup.add(beaconRing2);
  scene.add(beaconGroup);

  for (const [key, lm] of Object.entries(meta.landmarks)) {
    const el = document.createElement("div");
    el.className = "lm-pin" + (key === "cypress" ? " primary" : "");
    el.textContent = key === "cypress" ? "CYPRESS · 90630" : lm.name;
    landmarkLayer.appendChild(el);
    landmarkEls[key] = el;
    landmarkWorldPos[key] = uvToWorld(lm.u, lm.v, lm.elev_m + (key === "cypress" ? 1350 : 280));
  }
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
    era.facts.forEach((f) => {
      if (!links.some((l) => l.url === f.url)) links.push({ source: f.source, url: f.url });
    });
    groups.set(`${era.shortLabel} — ${era.title}`, links);
  });

  let html = `
    <div class="src-group">
      <h4>3D Elevation &amp; Bathymetry Model</h4>
      <p style="margin:0 0 6px;">Real 256×256 digital elevation model spanning Palos Verdes to the Santa Ana Mountains (-896.8 m San Pedro Channel to +1,707.9 m Santiago Peak), built from AWS Terrain Tiles (Mapzen/Tilezen Terrarium DEM combining USGS 3DEP and GEBCO bathymetry).</p>
    </div>
  `;
  for (const [title, links] of groups.entries()) {
    html += `<div class="src-group"><h4>${title}</h4>`;
    for (const l of links) {
      html += `<a href="${l.url}" target="_blank" rel="noopener noreferrer">↗ ${l.source}</a>`;
    }
    html += `</div>`;
  }
  sourcesContent.innerHTML = html;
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

  Array.from(timelineNodes.children).forEach((el, i) => {
    el.classList.toggle("active", i === currentEraIdx);
  });

  eraArt.src = `./assets/art/${era.id}.jpg`;
  eraArt.alt = `${era.title} matte painting`;
  factsList.innerHTML = era.facts
    .map(
      (f) => `
      <div class="fact-item">
        <div>${f.text}</div>
        <a class="fact-src" href="${f.url}" target="_blank" rel="noopener noreferrer">Source: ${f.source} ↗</a>
      </div>`
    )
    .join("");

  const isTonight = era.id === "tonight";
  futurePanel.classList.toggle("hidden", !isTonight);
  if (!isTonight && futureSlrM !== 0) {
    futureSlrM = 0;
    futureSlider.value = "0";
    futureVal.textContent = "Today (+0.0 m)";
  }

  camState.targetAz = st.cam.az;
  camState.targetPol = st.cam.pol;
  camState.targetDist = st.cam.dist;
  camState.targetTx = st.cam.tx;
  camState.targetTz = st.cam.tz;
  camState.autoRotateOffset = 0;

  if (started) soundscape.setEra(era.id);

  const audioSrc = `./assets/audio/${era.id}.mp3`;
  if (!narrationAudio.src.endsWith(audioSrc)) {
    narrationAudio.pause();
    narrationAudio.src = audioSrc;
    narrationAudio.load();
    updateAudioUI(false);
    captionBar.classList.add("hidden");
  }
  if (playAudio && started && !soundMuted) {
    playNarration();
  }
  updateTelemetry();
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
  const i0 = Math.floor(fIdx);
  const i1 = Math.min(ERA_STYLES.length - 1, i0 + 1);
  const frac = fIdx - i0;
  const sl = lerp(ERA_STYLES[i0].seaLevelM, ERA_STYLES[i1].seaLevelM, frac);

  if (currentEraIdx === 7 && frac < 0.05) {
    const sky = getLiveSky(new Date());
    if (futureSlrM > 0.05) {
      const ft = (futureSlrM * 3.28084).toFixed(1);
      telemetryText.textContent = `Future Coast: +${futureSlrM.toFixed(1)} m (+${ft} ft) · ${sky.summary}`;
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
  const sign = slRound > 0 ? "+" : "";
  telemetryText.textContent = `Sea Level: ${sign}${slRound} m · ${status}`;
}

function stopAutoTour() {
  autoTour = false;
  btnTour.classList.remove("active");
}

function bindEvents() {
  btnBegin.addEventListener("click", () => {
    started = true;
    soundscape.init();
    soundscape.setEra(research.eras[currentEraIdx].id);
    splashEl.classList.add("fade-out");
    hudTop.classList.remove("hidden");
    telemetryEl.classList.remove("hidden");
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
    const nearest = Math.round(Number(timeSlider.value) / 100);
    selectEra(nearest, started && !soundMuted);
  });

  drawerHandle.addEventListener("click", () => {
    const collapsed = storyDrawer.classList.toggle("collapsed");
    drawerHandle.setAttribute("aria-expanded", String(!collapsed));
  });

  btnNarrate.addEventListener("click", () => {
    if (narrationAudio.paused) playNarration();
    else pauseNarration();
  });

  narrationAudio.addEventListener("timeupdate", () => {
    const dur = narrationAudio.duration || 1;
    const cur = narrationAudio.currentTime || 0;
    audioProgress.style.width = `${Math.min(100, (cur / dur) * 100)}%`;
    audioTime.textContent = formatTime(cur);

    const era = research.eras[currentEraIdx];
    const man = narrationManifest[era.id];
    if (!narrationAudio.paused && man && man.segments && man.segments.length) {
      const sentences = era.narration.match(/[^.!?]+[.!?]+/g) || [era.narration];
      const sIdx = Math.min(sentences.length - 1, Math.floor((cur / dur) * sentences.length));
      captionText.textContent = sentences[sIdx].trim();
      captionBar.classList.remove("hidden");
    }
  });

  narrationAudio.addEventListener("ended", () => {
    soundscape.setDucked(false);
    updateAudioUI(false);
    captionBar.classList.add("hidden");
    if (autoTour) {
      if (currentEraIdx < research.eras.length - 1) {
        setTimeout(() => {
          if (autoTour) selectEra(currentEraIdx + 1, true);
        }, 1200);
      } else {
        stopAutoTour();
      }
    }
  });

  btnTour.addEventListener("click", () => {
    autoTour = !autoTour;
    btnTour.classList.toggle("active", autoTour);
    if (autoTour) {
      if (currentEraIdx === research.eras.length - 1) selectEra(0, true);
      else playNarration();
    }
  });

  btnSound.addEventListener("click", () => {
    soundMuted = !soundMuted;
    soundscape.setMuted(soundMuted);
    narrationAudio.muted = soundMuted;
    iconSoundOn.classList.toggle("hidden", soundMuted);
    iconSoundOff.classList.toggle("hidden", !soundMuted);
  });

  const applySlr = (m) => {
    futureSlrM = m;
    futureSlider.value = String(m);
    const ft = (m * 3.28084).toFixed(1);
    futureVal.textContent = m < 0.05 ? "Today (+0.0 m)" : `+${m.toFixed(1)} m (+${ft} ft)`;
    updateTelemetry();
  };
  futureSlider.addEventListener("input", () => applySlr(Number(futureSlider.value)));
  futurePanel.querySelectorAll("button[data-slr]").forEach((b) => {
    b.addEventListener("click", () => applySlr(Number(b.dataset.slr)));
  });

  artCard.addEventListener("click", () => {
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

  let pointers = new Map();
  let lastDist = 0;
  let lastX = 0, lastY = 0;

  canvas.addEventListener("pointerdown", (e) => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    camState.userInteracting = true;
    lastX = e.clientX; lastY = e.clientY;
    if (pointers.size === 2) {
      const pts = Array.from(pointers.values());
      lastDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    }
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX; lastY = e.clientY;
      camState.targetAz -= dx * 0.0065;
      camState.targetPol = Math.max(0.42, Math.min(1.36, camState.targetPol - dy * 0.0055));
    } else if (pointers.size === 2) {
      const pts = Array.from(pointers.values());
      const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (lastDist > 0) {
        camState.targetDist = Math.max(26, Math.min(115, camState.targetDist - (d - lastDist) * 0.14));
      }
      lastDist = d;
    }
  });
  const endPtr = (e) => {
    pointers.delete(e.pointerId);
    if (pointers.size === 0) camState.userInteracting = false;
  };
  canvas.addEventListener("pointerup", endPtr);
  canvas.addEventListener("pointercancel", endPtr);

  canvas.addEventListener("wheel", (e) => {
    camState.targetDist = Math.max(26, Math.min(115, camState.targetDist + e.deltaY * 0.04));
  }, { passive: true });

  window.addEventListener("resize", () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  window.__DEEP_TIME = {
    begin: () => btnBegin.click(),
    setEra: (idx) => {
      selectEra(idx, false);
      sliderPos = idx;
      targetSliderPos = idx;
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
    setFutureSlr: (m) => {
      futureSlrM = m;
      futureSlider.value = String(m);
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
  const i0 = Math.floor(fIdx);
  const i1 = Math.min(ERA_STYLES.length - 1, i0 + 1);
  const frac = fIdx - i0;
  const s0 = ERA_STYLES[i0];
  const s1 = ERA_STYLES[i1];

  const seaLevel = lerp(s0.seaLevelM, s1.seaLevelM, frac);
  terrainMat.uniforms.uMorph.value = lerp(s0.morph, s1.morph, frac);
  terrainMat.uniforms.uSeaLevel.value = seaLevel;
  terrainMat.uniforms.uFutureSlr.value = currentEraIdx === 7 ? futureSlrM : 0.0;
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

  const lx = lerp(s0.lightDir[0], s1.lightDir[0], frac);
  const ly = lerp(s0.lightDir[1], s1.lightDir[1], frac);
  const lz = lerp(s0.lightDir[2], s1.lightDir[2], frac);
  terrainMat.uniforms.uLightDir.value.set(lx, ly, lz).normalize();
  waterMat.uniforms.uLightDir.value.copy(terrainMat.uniforms.uLightDir.value);

  const liveSky = getLiveSky(new Date());
  starsPoints.rotation.y = liveSky.lstRad;
  starsPoints.material.opacity = lerp(s0.stars, s1.stars, frac);

  if (fIdx > 6.5) {
    const alt = Math.max(0.18, liveSky.isNight ? Math.max(0.25, liveSky.moonAlt) : Math.max(0.25, liveSky.sunAlt));
    const az = liveSky.isNight ? liveSky.moonAz : liveSky.sunAz;
    celestialOrb.position.set(
      Math.cos(alt) * Math.sin(az) * 210,
      Math.sin(alt) * 210,
      Math.cos(alt) * Math.cos(az) * 210
    );
    celestialOrb.material.color.set(liveSky.isNight ? 0xe6eeff : 0xfff0c2);
  } else {
    celestialOrb.position.copy(terrainMat.uniforms.uLightDir.value).multiplyScalar(210);
    celestialOrb.material.color.set(0xffe6b3);
  }

  waterMesh.position.y = (seaLevel + (currentEraIdx === 7 ? futureSlrM : 0)) * ELEV_SCALE;

  const p1 = (elapsed * 0.55) % 1;
  const p2 = (elapsed * 0.55 + 0.5) % 1;
  beaconRing1.scale.setScalar(0.8 + p1 * 2.4);
  beaconRing1.material.opacity = (1 - p1) * 0.72;
  beaconRing2.scale.setScalar(0.8 + p2 * 2.4);
  beaconRing2.material.opacity = (1 - p2) * 0.72;

  if (!camState.userInteracting) {
    camState.autoRotateOffset += dt * (started ? 0.032 : 0.09);
  }
  const ease = Math.min(1, dt * 3.8);
  camState.az += (camState.targetAz + camState.autoRotateOffset - camState.az) * ease;
  camState.pol += (camState.targetPol - camState.pol) * ease;
  camState.dist += (camState.targetDist - camState.dist) * ease;
  camState.tx += (camState.targetTx - camState.tx) * ease;
  camState.tz += (camState.targetTz - camState.tz) * ease;

  camera.position.set(
    camState.tx + camState.dist * Math.sin(camState.pol) * Math.sin(camState.az),
    camState.dist * Math.cos(camState.pol) + 4,
    camState.tz + camState.dist * Math.sin(camState.pol) * Math.cos(camState.az)
  );
  camera.lookAt(camState.tx, 1.5, camState.tz);

  const activeSet = new Set(ERA_STYLES[currentEraIdx].landmarks);
  const w = window.innerWidth;
  const h = window.innerHeight;
  for (const [key, el] of Object.entries(landmarkEls)) {
    if (!started || !activeSet.has(key)) {
      el.style.opacity = "0";
      continue;
    }
    projVec.copy(landmarkWorldPos[key]).project(camera);
    if (projVec.z > 1) {
      el.style.opacity = "0";
      continue;
    }
    const sx = (projVec.x * 0.5 + 0.5) * w;
    const sy = (-projVec.y * 0.5 + 0.5) * h;
    if (sx < 24 || sx > w - 24 || sy < 95 || sy > h - 155) {
      el.style.opacity = "0";
    } else {
      el.style.opacity = "1";
      el.style.left = `${sx.toFixed(1)}px`;
      el.style.top = `${sy.toFixed(1)}px`;
    }
  }

  renderer.render(scene, camera);
}

boot();
