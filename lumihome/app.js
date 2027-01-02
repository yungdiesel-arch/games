// LumiHome — Main Controller (WebXR House AR + Cozy 3D Phone Home + Room AR Preview)
import * as THREE from "./lib/three.module.min.js";
import {
  loadState, saveState, getLifeStage, getTopTraits, getMood,
  addJournal, decayNeeds, clamp,
} from "./pet.js";
import { createPortalBed, buildEgg3D, buildPet3D, getGlowTexture } from "./pet3d.js";
import {
  recordExplorationStep, tagHouseZone, boostNearestZone,
  getHouseStats, pickHidingSpot, HouseDiorama3D, renderMinimap,
} from "./house.js";
import { PetAudio } from "./audio.js";
import { SpatialWorld, pointInPolygon, clampInsidePolygon, iconForType } from "./spatial.js";
import { RoomObjectDetector } from "./detector.js";
import { saveThumb, getAllThumbs, deleteThumb, clearThumbs } from "./thumbdb.js";
import { FetchBall, BALL_R, swipeToThrow, fetchSkill, houseBounds } from "./fetch.js";

const $ = (id) => document.getElementById(id);

// ---- LumiHome version & on-screen debug log (v1.1.0 AR freeze fix)
const APP_VERSION = "2.2.2";
const DEBUG_KEY = "lumihome_debug_log_v1";
const debugLines = [];
function dbg(msg, isErr = false) {
  const line = new Date().toLocaleTimeString([], { hour12: false }) + " " + (isErr ? "ERR " : "") + msg;
  debugLines.push(line);
  if (debugLines.length > 80) debugLines.shift();
  if (!dbg._t) {
    dbg._t = setTimeout(() => {
      dbg._t = 0;
      try { localStorage.setItem(DEBUG_KEY, JSON.stringify(debugLines.slice(-40))); } catch {}
    }, 1500);
  }
  const el = document.getElementById("debug-log");
  if (el) { el.textContent = debugLines.slice(-30).join("\n"); el.scrollTop = el.scrollHeight; }
  (isErr ? console.warn : console.log)("[LumiHome] " + msg);
}
window.addEventListener("error", (e) => dbg("window error: " + (e.message || e.type), true));
window.addEventListener("unhandledrejection", (e) => dbg("unhandled rejection: " + (e.reason && (e.reason.message || e.reason.name) || e.reason), true));


const canvas = $("gl-canvas");
const roomImg = $("room-backdrop");
const overlayEl = $("ar-overlay");
const bannerEl = $("center-banner");
const minimapCanvas = $("minimap-canvas");

// Load persistent pet & house map
const loaded = loadState();
let state = loaded.state;
const audio = new PetAudio();

// Three.js Renderer (alpha: true for WebXR & Room Preview)
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: true,
  powerPreference: "high-performance",
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.xr.enabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;

const scene = new THREE.Scene();
{
  // Soft studio/room PMREM environment for glossy Pixar eyes & fur rim highlights
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x28324a);
  const sky = new THREE.HemisphereLight(0xfff4e8, 0x3b4868, 2.2);
  const key = new THREE.DirectionalLight(0xfff2dc, 2.4); key.position.set(2, 4, 3);
  const rim = new THREE.DirectionalLight(0x9ce8ff, 1.4); rim.position.set(-3, 2, -2);
  envScene.add(sky, key, rim);
  scene.environment = pmrem.fromScene(envScene, 0.04).texture;
  pmrem.dispose();
}
const camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.02, 24);

// Cozy twilight lighting
const hemiLight = new THREE.HemisphereLight(0xbbeeff, 0x261a4a, 1.35);
const dirLight = new THREE.DirectionalLight(0xfff4e6, 1.45);
dirLight.position.set(1.4, 2.6, 1.8);
const rimLight = new THREE.DirectionalLight(0x88e8ff, 0.8);
rimLight.position.set(-1.5, 0.8, -1.4);
scene.add(hemiLight, dirLight, rimLight);

// Hit-test reticle for WebXR Home Base placement
const reticle = new THREE.Group();
reticle.matrixAutoUpdate = false;
reticle.visible = false;
const retRing = new THREE.Mesh(
  new THREE.RingGeometry(0.11, 0.15, 36).rotateX(-Math.PI / 2),
  new THREE.MeshBasicMaterial({ color: 0x67f3ff, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthTest: false })
);
const retInner = new THREE.Mesh(
  new THREE.CircleGeometry(0.025, 20).rotateX(-Math.PI / 2),
  new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthTest: false })
);
retRing.renderOrder = 999;
retInner.renderOrder = 999;
reticle.add(retRing, retInner);
scene.add(reticle);

// Home Base Coordinate Frame Root (everything in the house map lives inside this Group!)
const homeRoot = new THREE.Group();
scene.add(homeRoot);

const portalBed = createPortalBed();
homeRoot.add(portalBed);

const diorama = new HouseDiorama3D(homeRoot);
diorama.sync(state);

// v1.5.0 Soft visible AR outlines on discovered surfaces (Floor / Couch / Table / Chair)
const arSurfaceGroup = new THREE.Group();
arSurfaceGroup.visible = false;
homeRoot.add(arSurfaceGroup);
let arSurfaceSig = "";

// Active 3D Egg or Pet Rig
let eggRig = null;
let petRig = null;
let currentBuiltStage = null;
const petPos = new THREE.Vector3(state.house.petPos.x || 0, 0, state.house.petPos.z || 0);
const petTarget = new THREE.Vector3(petPos.x, 0, petPos.z);
let petFacing = 0;
let petHappyTimer = 0;
let eggWobbleBoost = 0;

// v1.3.0 Spatial Recognition & Deliberate Hop Locomotion
const spatial = new SpatialWorld();
let petSurface = null;     // current raised surface object from state.house.surfaces, or null for floor
let targetSurface = null;  // desired raised surface, or null for floor
let treatSurface = null;   // raised surface the active treat sits on, or null for floor
let petHop = null;         // { start, end, t, duration, peakY, toSurface, thenTarget }
let reticleSurfaceLabel = "Floor";
let reticleSurfaceType = "floor";
let lastXRFrame = null;
let xrPlaneAt = 0;
let xrBgHitAt = 0;
let xrSurfSyncAt = 0;

// v1.4.0 On-device ML Room Object Detector + Floating AR Labels + Manual Label Tool
const detector = new RoomObjectDetector();
let showARLabels = false;
let showDevInfo = false;
let showMinimapOverlay = false;
let swipeHintShownThisSession = false;
let xrHitRetryDone = false;
let pendingLabel = null; // { cat, label, step, firstPt }
let editingObjId = null;
let guideTargetObjId = null;
let lastPersonWaveAt = 0;
let arLabelsAt = 0;
let petActivity = "";
const _projV = new THREE.Vector3();

// v1.5.0 Multi-ray hit-test grid, Guided Scan Room, and Cam AR Move Portal state
let xrGridHitSources = [];
let scanRoomActive = false;
let scanRoomStartedAt = 0;
let pendingCamPortalMove = false;

// Tossed Star-Berry Treat
const treatGroup = new THREE.Group();
treatGroup.visible = false;
const treatCore = new THREE.Mesh(
  new THREE.OctahedronGeometry(0.026, 1),
  new THREE.MeshStandardMaterial({ color: 0xffb36b, emissive: 0xff78b8, emissiveIntensity: 0.8, roughness: 0.2 })
);
const treatHalo = new THREE.Sprite(new THREE.SpriteMaterial({
  map: getGlowTexture(), color: 0xffe082, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false,
}));
treatHalo.scale.set(0.14, 0.14, 1);
treatGroup.add(treatCore, treatHalo);
homeRoot.add(treatGroup);
let treatActive = false;

function rebuildPetOrEgg() {
  if (eggRig) { homeRoot.remove(eggRig.root); eggRig = null; }
  if (petRig) { homeRoot.remove(petRig.root); petRig = null; }
  const stage = getLifeStage(state.pet);
  currentBuiltStage = stage.id;
  if (!state.pet.hatched) {
    eggRig = buildEgg3D(state.pet.dna);
    eggRig.root.position.set(0, 0, 0);
    homeRoot.add(eggRig.root);
  } else {
    petRig = buildPet3D(state.pet.dna, stage.id);
    petRig.setStageScale(stage.scale);
    petRig.root.position.copy(petPos);
    homeRoot.add(petRig.root);
  }
}
rebuildPetOrEgg();

// App Mode & WebXR State
let appMode = "home"; // "home" | "xr" | "preview"
let walkMode = "explore"; // "explore" | "follow"
let hideGame = null; // null | { spot, giggleTimer, hapticTimer, found }
let xrSession = null;
let xrHitTestSource = null;
let xrAnchor = null;
let lastHitResult = null;
let xrBasePlaced = false;
let lastRecordPos = new THREE.Vector3(999, 0, 999);
let depthCoverCooldown = 0;

// Camera Orbit State (Phone Home & Room AR Preview)
let orbitYaw = 0.22;
let orbitPitch = 0.48;
let orbitDist = 1.65;
let dragging = false, dragMoved = false, lastPx = 0, lastPy = 0;

// UI Helpers
let toastTimer = 0;
const recentToasts = new Map();
function showToast(msg) {
  const now = performance.now();
  const prev = recentToasts.get(msg) || 0;
  if (now - prev < 10000) return; // deduplicate repeated messages for 10s
  recentToasts.set(msg, now);
  const el = $("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2000);
}

function spawnPopEmoji(emoji, x = window.innerWidth * 0.5, y = window.innerHeight * 0.48) {
  const el = document.createElement("div");
  el.className = "fx-pop";
  el.textContent = emoji;
  el.style.left = x + "px";
  el.style.top = y + "px";
  (overlayEl || document.body).appendChild(el);
  setTimeout(() => el.remove(), 980);
}

function updateHUD() {
  const stage = getLifeStage(state.pet);
  const mood = getMood(state.pet);
  const hStats = getHouseStats(state);
  $("hud-name").textContent = state.pet.name;
  $("hud-stage").textContent = stage.label;
  const moodEm = $("hud-mood-emoji");
  if (moodEm) moodEm.textContent = state.pet.hatched ? mood.emoji : "🥚";
  if ($("hud-mood")) $("hud-mood").textContent = state.pet.hatched
    ? `${mood.emoji} ${mood.label} · ${getTopTraits(state.pet)[0]}`
    : `🥚 Tap Star-Egg (${state.pet.eggTaps}/3)`;
  const avgNeed = (state.pet.needs.hunger + state.pet.needs.energy + state.pet.needs.fun + state.pet.needs.affection) / 400;
  const ring = $("needs-ring-arc");
  if (ring) {
    ring.setAttribute("stroke-dashoffset", String((94.2 * (1 - clamp(avgNeed, 0.05, 1))).toFixed(1)));
    ring.style.stroke = avgNeed < 0.35 ? "#ff7b9c" : avgNeed < 0.6 ? "#ffd36e" : "#67f3ff";
  }

  for (const k of ["hunger", "energy", "fun", "affection"]) {
    const v = Math.round(state.pet.needs[k]);
    $("val-" + k).textContent = v + "%";
    $("bar-" + k).style.width = v + "%";
  }

  if ($("minimap-lbl")) $("minimap-lbl").textContent = `${hStats.sqM} m²`;
  if ($("btn-walk")) $("btn-walk").innerHTML = walkMode === "follow"
    ? '<span>🚶</span>Follow'
    : '<span>🧭</span>Explore';
  $("minimap-wrap")?.classList.toggle("hidden", !showMinimapOverlay);
  $("xr-diag")?.classList.toggle("hidden", !(showDevInfo && appMode === "xr"));

  if (!state.pet.hatched) {
    bannerEl.textContent = `🌀 Tap the glowing Star-Egg (${3 - state.pet.eggTaps} left) to hatch your pet!`;
    bannerEl.classList.remove("hidden", "hot");
  } else if (hideGame) {
    bannerEl.classList.remove("hidden");
  } else if (appMode === "xr" && !xrBasePlaced) {
    bannerEl.textContent = "Move phone slowly over the floor, or tap Place Here";
    bannerEl.classList.remove("hidden", "hot");
  } else {
    bannerEl.classList.add("hidden");
  }
  const pb = $("xr-place-bar");
  if (pb) pb.classList.toggle("hidden", !(appMode === "xr" && !xrBasePlaced));
  const tb = $("ar-tools-bar");
  if (tb) tb.classList.toggle("hidden", !(appMode === "xr" || appMode === "camera"));
  const sr = $("btn-scan-room");
  if (sr) sr.classList.toggle("hidden", appMode !== "xr");
  arSurfaceGroup.visible = appMode === "xr" && xrBasePlaced;
}

// Camera AR (No-WebXR fallback using getUserMedia + optional gyro)
let cameraStream = null;
let camPrevClear = null;
let gyroActive = false;
let gyroBaseBeta = null;
let gyroBaseGamma = null;

function onDeviceOrientation(e) {
  if (appMode !== "camera" || e.beta == null || e.gamma == null) return;
  if (gyroBaseBeta === null) { gyroBaseBeta = e.beta; gyroBaseGamma = e.gamma; return; }
  const dy = clamp((e.gamma - gyroBaseGamma) * 0.012, -0.55, 0.55);
  const dp = clamp((e.beta - gyroBaseBeta) * 0.008, -0.22, 0.35);
  orbitYaw += (dy - orbitYaw) * 0.12;
  orbitPitch += (clamp(0.26 + dp, 0.08, 0.7) - orbitPitch) * 0.12;
}

function stopCamera() {
  if (cameraStream) {
    try { cameraStream.getTracks().forEach((t) => t.stop()); } catch {}
    cameraStream = null;
  }
  const v = $("camera-video");
  if (v) { v.srcObject = null; v.classList.add("hidden"); }
  document.body.classList.remove("in-cam");
  if (camPrevClear && appMode !== "xr") {
    renderer.setClearColor(camPrevClear.color, camPrevClear.alpha);
    camPrevClear = null;
  }
  if (gyroActive) {
    window.removeEventListener("deviceorientation", onDeviceOrientation);
    gyroActive = false;
  }
  gyroBaseBeta = null; gyroBaseGamma = null;
}

async function enterCameraAR() {
  audio.init();
  stopXR();
  stopCamera();
  appMode = "camera";
  roomImg.classList.add("hidden");
  diorama.setVisible(false);
  homeRoot.position.set(0, -0.44, 0.15);
  homeRoot.rotation.set(0, 0, 0);
  homeRoot.visible = true;
  reticle.visible = false;
  orbitYaw = 0.0; orbitPitch = 0.24; orbitDist = 1.24;
  saveLastMode("camera");
  setModeButtons("mode-camera");

  if (!camPrevClear) {
    camPrevClear = { color: renderer.getClearColor(new THREE.Color()).clone(), alpha: renderer.getClearAlpha() };
  }
  renderer.setClearColor(0x000000, 0);
  document.body.classList.add("in-cam");

  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("Camera API unavailable");
    cameraStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });
    const v = $("camera-video");
    v.srcObject = cameraStream;
    v.classList.remove("hidden");
    await v.play().catch(() => {});
    if (typeof DeviceOrientationEvent !== "undefined" && typeof DeviceOrientationEvent.requestPermission !== "function") {
      window.addEventListener("deviceorientation", onDeviceOrientation);
      gyroActive = true;
    }
    petSurface = null; targetSurface = null; petHop = null; petPos.y = 0;
    detector.camSource = "gum";
    detector.init().catch(() => {});
    dbg("Camera AR started (no WebXR)");
    showToast("📷 Camera AR (no spatial tracking) — placement is approximate on virtual floor");
  } catch (e) {
    dbg("Camera AR fallback: " + errText(e), true);
    stopCamera();
    showToast("Camera unavailable — opening Room AR Preview");
    return enterRoomPreview();
  }
  updateHUD();
}

const LAST_MODE_KEY = "lumihome_last_mode";
let lastSavedMode = (() => { try { return localStorage.getItem(LAST_MODE_KEY) || "home"; } catch { return "home"; } })();
function saveLastMode(m) {
  lastSavedMode = m;
  try { localStorage.setItem(LAST_MODE_KEY, m); } catch {}
}

// Mode Switching
function enterPhoneHome(opts = {}) {
  stopXR();
  stopCamera();
  appMode = "home";
  if (!opts || !opts.silent) saveLastMode("home");
  roomImg.classList.add("hidden");
  diorama.setVisible(true);
  diorama.sync(state);
  homeRoot.position.set(0, -0.15, 0);
  homeRoot.rotation.set(0, 0, 0);
  homeRoot.visible = true;
  reticle.visible = false;
  orbitYaw = 0.18; orbitPitch = 0.42; orbitDist = 1.38;
  setModeButtons("mode-home");
  updateHUD();
}

function enterRoomPreview() {
  stopXR();
  stopCamera();
  appMode = "preview";
  saveLastMode("preview");
  roomImg.classList.remove("hidden");
  diorama.setVisible(false);
  homeRoot.position.set(0, -0.44, 0.2);
  homeRoot.rotation.set(0, 0, 0);
  homeRoot.visible = true;
  reticle.visible = false;
  orbitYaw = 0.0; orbitPitch = 0.26; orbitDist = 1.28;
  setModeButtons("mode-preview");
  updateHUD();
}

// ---------------------------------------------------------------------------
// WebXR "Enter House AR" — v1.1.0 hardened path
// Root cause of the v1.0 freeze: the session requested optional "depth-sensing"
// with usagePreference cpu-optimized. On ARCore phones that grant it, three.js
// r170 calls XRWebGLBinding depth lookup every frame, which throws
// ("...the depth-sensing usage must be 'gpu-optimized'") when depth is CPU
// based. three.js schedules the NEXT XR frame only after its callback returns,
// so that exception stops the XR frame loop for good: frozen last frame.
// Fix: never request depth-sensing, guard every per-frame step, add a watchdog.
// ---------------------------------------------------------------------------
let xrStarting = false;
let xrSafeSession = false;
let xrFrames = 0;
let xrLastFrameAt = 0;
let xrStartedAt = 0;
let xrFrameErrors = 0;
let xrLastHitCount = 0;
let xrFps = 0;
let xrFpsFrames = 0;
let xrFpsAt = 0;
let xrDiagAt = 0;
let xrLastErr = "";
let xrWatchdogTimer = 0;
let xrAutoSafeTried = false;
let xrFailReason = "";
let xrPrevClear = null;
let xrLightProbe = null;
const SAFE_AR_KEY = "lumihome_safe_ar";
let xrSupported = null;
if (navigator.xr && typeof navigator.xr.isSessionSupported === "function") {
  navigator.xr.isSessionSupported("immersive-ar").then((ok) => { xrSupported = !!ok; }).catch(() => { xrSupported = null; });
}

function safeAREnabled() {
  try { return localStorage.getItem(SAFE_AR_KEY) === "1"; } catch { return false; }
}
function withTimeout(promise, ms, label) {
  let t;
  return Promise.race([
    promise,
    new Promise((_, rej) => { t = setTimeout(() => rej(new Error(label + " timed out after " + ms + " ms")), ms); }),
  ]).finally(() => clearTimeout(t));
}
function errText(e) {
  if (!e) return "unknown error";
  return (e.name ? e.name + ": " : "") + (e.message || String(e));
}

async function enterHouseXR(opts = {}) {
  if (xrStarting) return;
  audio.init();
  stopCamera();
  if (!navigator.xr) {
    showToast("WebXR unavailable — opening Camera AR");
    return enterCameraAR();
  }
  const safe = !!opts.safe || safeAREnabled();
  xrStarting = true;
  xrFailReason = "";
  try {
    if (xrSupported === false) {
      showToast("This browser doesn't support WebXR AR — opening Room AR Preview");
      return enterRoomPreview();
    }

    // Depth sensing is deliberately NOT requested (see note above).
    // Safe AR: only hit-test + DOM overlay.
    // Call requestSession synchronously (no awaits before it!) so Chrome preserves transient user activation.
    const attempts = safe
      ? [{ requiredFeatures: ["hit-test"], optionalFeatures: ["local-floor", "dom-overlay"], domOverlay: { root: overlayEl } },
         { requiredFeatures: ["hit-test"], optionalFeatures: ["dom-overlay"], domOverlay: { root: overlayEl } },
         { requiredFeatures: ["hit-test"] }]
      : [{ requiredFeatures: ["hit-test"], optionalFeatures: ["local-floor", "plane-detection", "camera-access", "dom-overlay", "anchors", "light-estimation"], domOverlay: { root: overlayEl } },
         { requiredFeatures: ["hit-test"], optionalFeatures: ["local-floor", "plane-detection", "dom-overlay"], domOverlay: { root: overlayEl } },
         { requiredFeatures: ["hit-test"], optionalFeatures: ["local-floor", "dom-overlay"], domOverlay: { root: overlayEl } },
         { requiredFeatures: ["hit-test"] }];

    let lastErr = null;
    xrSession = null;
    dbg("requestSession immersive-ar " + (safe ? "[Safe AR] " : "") + JSON.stringify(attempts[0].optionalFeatures || []));
    const firstPromise = navigator.xr.requestSession("immersive-ar", attempts[0]);
    for (let i = 0; i < attempts.length; i++) {
      try {
        if (i > 0) dbg("requestSession fallback #" + i + " " + JSON.stringify(attempts[i].optionalFeatures || []));
        xrSession = await (i === 0 ? firstPromise : navigator.xr.requestSession("immersive-ar", attempts[i]));
        break;
      } catch (e) {
        lastErr = e;
        dbg("requestSession failed: " + errText(e), true);
        if (e && (e.name === "SecurityError" || e.name === "NotAllowedError")) break;
      }
    }
    if (!xrSession) throw lastErr || new Error("Could not start AR session");

    const session = xrSession;
    xrSafeSession = safe;
    session.addEventListener("end", () => onXREnded(session));

    // Transparent clear so the camera passthrough shows through in AR
    if (!xrPrevClear) {
      xrPrevClear = { color: renderer.getClearColor(new THREE.Color()).clone(), alpha: renderer.getClearAlpha() };
    }
    renderer.setClearColor(0x000000, 0);
    try { renderer.xr.setFramebufferScaleFactor(safe ? 0.7 : 0.8); } catch {}

    // Reference space: prefer local-floor, fall back to local (three.js default is local-floor)
    let refType = "local-floor";
    try {
      await withTimeout(session.requestReferenceSpace("local-floor"), 4000, "local-floor reference space");
    } catch (e) {
      refType = "local";
      dbg("local-floor unavailable, using local: " + errText(e));
    }
    renderer.xr.setReferenceSpaceType(refType);
    await withTimeout(renderer.xr.setSession(session), 10000, "Starting AR rendering");

    spatial.reset(refType);
    detector.bindXR(session, renderer.getContext());
    if (detector.enabled) detector.init().catch(() => {});
    petSurface = null; targetSurface = null; petHop = null; petPos.y = 0;

    // Hit-test fix (v2.2.0): use plain { space: viewerSpace } (no entityTypes restriction that breaks ARCore hits!)
    // plus 2 spec-compliant XRRay offset rays so surfaces build reliably without throttling ARCore subscriptions.
    xrHitTestSource = null;
    xrGridHitSources = [];
    xrHitRetryDone = false;
    try {
      const viewerSpace = await withTimeout(session.requestReferenceSpace("viewer"), 4000, "viewer space");
      xrHitTestSource = await withTimeout(session.requestHitTestSource({ space: viewerSpace }), 4000, "center hit-test");
      if (xrHitTestSource) xrGridHitSources.push(xrHitTestSource);
      if (typeof window.XRRay === "function") {
        const dirs = [
          { x: 0, y: -0.16, z: -1, w: 0 }, // slight downward ray for floor & seat surfaces
          { x: 0.15, y: -0.05, z: -1, w: 0 }, // slight right ray
        ];
        for (const d of dirs) {
          try {
            const ray = new window.XRRay({ x: 0, y: 0, z: 0, w: 1 }, d);
            const hs = await withTimeout(session.requestHitTestSource({ space: viewerSpace, offsetRay: ray }), 2500, "offset hit-test");
            if (hs) xrGridHitSources.push(hs);
          } catch {}
        }
      }
      dbg("hit-test ready: " + xrGridHitSources.length + " rays (plain viewer + XRRay)");
    } catch (e) {
      dbg("hit-test unavailable: " + errText(e), true);
    }

    xrLightProbe = null;
    if (!safe && typeof session.requestLightProbe === "function") {
      try {
        const lp = session.requestLightProbe();
        if (lp && typeof lp.then === "function") lp.then((p) => { xrLightProbe = p; }).catch(() => { xrLightProbe = null; });
      } catch { xrLightProbe = null; }
    }

    appMode = "xr";
    xrBasePlaced = false;
    xrAnchor = null;
    xrFrames = 0;
    xrFrameErrors = 0;
    xrLastHitCount = 0;
    xrFps = 0;
    xrFpsFrames = 0;
    xrLastErr = "";
    xrStartedAt = performance.now();
    xrFpsAt = xrStartedAt;
    xrDiagAt = 0;
    xrLastFrameAt = xrStartedAt;
    const diagEl = $("xr-diag");
    if (diagEl) { diagEl.textContent = "v" + APP_VERSION + " · XR (" + refType + ")…"; diagEl.classList.toggle("hidden", !showDevInfo); }
    $("floor-coach")?.classList.remove("hidden");
    const cb = $("floor-coach-bar"); if (cb) cb.style.width = Math.round(spatial.scanProgress * 100) + "%";
    roomImg.classList.add("hidden");
    $("camera-video")?.classList.add("hidden");
    diorama.setVisible(false);
    homeRoot.visible = false;
    reticle.visible = false;
    document.body.classList.add("in-xr");
    saveLastMode("xr");
    setModeButtons("mode-xr");
    updateHUD();
    dbg("AR session started (" + refType + (safe ? ", Safe AR" : "") + ", features: " + ((session.enabledFeatures || []).join(",") || "n/a") + ")");
    startXRWatchdog(session);
    session.addEventListener("select", onXRSelect);
  } catch (e) {
    dbg("Could not start AR: " + errText(e), true);
    if (xrSession) { try { xrSession.end(); } catch {} }
    xrSession = null;
    showARProblem("Could not start AR. " + errText(e));
  } finally {
    xrStarting = false;
  }
}

function onXREnded(session) {
  if (xrSession && xrSession !== session) return; // stale session
  clearTimeout(xrWatchdogTimer);
  xrSession = null; xrHitTestSource = null; xrGridHitSources = []; xrAnchor = null; xrLightProbe = null;
  stopScanRoom();
  document.body.classList.remove("in-xr");
  $("xr-diag")?.classList.add("hidden");
  $("xr-place-bar")?.classList.add("hidden");
  $("floor-coach")?.classList.add("hidden");
  $("surface-pill")?.classList.add("hidden");
  detector.unbindXR();
  lastXRFrame = null;
  if (xrPrevClear) { renderer.setClearColor(xrPrevClear.color, xrPrevClear.alpha); xrPrevClear = null; }
  try { renderer.xr.setFramebufferScaleFactor(1); } catch {}
  dbg("AR session ended" + (xrFailReason ? " (watchdog: " + xrFailReason + ")" : ""));
  enterPhoneHome({ silent: true });
  if (xrFailReason) {
    const reason = xrFailReason;
    xrFailReason = "";
    showARProblem(reason);
  }
}

function startXRWatchdog(session) {
  clearTimeout(xrWatchdogTimer);
  const startedAt = performance.now();
  const tick = () => {
    if (xrSession !== session || appMode !== "xr") return;
    const now = performance.now();
    const stalledStart = xrFrames === 0 && now - startedAt > 2500;
    const stalledLater = xrFrames > 0 && now - xrLastFrameAt > 2500;
    if (stalledStart || stalledLater || xrFrameErrors >= 30) {
      const why = stalledStart
        ? "AR started but no frame was drawn within 2.5 s."
        : stalledLater ? "AR frames stopped updating." : "AR hit repeated errors.";
      xrFailReason = why + (debugLines.filter((l) => l.includes("ERR")).slice(-2).join(" | ") || "");
      dbg("Watchdog: " + xrFailReason, true);
      session.end().catch(() => {});
      return;
    }
    xrWatchdogTimer = setTimeout(tick, 700);
  };
  xrWatchdogTimer = setTimeout(tick, 2600);
}

function showARProblem(reason) {
  $("ar-problem-text").textContent = reason || "AR stopped unexpectedly.";
  $("ar-problem").classList.remove("hidden");
}
function hideARProblem() { $("ar-problem").classList.add("hidden"); }

function stopXR() {
  if (xrSession) { xrSession.end().catch(() => {}); xrSession = null; }
}

function setModeButtons(activeId) {
  for (const id of ["mode-home", "mode-xr", "mode-camera", "mode-preview"]) {
    const el = $(id);
    if (el) el.classList.toggle("active", id === activeId);
  }
  const arPill = $("btn-enter-ar");
  if (arPill) {
    const inXR = activeId === "mode-xr";
    arPill.classList.toggle("hidden", inXR);
    const resume = !inXR && lastSavedMode === "xr";
    arPill.textContent = resume ? "✦ Resume AR" : "✦ Enter AR";
    arPill.classList.toggle("resume-glow", resume);
  }
}

function recalibrateFloor(newFloorY, reason) {
  if (appMode !== "xr") return;
  const oldY = homeRoot.position.y;
  homeRoot.position.y = newFloorY;
  // Keep floor-bound pet & treats firmly on the recalibrated floor
  if (!petSurface && !petHop) petPos.y = 0;
  if (treatActive && !treatSurface) treatGroup.position.y = 0.03;
  spatial.syncToHouseMemory(state, homeRoot);
  $("floor-coach")?.classList.add("hidden");
  dbg("Floor recalibrated (" + reason + "): " + oldY.toFixed(2) + "m -> " + newFloorY.toFixed(2) + "m");
  showToast("✨ Found your floor!");
}

function updateSurfacePill(type, label) {
  reticleSurfaceType = type || "floor";
  reticleSurfaceLabel = label || "Floor";
  const pill = $("surface-pill");
  if (!pill) return;
  if (appMode !== "xr") { pill.classList.add("hidden"); return; }
  pill.textContent = reticleSurfaceLabel;
  pill.className = "surface-pill" + (type === "couch" ? " surf-couch" : type === "table" ? " surf-table" : "");
}

function pingNewFind() {
  try { navigator.vibrate?.(28); } catch {}
  try { if (audio && typeof audio.playChirp === "function") audio.playChirp(); } catch {}
}

function liftDetectionsTo3D(dets, srcCanvas = null) {
  if (!dets || !dets.length) return 0;
  let added = 0;
  const now = performance.now();

  for (const d of dets) {
    // Privacy: People are transient live labels only — NEVER stored as furniture or thumbnails
    if (d.isPerson || d.type === "person") {
      if (now - lastPersonWaveAt > 12000 && state.pet.hatched) {
        lastPersonWaveAt = now;
        if (petRig && typeof petRig.triggerHappy === "function") petRig.triggerHappy();
        showToast("👋 " + state.pet.name + " waved at you!");
      }
      continue;
    }

    // Multi-point box sampling (bottom-center, center, mid-left/right) with outlier rejection
    const samplePts = [
      [d.nx, d.bottomNy],
      [d.nx, d.ny],
      [clamp(d.nx - (d.bw || 0.1) * 0.25, 0.05, 0.95), d.bottomNy],
      [clamp(d.nx + (d.bw || 0.1) * 0.25, 0.05, 0.95), d.bottomNy],
    ];
    const hits = [];
    for (const [sx, sy] of samplePts) {
      ndc.x = sx * 2 - 1;
      ndc.y = -(sy * 2 - 1);
      raycaster.setFromCamera(ndc, camera);
      const hit = appMode === "xr" ? spatial.raycastWorld(raycaster.ray, homeRoot) : null;
      if (hit) {
        hits.push({ x: clamp(hit.localPoint.x, -4.0, 4.0), y: hit.height || 0, z: clamp(hit.localPoint.z, -4.0, 4.0) });
      } else {
        floorPlane.constant = -homeRoot.position.y;
        const pt = new THREE.Vector3();
        if (raycaster.ray.intersectPlane(floorPlane, pt)) {
          const lp = homeRoot.worldToLocal(pt);
          hits.push({ x: clamp(lp.x, -3.0, 3.0), y: 0, z: clamp(lp.z, -3.0, 3.0) });
        }
      }
    }
    if (!hits.length) continue;

    // Median + outlier rejection (> 0.65m from median)
    const xs = hits.map((h) => h.x).sort((a, b) => a - b);
    const zs = hits.map((h) => h.z).sort((a, b) => a - b);
    const mx = xs[Math.floor(xs.length / 2)], mz = zs[Math.floor(zs.length / 2)];
    const inliers = hits.filter((h) => Math.hypot(h.x - mx, h.z - mz) <= 0.65);
    const use = inliers.length ? inliers : hits;
    const lx = use.reduce((s, h) => s + h.x, 0) / use.length;
    const ly = use.reduce((s, h) => s + h.y, 0) / use.length;
    const lz = use.reduce((s, h) => s + h.z, 0) / use.length;

    // Sanity check: when raised surfaces exist, "Couch" must be near seat height (0.20–0.78m)
    const hasRaised = (state.house.surfaces || []).some((s) => s.type !== "floor" && (s.height || 0) >= 0.22);
    if (d.type === "couch" && hasRaised && (ly < 0.20 || ly > 0.78)) continue;
    const estW = clamp((d.bw || 0.25) * 2.4, 0.3, 2.2);
    const res = SpatialWorld.upsertObject(state, {
      type: d.type, label: d.label, source: "auto", fromML: true, confidence: d.confidence,
      x: lx, y: ly, z: lz, width: estW,
    });
    if (res.obj && srcCanvas && !res.obj.hasThumb) {
      const thumb = detector.cropThumbnail(d, srcCanvas);
      if (thumb) {
        res.obj.hasThumb = true;
        saveThumb(res.obj.id, thumb, false).catch(() => {});
      }
    }
    if (res.isNew && res.obj) {
      added++;
      pingNewFind();
      showToast((d.icon || iconForType(d.type)) + " Found " + res.obj.label + " (" + Math.round(d.confidence * 100) + "%)");
      // Lumi reaction: sniff at newly discovered object!
      if (state.pet.hatched && !guideTargetObjId && !petHop) {
        petTarget.set(clamp(res.obj.x, -2.5, 2.5), 0, clamp(res.obj.z, -2.5, 2.5));
      }
    }
  }
  if (added > 0) {
    if (appMode !== "xr") diorama.sync(state);
    saveState(state);
    updateHUD();
  }
  return added;
}

async function openHomeInventory(filterStr = "") {
  const sheet = $("home-inventory-sheet");
  if (!sheet) return;
  sheet.classList.remove("hidden");
  SpatialWorld.inferRoomsAndGraph(state);
  const invMap = $("inv-minimap-canvas");
  if (invMap) renderMinimap(invMap, state, appMode === "xr" ? getCameraLocalPos() : null, petPos, !!hideGame);
  const objs = state.house.objects || [];
  const rooms = state.house.rooms || [];
  const graph = state.house.roomGraph || [];
  const q = (filterStr || $("inv-search")?.value || "").trim().toLowerCase();

  $("inv-summary").textContent = objs.length + " objects · " + rooms.length + " rooms remembered";
  const graphEl = $("inv-graph");
  if (graphEl) {
    if (graph.length) {
      graphEl.textContent = "🚪 Connected rooms: " + graph.map((g) => g.from + " ↔ " + g.to).join(" · ");
      graphEl.classList.remove("hidden");
    } else {
      graphEl.classList.add("hidden");
    }
  }

  const thumbs = await getAllThumbs().catch(() => ({}));
  const filtered = objs.filter((o) => !q || (o.label || "").toLowerCase().includes(q) || (o.room || "").toLowerCase().includes(q) || (o.type || "").toLowerCase().includes(q));
  const listEl = $("inv-list");
  if (!filtered.length) {
    listEl.innerHTML = '<p class="note-txt">' + (objs.length ? "No matching objects." : "No objects scanned yet. Tap 🔍 Scan Home in AR to map your rooms!") + "</p>";
    return;
  }

  const grouped = new Map();
  for (const o of filtered) {
    const r = o.room || "Unassigned";
    if (!grouped.has(r)) grouped.set(r, []);
    grouped.get(r).push(o);
  }

  listEl.innerHTML = "";
  for (const [roomName, items] of grouped.entries()) {
    const h = document.createElement("div");
    h.className = "inv-room-head";
    h.textContent = "📍 " + roomName + " (" + items.length + ")";
    listEl.appendChild(h);

    for (const o of items) {
      const card = document.createElement("div");
      card.className = "inv-card";
      const thumbUrl = thumbs[o.id];
      const thumbHtml = thumbUrl
        ? '<img class="inv-thumb" src="' + thumbUrl + '" alt="" />'
        : '<div class="inv-thumb">' + iconForType(o.type) + "</div>";
      const conf = o.source === "manual" ? "Manual ✓" : Math.round((o.confidence || 0.6) * 100) + "%";
      const seen = (o.sightings || o.hits || 1) + "× seen";
      card.innerHTML = thumbHtml +
        '<div class="inv-meta"><div class="inv-name">' + iconForType(o.type) + " " + o.label + '</div><div class="inv-sub">' + conf + " · " + seen + " · (" + o.x.toFixed(1) + "m, " + o.z.toFixed(1) + "m)</div></div>" +
        '<div class="inv-actions"><button class="inv-btn primary" data-act="show">🧭 Show</button><button class="inv-btn" data-act="edit">✏️</button><button class="inv-btn" data-act="del">🗑️</button></div>';
      card.querySelector('[data-act="show"]').addEventListener("click", () => {
        sheet.classList.add("hidden");
        startGuideTo(o.id);
      });
      card.querySelector('[data-act="edit"]').addEventListener("click", () => {
        sheet.classList.add("hidden");
        openEditLabelSheet(o.id);
      });
      card.querySelector('[data-act="del"]').addEventListener("click", async () => {
        state.house.objects = (state.house.objects || []).filter((x) => x.id !== o.id);
        await deleteThumb(o.id).catch(() => {});
        diorama.sync(state); saveState(state); updateFloatingLabels(); updateHUD();
        openHomeInventory();
      });
      listEl.appendChild(card);
    }
  }
}

function startGuideTo(objId) {
  const obj = (state.house.objects || []).find((o) => o.id === objId);
  if (!obj) return;
  guideTargetObjId = objId;
  $("guide-target-lbl").textContent = iconForType(obj.type) + " " + obj.label + (obj.room ? " (" + obj.room + ")" : "");
  $("guide-arrow")?.classList.remove("hidden");
  hopToObject(objId);
}

function stopGuide() {
  guideTargetObjId = null;
  $("guide-arrow")?.classList.add("hidden");
}

function updateGuideArrow() {
  const el = $("guide-arrow");
  if (!el || !guideTargetObjId) return;
  const obj = (state.house.objects || []).find((o) => o.id === guideTargetObjId);
  if (!obj) { stopGuide(); return; }
  const targetW = new THREE.Vector3(obj.x, obj.y || 0, obj.z);
  homeRoot.localToWorld(targetW);
  const camW = new THREE.Vector3(), fwd = new THREE.Vector3();
  camera.getWorldPosition(camW);
  camera.getWorldDirection(fwd);
  const toT = targetW.clone().sub(camW);
  const dist = Math.hypot(toT.x, toT.z);
  const camYaw = Math.atan2(fwd.x, fwd.z);
  const targetYaw = Math.atan2(toT.x, toT.z);
  let rel = targetYaw - camYaw;
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;
  const deg = Math.round((-rel * 180) / Math.PI);
  const ico = $("guide-arrow-ico");
  if (ico) ico.style.transform = "rotate(" + deg + "deg)";
  $("guide-dist").textContent = dist < 0.65 ? "You're right here!" : dist.toFixed(1) + " m away · Follow " + state.pet.name;
}

function applyPendingLabelAt(localPt) {
  if (!pendingLabel || !localPt) return false;
  const x = clamp(localPt.x, -3.5, 3.5);
  const y = Math.max(0, localPt.y || 0);
  const z = clamp(localPt.z, -3.5, 3.5);

  if (pendingLabel.cat === "doorway") {
    if (pendingLabel.step === 1) {
      pendingLabel.firstPt = { x, z };
      pendingLabel.step = 2;
      bannerEl.textContent = "🚪 Now tap the RIGHT side of the doorway";
      bannerEl.classList.remove("hidden");
      showToast("Left post marked — tap the right side of the doorway");
      return true;
    }
    const p1 = pendingLabel.firstPt;
    const width = Math.max(0.55, Math.min(1.6, Math.hypot(x - p1.x, z - p1.z)));
    const yaw = Math.atan2(x - p1.x, z - p1.z);
    SpatialWorld.upsertObject(state, {
      type: "doorway", label: pendingLabel.label || "Doorway", source: "manual",
      confidence: 1.0, x: (p1.x + x) * 0.5, y: 0, z: (p1.z + z) * 0.5, width, depth: 0.2, height: 2.0, yaw,
    });
    pendingLabel = null;
    if (appMode !== "xr") diorama.sync(state);
    saveState(state);
    updateHUD();
    showToast("🚪 Saved Doorway (" + width.toFixed(2) + "m wide)!");
    return true;
  }

  SpatialWorld.upsertObject(state, {
    type: pendingLabel.cat, label: pendingLabel.label, source: "manual",
    confidence: 1.0, x, y, z,
  });
  const lbl = pendingLabel.label;
  pendingLabel = null;
  if (appMode !== "xr") diorama.sync(state);
  saveState(state);
  updateHUD();
  showToast("🏷️ Labeled " + lbl + "!");
  return true;
}

function openEditLabelSheet(objId) {
  const obj = (state.house.objects || []).find((o) => o.id === objId);
  if (!obj) return;
  editingObjId = objId;
  $("edit-label-title").textContent = iconForType(obj.type) + " " + obj.label;
  $("edit-label-meta").textContent = (obj.source === "manual" ? "Manual label" : "Auto-detected (" + Math.round((obj.confidence || 0.7) * 100) + "%)") + (obj.room ? " · " + obj.room : "");
  $("edit-label-input").value = obj.label;
  $("edit-label-sheet").classList.remove("hidden");
}

function updateFloatingLabels() {
  const wrap = $("ar-labels");
  if (!wrap) return;
  const objs = state.house.objects || [];
  if ((!showARLabels && !scanRoomActive) || !objs.length || (appMode === "xr" && !xrBasePlaced)) {
    if (wrap.childElementCount) wrap.innerHTML = "";
    return;
  }
  const W = window.innerWidth, H = window.innerHeight;
  const seen = new Set();
  for (const o of objs) {
    _projV.set(o.x, (o.y || 0) + Math.min(0.85, (o.height || 0.45) * 0.75) + 0.12, o.z);
    homeRoot.localToWorld(_projV);
    _projV.project(camera);
    if (_projV.z < -1 || _projV.z > 1) continue;
    const sx = (_projV.x * 0.5 + 0.5) * W;
    const sy = (-_projV.y * 0.5 + 0.5) * H;
    if (sx < 18 || sx > W - 18 || sy < 60 || sy > H - 150) continue;

    seen.add(o.id);
    let el = wrap.querySelector('[data-oid="' + o.id + '"]');
    if (!el) {
      el = document.createElement("button");
      el.className = "ar-label-pill";
      el.dataset.oid = o.id;
      el.addEventListener("beforexrselect", (e) => e.preventDefault());
      el.addEventListener("click", (e) => { e.stopPropagation(); openEditLabelSheet(o.id); });
      wrap.appendChild(el);
    }
    el.classList.toggle("manual", o.source === "manual");
    const pct = o.source === "manual" ? "✓" : Math.round((o.confidence || 0.7) * 100) + "%";
    el.innerHTML = iconForType(o.type) + " " + o.label + '<span class="conf">' + pct + "</span>";
    el.style.left = Math.round(sx) + "px";
    el.style.top = Math.round(sy) + "px";
  }
  for (const ch of Array.from(wrap.children)) {
    if (!seen.has(ch.dataset.oid)) ch.remove();
  }
}

function rebuildARSurfaceOutlines() {
  const surfs = state.house.surfaces || [];
  const sig = surfs.map((s) => s.id + ":" + s.type + ":" + (s.polygon?.length || 0) + ":" + Math.round((s.area || 0) * 10)).join("|");
  if (sig === arSurfaceSig) return;
  arSurfaceSig = sig;
  while (arSurfaceGroup.children.length) arSurfaceGroup.remove(arSurfaceGroup.children[0]);

  for (const s of surfs) {
    if (!s.polygon || s.polygon.length < 3) continue;
    const col = s.type === "couch" ? 0xffb266 : s.type === "table" ? 0xc58cff : s.type === "chair" ? 0x6bffc8 : 0x67f3ff;
    const y = (s.height || 0) + 0.008;
    const pts = s.polygon.map((p) => new THREE.Vector3(p.x, y, p.z));
    const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
    const line = new THREE.LineLoop(lineGeo, new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: s.type === "floor" ? 0.35 : 0.85 }));
    arSurfaceGroup.add(line);

    if (s.type !== "floor") {
      // Soft glowing translucent top outline fill so user clearly sees Couch / Table / Chair recognized!
      const shape = new THREE.Shape(s.polygon.map((p) => new THREE.Vector2(p.x, -p.z)));
      const fillGeo = new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2);
      const fill = new THREE.Mesh(fillGeo, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false }));
      fill.position.y = y;
      arSurfaceGroup.add(fill);
    }
  }
}

function startScanRoom() {
  if (appMode !== "xr") {
    showToast("Open House AR first to scan your room");
    return;
  }
  scanRoomActive = true;
  scanRoomStartedAt = performance.now();
  $("scan-coach")?.classList.remove("hidden");
  $("btn-scan-room")?.classList.add("active");
  showToast("🧭 Sweep slowly over floor, couch, table & chairs!");
}

function stopScanRoom() {
  scanRoomActive = false;
  $("scan-coach")?.classList.add("hidden");
  $("btn-scan-room")?.classList.remove("active");
}

function movePortal(startFresh = false) {
  $("move-portal-sheet")?.classList.add("hidden");
  if (startFresh) resetHouseMap(true);
  if (appMode === "xr") {
    xrBasePlaced = false;
    xrAnchor = null;
    homeRoot.visible = false;
    reticle.visible = false;
    arSurfaceGroup.visible = false;
    updateHUD();
    showToast(startFresh ? "✨ Tap new floor spot to start fresh!" : "📍 Tap new floor spot — map will realign!");
  } else if (appMode === "camera") {
    pendingCamPortalMove = true;
    bannerEl.textContent = "📍 Tap anywhere on screen to move the portal";
    bannerEl.classList.remove("hidden");
    showToast("Tap anywhere to place Lumi's portal");
  }
}

function rescanRoom(keepManual = true) {
  $("rescan-sheet")?.classList.add("hidden");
  state.house.surfaces = [];
  state.house.walls = [];
  if (keepManual) {
    state.house.objects = (state.house.objects || []).filter((o) => o.source === "manual");
  } else {
    state.house.objects = [];
  }
  clearThumbs().catch(() => {});
  stopGuide();
  spatial.reset(spatial.refType);
  arSurfaceSig = "";
  rebuildARSurfaceOutlines();
  petSurface = null; targetSurface = null; petHop = null; petPos.y = 0;
  diorama.sync(state);
  saveState(state);
  updateFloatingLabels();
  updateHUD();
  if (appMode === "xr") {
    $("floor-coach")?.classList.remove("hidden");
    startScanRoom();
    showToast(keepManual ? "🔄 Rescanning room (manual labels kept)" : "🔄 Rescanning room from scratch");
  } else {
    showToast("🔄 Cleared room surfaces");
  }
}

function resetHouseMap(silent = false) {
  $("reset-map-sheet")?.classList.add("hidden");
  state.house = {
    homeBaseAnchored: false,
    petPos: { x: 0, z: 0 },
    cells: { "0,0": { visits: 1, score: 2, obstacle: false, cover: false } },
    trail: [{ x: 0, z: 0 }],
    zones: [{ id: "home-base", name: "Home Base", x: 0, z: 0, kind: "base", visits: 1, score: 5, createdAt: Date.now() }],
    surfaces: [],
    walls: [],
    objects: [],
    rooms: [],
  };
  spatial.reset(spatial.refType);
  arSurfaceSig = "";
  rebuildARSurfaceOutlines();
  petPos.set(0, 0, 0.02);
  petTarget.copy(petPos);
  petSurface = null; targetSurface = null; petHop = null;
  diorama._lastSig = "";
  diorama.sync(state);
  saveState(state);
  updateFloatingLabels();
  updateHUD();
  if (!silent) showToast("♻️ House map reset — " + state.pet.name + " is safe!");
}

function hopToObject(objId) {
  const obj = (state.house.objects || []).find((o) => o.id === objId);
  if (!obj) return;
  $("edit-label-sheet")?.classList.add("hidden");
  const s = SpatialWorld.findRaisedSurfaceAt(state, obj.x, obj.z) || ((obj.height || 0) >= 0.25
    ? { id: obj.id, type: obj.type, label: obj.label, height: obj.height, cx: obj.x, cz: obj.z, polygon: [{ x: obj.x - 0.35, z: obj.z - 0.3 }, { x: obj.x + 0.35, z: obj.z - 0.3 }, { x: obj.x + 0.35, z: obj.z + 0.3 }, { x: obj.x - 0.35, z: obj.z + 0.3 }] }
    : null);
  targetSurface = s;
  petTarget.set(obj.x, s ? s.height : 0, obj.z);
  showToast(s ? "🐾 " + state.pet.name + " is hopping onto " + obj.label + "!" : "🐾 " + state.pet.name + " is heading to " + obj.label + "!");
}

function placeHomeBaseInFront() {
  if (appMode !== "xr") return;
  const cp = new THREE.Vector3();
  const fwd = new THREE.Vector3();
  camera.getWorldPosition(cp);
  camera.getWorldDirection(fwd);
  fwd.y = 0;
  if (fwd.lengthSq() < 1e-4) fwd.set(0, 0, -1);
  fwd.normalize();
  // Never guess camera.y - const: use local-floor y = 0 or calibrated spatial.floorY!
  homeRoot.position.set(cp.x + fwd.x * 1.15, spatial.floorY, cp.z + fwd.z * 1.15);
  homeRoot.rotation.set(0, Math.atan2(-fwd.x, -fwd.z), 0);
  homeRoot.visible = true;
  xrBasePlaced = true;
  reticle.visible = false;
  state.house.homeBaseAnchored = true;
  spatial.syncToHouseMemory(state, homeRoot);
  audio.playHatchFanfare();
  showToast(spatial.floorConfirmed ? "Home Base anchored on your floor!" : "Home Base placed — sweep phone to lock exact floor");
  saveState(state);
  updateHUD();
}

function getXRTapRay(e) {
  const ray = new THREE.Ray();
  try {
    const refSpace = renderer.xr.getReferenceSpace();
    if (e && e.inputSource && e.inputSource.targetRaySpace && lastXRFrame && refSpace) {
      const pose = lastXRFrame.getPose(e.inputSource.targetRaySpace, refSpace);
      if (pose) {
        const m = new THREE.Matrix4().fromArray(pose.transform.matrix);
        ray.origin.setFromMatrixPosition(m);
        ray.direction.set(0, 0, -1).transformDirection(m).normalize();
        return ray;
      }
    }
  } catch {}
  camera.getWorldPosition(ray.origin);
  camera.getWorldDirection(ray.direction);
  return ray;
}

function onXRSelect(e) {
  if (!xrBasePlaced) {
    if (!reticle.visible) {
      if (!xrHitTestSource || performance.now() - xrStartedAt > 1800) {
        placeHomeBaseInFront();
      }
      return;
    }
    homeRoot.position.setFromMatrixPosition(reticle.matrix);
    // Keep Home Base on the floor height even if reticle momentarily brushed a couch
    if (reticleSurfaceType !== "floor") homeRoot.position.y = spatial.floorY;
    const camPos = new THREE.Vector3();
    camera.getWorldPosition(camPos);
    const yaw = Math.atan2(camPos.x - homeRoot.position.x, camPos.z - homeRoot.position.z);
    homeRoot.rotation.set(0, yaw, 0);
    homeRoot.visible = true;
    xrBasePlaced = true;
    reticle.visible = false;
    state.house.homeBaseAnchored = true;
    spatial.syncToHouseMemory(state, homeRoot);
    if (lastHitResult && typeof lastHitResult.createAnchor === "function") {
      lastHitResult.createAnchor().then((a) => { xrAnchor = a; }).catch(() => {});
    }
    audio.playHatchFanfare();
    showToast("Home Base anchored on " + (spatial.floorConfirmed ? "your floor!" : "floor estimate!"));
    saveState(state);
    updateHUD();
  } else if (!state.pet.hatched) {
    tapEgg();
  } else {
    // Raycast tap against detected planes (nearest first)
    const ray = getXRTapRay(e);
    const hit = spatial.raycastWorld(ray, homeRoot);
    if (pendingLabel && hit) {
      applyPendingLabelAt(hit.localPoint);
      return;
    }
    if (hit) {
      const surf = hit.type !== "floor"
        ? SpatialWorld.findRaisedSurfaceAt(state, hit.localPoint.x, hit.localPoint.z, hit.height)
          || { id: hit.surfaceId || "tmp", type: hit.type, label: hit.label, height: hit.height, cx: hit.localPoint.x, cz: hit.localPoint.z, polygon: [{ x: hit.localPoint.x - 0.35, z: hit.localPoint.z - 0.35 }, { x: hit.localPoint.x + 0.35, z: hit.localPoint.z - 0.35 }, { x: hit.localPoint.x + 0.35, z: hit.localPoint.z + 0.35 }, { x: hit.localPoint.x - 0.35, z: hit.localPoint.z + 0.35 }] }
        : null;
      tossTreat(hit.localPoint, surf);
      // Quiet treat toss
    } else {
      tossTreat();
    }
  }
}

// Pet Interactions
function tapEgg(clientX, clientY) {
  audio.init();
  state.pet.eggTaps += 1;
  eggWobbleBoost = 1.0;
  audio.playChirp(null, 0.9 + state.pet.eggTaps * 0.22);
  spawnPopEmoji("✨", clientX, clientY);
  if (navigator.vibrate) { try { navigator.vibrate(25); } catch {} }

  if (state.pet.eggTaps >= 3) {
    state.pet.hatched = true;
    state.pet.bornAt = Date.now();
    petPos.set(0, 0, 0.02);
    petTarget.copy(petPos);
    petHappyTimer = 2.6;
    rebuildPetOrEgg();
    audio.playHatchFanfare();
    spawnPopEmoji("🌟", clientX, clientY);
    addJournal(state, "🐣", `${state.pet.name} hatched from the Star-Egg (${state.pet.dna.paletteName}, ${state.pet.dna.earStyle} ears)!`);
    showToast(`🐣 ${state.pet.name} hatched! Tap to pet, feed, or explore your house!`);
    if (navigator.vibrate) { try { navigator.vibrate([30, 40, 50]); } catch {} }
  }
  saveState(state);
  updateHUD();
}

function petCompanion(clientX, clientY) {
  audio.init();
  if (!state.pet.hatched) return tapEgg(clientX, clientY);
  if (hideGame) return winHideAndSeek(clientX, clientY);

  petHappyTimer = 1.8;
  state.pet.needs.affection = clamp(state.pet.needs.affection + 14, 0, 100);
  state.pet.needs.fun = clamp(state.pet.needs.fun + 6, 0, 100);
  state.pet.traits.cuddly += 0.8;
  state.pet.stats.pets += 1;
  boostNearestZone(state, petPos.x, petPos.z, 2, "petted");
  audio.playPurr();
  spawnPopEmoji("💛", clientX, clientY);
  if (navigator.vibrate) { try { navigator.vibrate([18, 25, 18]); } catch {} }
  diorama.sync(state);
  saveState(state);
  updateHUD();
}


// ===================== v2.1.0 Fetch game + Come command =====================
const fetchBall = new FetchBall();
const ballGroup = new THREE.Group();
ballGroup.visible = false;
{
  const core = new THREE.Mesh(
    new THREE.SphereGeometry(BALL_R, 20, 16),
    new THREE.MeshStandardMaterial({ color: 0xd8ff4a, emissive: 0x9dff3a, emissiveIntensity: 0.9, roughness: 0.35 })
  );
  const stripe = new THREE.Mesh(
    new THREE.TorusGeometry(BALL_R * 0.98, BALL_R * 0.09, 8, 28),
    new THREE.MeshBasicMaterial({ color: 0xffffff })
  );
  stripe.rotation.x = Math.PI / 2.4;
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: getGlowTexture(), color: 0xc8ff5a, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  halo.scale.set(0.2, 0.2, 1);
  ballGroup.add(core, stripe, halo);
  ballGroup.userData.core = core;
}
homeRoot.add(ballGroup);

let fetchMode = false;          // Fetch button armed: upward swipes throw
let fetchPhase = "idle";        // idle | flying | chase | pickup | carry | drop | celebrate | tired | sit
let fetchTimer = 0;
let fetchCaughtAir = false;
let fetchLog = [];              // test/debug event log
let comeCmd = null;             // { phase: "perk" | "run" | "greet", t }
let fetchSpeedBoost = 1;
const ballMouth = new THREE.Vector3(0, -0.035, 0.085);

function flog(e) { fetchLog.push(e); if (fetchLog.length > 60) fetchLog.shift(); }
function haptic(ms) { try { navigator.vibrate?.(ms); } catch {} }
function fetchCount() { return state.pet.stats.fetches || 0; }
function updateFetchCounter() {
  const el = $("fetch-counter");
  if (el) el.textContent = "🎾 " + fetchCount() + " fetch" + (fetchCount() === 1 ? "" : "es");
}

function setFetchMode(on) {
  audio.init();
  if (!state.pet.hatched) { tapEgg(); return; }
  fetchMode = !!on;
  $("btn-fetch")?.classList.toggle("active", fetchMode);
  if (fetchMode) {
    comeCmd = null;
    if (!swipeHintShownThisSession) {
      swipeHintShownThisSession = true;
      $("fetch-hint")?.classList.remove("hidden");
    }
  } else {
    $("fetch-hint")?.classList.add("hidden");
  }
}

function cameraBasisLocal() {
  const fwdW = new THREE.Vector3();
  camera.getWorldDirection(fwdW);
  const rightW = new THREE.Vector3().crossVectors(fwdW, new THREE.Vector3(0, 1, 0)).normalize();
  const q = new THREE.Quaternion();
  homeRoot.getWorldQuaternion(q).invert();
  const fwd = fwdW.clone().applyQuaternion(q); fwd.y = 0;
  if (fwd.lengthSq() < 1e-5) fwd.set(0, 0, -1);
  fwd.normalize();
  const right = rightW.applyQuaternion(q); right.y = 0; right.normalize();
  return { fwd, right };
}

/** Throw the ball. swipe = {dx, dy, dtMs} or null for a default toss. */
function throwBall(swipe = null, opts = {}) {
  audio.init();
  if (!state.pet.hatched) { tapEgg(); return null; }
  if (hideGame) { showToast("Find " + state.pet.name + " first!"); return null; }
  comeCmd = null;
  const cam = getCameraLocalPos().clone();
  const { fwd, right } = cameraBasisLocal();
  let vel;
  if (opts.velocity) vel = opts.velocity;
  else if (swipe) vel = swipeToThrow({ ...swipe, camFwd: fwd, camRight: right });
  else vel = { x: fwd.x * 2.2, y: 2.2, z: fwd.z * 2.2 };
  const origin = opts.origin || { x: cam.x + fwd.x * 0.25, y: Math.max(0.3, cam.y - 0.15), z: cam.z + fwd.z * 0.25 };
  if (ballGroup.parent !== homeRoot) homeRoot.add(ballGroup);
  fetchBall.throwFrom(origin, vel, performance.now());
  ballGroup.visible = true;
  fetchPhase = "flying";
  fetchTimer = 0;
  fetchCaughtAir = false;
  fetchSpeedBoost = 1;
  treatActive = false; treatGroup.visible = false;
  flog("throw");
  audio.playChirp(null, 1.6);
  haptic(18);
  $("fetch-hint")?.classList.add("hidden");
  return { origin, vel };
}

function ballToMouth() {
  if (petRig?.headGroup) {
    petRig.headGroup.add(ballGroup);
    ballGroup.position.copy(ballMouth);
  }
  fetchBall.held = true;
}

function dropBallAtPet() {
  homeRoot.add(ballGroup);
  const fx = Math.sin(petFacing), fz = Math.cos(petFacing);
  const x = petPos.x + fx * 0.16, z = petPos.z + fz * 0.16;
  const surf = fetchBall.raisedAt(state, x, z);
  fetchBall.held = false;
  fetchBall.pos = { x, y: (surf ? surf.height : 0) + BALL_R, z };
  fetchBall.vel = { x: 0, y: 0, z: 0 };
  fetchBall.resting = true; fetchBall.rolling = true;
  fetchBall.support = surf; fetchBall.supportY = surf ? surf.height : 0;
  ballGroup.position.set(x, fetchBall.pos.y, z);
}

function finishFetch() {
  const st = state.pet.stats;
  st.fetches = (st.fetches || 0) + 1;
  state.pet.needs.fun = clamp(state.pet.needs.fun + 9, 0, 100);
  state.pet.needs.affection = clamp(state.pet.needs.affection + 5, 0, 100);
  state.pet.needs.energy = clamp(state.pet.needs.energy - 6, 0, 100);
  state.pet.traits.playful += 0.6;
  if (st.fetches === 1) addJournal(state, "🎾", "First fetch! " + state.pet.name + " brought the ball back!");
  else if (st.fetches === 10) addJournal(state, "🏆", "10 fetches! " + state.pet.name + " is getting really good at fetch!");
  else if (st.fetches === 25) addJournal(state, "⭐", "25 fetches! " + state.pet.name + " is a fetch pro!");
  if (fetchCaughtAir) addJournal(state, "🤸", state.pet.name + " caught the ball in mid-air!");
  saveState(state);
  updateFetchCounter();
  updateHUD();
}

function pointInFrontOfCamera(dist) {
  const cam = getCameraLocalPos();
  const { fwd } = cameraBasisLocal();
  // Don't clamp to learned bounds here: in Phone Home the orbit camera sits outside a small fresh map.
  return {
    x: clamp(cam.x + fwd.x * dist, -4.4, 4.4),
    z: clamp(cam.z + fwd.z * dist, -4.4, 4.4),
  };
}

function faceCamera(dt, rate = 8) {
  const cam = getCameraLocalPos();
  const desired = Math.atan2(cam.x - petPos.x, cam.z - petPos.z);
  let diff = desired - petFacing;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  petFacing += diff * Math.min(1, dt * rate);
}

function startCome() {
  audio.init();
  if (!state.pet.hatched) { tapEgg(); return; }
  if (hideGame) { showToast("Find " + state.pet.name + " first!"); return; }
  if (fetchBall.held) dropBallAtPet();
  fetchPhase = "idle";
  comeCmd = { phase: "perk", t: 0 };
  targetSurface = null;
  petHop = null;
  flog("come");
  audio.playChirp(null, 1.3);
  haptic(15);
  showToast("🐾 " + state.pet.name + " heard you — coming!");
}

function startSit() {
  if (!state.pet.hatched) return;
  comeCmd = null;
  if (fetchBall.held) dropBallAtPet();
  fetchPhase = "sit";
  fetchTimer = 0;
  petTarget.set(petPos.x, petPos.y, petPos.z);
  faceCameraNow();
  showToast("🪑 " + state.pet.name + " sits and waits");
  flog("sit");
}
function faceCameraNow() { faceCamera(1, 100); }

/** Called each frame BEFORE locomotion. Returns { active, desiredSurf } when fetch/come controls the pet. */
function updatePlayCommands(dt) {
  if (!state.pet.hatched) return null;
  const skill = fetchSkill(fetchCount());

  // Ball physics
  if (fetchBall.active && !fetchBall.held) {
    const evs = fetchBall.step(dt, state);
    for (const e of evs) {
      flog("ball:" + e);
      if (e === "bounce") audio.playChirp(null, 1.9);
    }
    ballGroup.position.set(fetchBall.pos.x, fetchBall.pos.y, fetchBall.pos.z);
    ballGroup.userData.core.rotation.x += fetchBall.vel.z * dt * 8;
    ballGroup.userData.core.rotation.z -= fetchBall.vel.x * dt * 8;
  }

  // ---- Come command
  if (comeCmd) {
    comeCmd.t += dt;
    targetSurface = null;
    if (comeCmd.phase === "perk") {
      faceCamera(dt, 10);
      if (comeCmd.t > 0.55) { comeCmd.phase = "run"; flog("come:run"); }
      return { active: true, desiredSurf: petSurface, hold: true };
    }
    const goal = pointInFrontOfCamera(0.5);
    if (comeCmd.phase === "run") {
      petTarget.set(goal.x, 0, goal.z);
      const d = Math.hypot(goal.x - petPos.x, goal.z - petPos.z);
      if (d < 0.12 && !petSurface && !petHop) {
        comeCmd.phase = "greet"; comeCmd.t = 0;
        petHappyTimer = 2.4;
        state.pet.needs.affection = clamp(state.pet.needs.affection + 3, 0, 100);
        audio.playPurr();
        haptic([20, 40, 20]);
        spawnPopEmoji("💛");
        showToast("💛 " + state.pet.name + " is happy to see you!");
        flog("come:greet");
      }
      fetchSpeedBoost = 1.25;
      return { active: true, desiredSurf: null };
    }
    // greet
    faceCamera(dt, 8);
    petTarget.set(petPos.x, 0, petPos.z);
    if (comeCmd.t > 2.4) { comeCmd = null; flog("come:done"); saveState(state); }
    return { active: true, desiredSurf: null, hold: true };
  }

  // ---- Fetch phases
  if (fetchPhase === "idle") return null;
  fetchTimer += dt;
  const bp = fetchBall.pos;

  if (fetchPhase === "flying") {
    // Mid-air catch on short throws
    const horiz = Math.hypot(bp.x - petPos.x, bp.z - petPos.z);
    const flightDist = Math.hypot(bp.x - getCameraLocalPos().x, bp.z - getCameraLocalPos().z);
    if (!fetchBall.resting && bp.y > 0.12 && bp.y < 0.75 && horiz < 0.34 && fetchBall.vel.y < 0.6 && !petSurface) {
      const chance = 0.22 + skill * 0.5;
      if (flightDist < 2.4 && Math.random() < chance * dt * 6) {
        fetchCaughtAir = true;
        ballToMouth();
        fetchPhase = "carry"; fetchTimer = 0;
        petHappyTimer = 0.8;
        audio.playChirp(null, 1.7); haptic(30);
        showToast("🤸 " + state.pet.name + " caught it in mid-air!");
        flog("catch:air");
        return { active: true, desiredSurf: null };
      }
    }
    if (fetchBall.resting || fetchTimer > 7) {
      // Tired check
      if (state.pet.needs.energy < 24 && Math.random() < 0.55) {
        fetchPhase = "tired"; fetchTimer = 0;
        showToast("😴 " + state.pet.name + " is too sleepy to fetch…");
        flog("tired");
        return { active: true, desiredSurf: petSurface, hold: true };
      }
      fetchPhase = "chase"; fetchTimer = 0;
      flog("chase");
    }
    return { active: true, desiredSurf: petSurface, hold: true };
  }

  if (fetchPhase === "tired") {
    if (fetchTimer > 3.2) { fetchPhase = "idle"; fetchBall.hide(); ballGroup.visible = false; }
    return { active: true, desiredSurf: petSurface, hold: true };
  }

  if (fetchPhase === "sit") {
    faceCamera(dt, 6);
    if (fetchTimer > 6) fetchPhase = "idle";
    return { active: true, desiredSurf: petSurface, hold: true };
  }

  if (fetchPhase === "chase") {
    const surf = fetchBall.support && fetchBall.supportY > 0.14 ? fetchBall.support : null;
    targetSurface = surf;
    petTarget.set(bp.x, surf ? surf.height : 0, bp.z);
    fetchSpeedBoost = 1.35 + skill * 0.45;
    const d = Math.hypot(bp.x - petPos.x, bp.z - petPos.z);
    const sameLevel = (petSurface ? petSurface.id : null) === (surf ? surf.id : null);
    if (d < 0.17 && sameLevel && !petHop) {
      fetchPhase = "pickup"; fetchTimer = 0;
      flog("pickup");
    }
    return { active: true, desiredSurf: surf };
  }

  if (fetchPhase === "pickup") {
    if (fetchTimer > 0.45) {
      ballToMouth();
      fetchPhase = "carry"; fetchTimer = 0;
      audio.playChirp(null, 1.2); haptic(20);
      flog("carry");
    }
    return { active: true, desiredSurf: petSurface, hold: true };
  }

  if (fetchPhase === "carry") {
    const goal = pointInFrontOfCamera(0.6);
    targetSurface = null;
    petTarget.set(goal.x, 0, goal.z);
    fetchSpeedBoost = 1.1 + skill * 0.3;
    const d = Math.hypot(goal.x - petPos.x, goal.z - petPos.z);
    if (d < 0.14 && !petSurface && !petHop) {
      fetchPhase = "drop"; fetchTimer = 0;
      flog("return");
    }
    return { active: true, desiredSurf: null };
  }

  if (fetchPhase === "drop") {
    faceCamera(dt, 8);
    if (fetchTimer > 0.5 && fetchBall.held) {
      dropBallAtPet();
      audio.playChirp(null, 0.9);
      flog("drop");
    }
    if (fetchTimer > 0.9) {
      fetchPhase = "celebrate"; fetchTimer = 0;
      petHappyTimer = 2.2;
      audio.playPurr(); haptic([25, 40, 25]);
      spawnPopEmoji("🎾");
      finishFetch();
      showToast("🎾 Good " + (fetchCaughtAir ? "catch" : "fetch") + "! " + fetchCount() + " total · Swipe up to throw again");
      flog("celebrate");
    }
    return { active: true, desiredSurf: null, hold: true };
  }

  if (fetchPhase === "celebrate") {
    faceCamera(dt, 6);
    if (fetchTimer > 2.2) {
      fetchPhase = "idle";
      // Keep swipe hint hidden after first throw
      flog("wait");
    }
    return { active: true, desiredSurf: null, hold: true };
  }
  return null;
}

function tossTreat(localPt = null, surf = null) {
  audio.init();
  if (!state.pet.hatched) return tapEgg();
  if (hideGame) { showToast("Find " + state.pet.name + " first!"); return; }

  const p = localPt ? localPt.clone() : new THREE.Vector3(
    petPos.x + (Math.random() - 0.5) * 0.85,
    0.03,
    petPos.z + (Math.random() - 0.5) * 0.85
  );
  p.x = clamp(p.x, -2.4, 2.4);
  p.z = clamp(p.z, -2.4, 2.4);
  treatSurface = surf || null;
  p.y = (treatSurface ? treatSurface.height : 0) + 0.03;
  treatGroup.position.copy(p);
  treatGroup.visible = true;
  treatActive = true;
  petTarget.set(p.x, 0, p.z);
  audio.playChirp(null, 1.25);
  // Quiet treat toss (no chatty toast)
}

function startHideAndSeek() {
  audio.init();
  if (!state.pet.hatched) return tapEgg();
  if (hideGame) {
    // Cancel active hide & seek
    hideGame = null;
    petRig?.setHidingVisual(false);
    showToast("Hide-and-Seek ended — " + state.pet.name + " came back out!");
    updateHUD();
    return;
  }
  const spot = pickHidingSpot(state);
  hideGame = { spot, giggleTimer: 0.6, hapticTimer: 1.0 };
  petPos.set(spot.x, 0, spot.z);
  petTarget.set(spot.x, 0, spot.z);
  petRig?.setHidingVisual(true);
  bannerEl.textContent = `🙈 ${state.pet.name} hid near ${spot.label}! Follow the spatial giggles & tap it!`;
  bannerEl.classList.remove("hidden");
  showToast(`🙈 Hide & Seek started! Listen for ${state.pet.name}'s giggles!`);
  updateHUD();
}

function winHideAndSeek(clientX, clientY) {
  const spotName = hideGame?.spot?.label || "a hiding spot";
  hideGame = null;
  petRig?.setHidingVisual(false);
  petHappyTimer = 2.5;
  state.pet.needs.fun = clamp(state.pet.needs.fun + 26, 0, 100);
  state.pet.needs.affection = clamp(state.pet.needs.affection + 15, 0, 100);
  state.pet.traits.playful += 1.5;
  state.pet.stats.hidesWon += 1;
  boostNearestZone(state, petPos.x, petPos.z, 4, "hide-and-seek");
  addJournal(state, "🎉", `You found ${state.pet.name} hiding at ${spotName}!`);
  audio.playHatchFanfare();
  spawnPopEmoji("🎉", clientX, clientY);
  if (navigator.vibrate) { try { navigator.vibrate([30, 30, 60]); } catch {} }
  showToast(`🎉 Found ${state.pet.name} at ${spotName}!`);
  diorama.sync(state);
  saveState(state);
  updateHUD();
}

// Raycast Tap on Pet or Floor
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

function handleTap(clientX, clientY) {
  audio.init();
  ndc.x = (clientX / window.innerWidth) * 2 - 1;
  ndc.y = -(clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(ndc, camera);

  const hitObj = state.pet.hatched ? petRig?.hit : eggRig?.hit;
  if (hitObj) {
    const hits = raycaster.intersectObject(hitObj, false);
    if (hits.length > 0) {
      petCompanion(clientX, clientY);
      return;
    }
  }

  // Otherwise raycast against detected surfaces (nearest first) or calibrated floor
  if (state.pet.hatched && !hideGame) {
    if (appMode === "xr") {
      const hit = spatial.raycastWorld(raycaster.ray, homeRoot);
      if (pendingLabel && hit) { applyPendingLabelAt(hit.localPoint); return; }
      if (hit) {
        const lx = clamp(hit.localPoint.x, -2.6, 2.6);
        const lz = clamp(hit.localPoint.z, -2.6, 2.6);
        if (hit.type !== "floor") {
          targetSurface = SpatialWorld.findRaisedSurfaceAt(state, lx, lz, hit.height) || null;
          petTarget.set(lx, targetSurface ? targetSurface.height : hit.height, lz);
          showToast("🐾 Heading up to " + hit.label + "!");
        } else {
          targetSurface = null;
          petTarget.set(lx, 0, lz);
        }
        recordExplorationStep(state, lx, lz);
        spawnPopEmoji("🐾", clientX, clientY);
      }
      return;
    }
    floorPlane.constant = -homeRoot.position.y;
    const hitPt = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(floorPlane, hitPt)) {
      if (pendingCamPortalMove && appMode === "camera") {
        pendingCamPortalMove = false;
        homeRoot.position.set(clamp(hitPt.x, -1.2, 1.2), homeRoot.position.y, clamp(hitPt.z, -1.4, 0.8));
        bannerEl.classList.add("hidden");
        showToast("📍 Portal moved!");
        return;
      }
      const localPt = homeRoot.worldToLocal(hitPt.clone());
      if (pendingLabel) { applyPendingLabelAt(localPt); return; }
      localPt.x = clamp(localPt.x, -2.2, 2.2);
      localPt.z = clamp(localPt.z, -2.2, 2.2);
      targetSurface = null;
      petTarget.set(localPt.x, 0, localPt.z);
      recordExplorationStep(state, localPt.x, localPt.z);
      diorama.sync(state);
      spawnPopEmoji("🐾", clientX, clientY);
    }
  }
}

// Orbit & Tap Pointer Listeners
let swipeStart = null;
canvas.addEventListener("pointerdown", (e) => {
  dragging = true; dragMoved = false; lastPx = e.clientX; lastPy = e.clientY;
  swipeStart = { x: e.clientX, y: e.clientY, t: performance.now() };
});
canvas.addEventListener("pointermove", (e) => {
  if (!dragging || appMode === "xr") return;
  if (fetchMode && swipeStart && (swipeStart.y - e.clientY) > 24 && Math.abs(e.clientX - swipeStart.x) < (swipeStart.y - e.clientY) * 1.2) { dragMoved = true; return; }
  const dx = e.clientX - lastPx, dy = e.clientY - lastPy;
  if (Math.hypot(dx, dy) > 6) dragMoved = true;
  orbitYaw -= dx * 0.008;
  orbitPitch = clamp(orbitPitch + dy * 0.006, 0.14, 1.18);
  lastPx = e.clientX; lastPy = e.clientY;
});
canvas.addEventListener("pointerup", (e) => {
  let thrown = false;
  if (dragging && fetchMode && swipeStart) {
    const dx = e.clientX - swipeStart.x, dy = e.clientY - swipeStart.y;
    if (-dy > 45 && Math.abs(dx) < -dy * 1.3) {
      throwBall({ dx, dy, dtMs: performance.now() - swipeStart.t });
      thrown = true;
    }
  }
  if (!thrown && dragging && !dragMoved) handleTap(e.clientX, e.clientY);
  dragging = false;
  swipeStart = null;
});
canvas.addEventListener("pointercancel", () => { dragging = false; swipeStart = null; });
canvas.addEventListener("wheel", (e) => {
  if (appMode === "xr") return;
  orbitDist = clamp(orbitDist + e.deltaY * 0.0012, 0.75, 3.2);
}, { passive: true });

// Sheets: Tag Spot, Profile, Journal, Settings/Backup
function openTagSheet() { $("tag-sheet").classList.remove("hidden"); }
function closeTagSheet() { $("tag-sheet").classList.add("hidden"); }

function saveTaggedSpot(name, kind) {
  const pos = walkMode === "follow" && appMode === "xr" ? getCameraLocalPos() : petPos;
  const surf = petSurface || SpatialWorld.findRaisedSurfaceAt(state, pos.x, pos.z);
  const z = tagHouseZone(state, name, pos.x, pos.z, kind, surf ? surf.height : 0, surf ? surf.id : null);
  if (z) {
    diorama.sync(state);
    saveState(state);
    updateHUD();
    showToast(kind === "hiding" ? `🙈 Saved hiding spot "${z.name}"!` : `📍 Saved room "${z.name}"!`);
    closeTagSheet();
  }
}

function openProfileSheet() {
  const st = getLifeStage(state.pet);
  const h = getHouseStats(state);
  $("prof-title").textContent = `✨ ${state.pet.name}'s Profile`;
  $("prof-stage").textContent = st.label;
  $("prof-next").textContent = st.nextIn;
  $("prof-size").textContent = st.cm + " cm";
  $("prof-area").textContent = h.sqM + " m²";
  $("prof-traits").textContent = getTopTraits(state.pet).join(" · ");
  $("prof-fav").textContent = h.favName;
  $("prof-hides").textContent = String(state.pet.stats.hidesWon);
  const pf = state.pet.stats.fetches || 0;
  if ($("prof-fetches")) $("prof-fetches").textContent = String(pf);
  if ($("prof-fetch-skill")) $("prof-fetch-skill").textContent = pf >= 20 ? "Pro ⭐" : pf >= 10 ? "Skilled" : pf >= 3 ? "Learning" : "Rookie";
  $("prof-dna").textContent = `DNA Seed #${state.pet.dna.seed} · ${state.pet.dna.paletteName} coat · ${state.pet.dna.earStyle} ears · ${state.pet.dna.tailStyle} tail`;
  $("rename-input").value = state.pet.name;
  $("profile-sheet").classList.remove("hidden");
}

function openJournalSheet() {
  const list = $("journal-list");
  list.innerHTML = state.journal.map((j) => {
    const dt = new Date(j.ts).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    return `<div class="j-row"><span class="j-ico">${j.icon}</span><div>${j.text}<span class="j-time">${dt}</span></div></div>`;
  }).join("");
  $("journal-sheet").classList.remove("hidden");
}

// Wire Buttons
$("mode-home").addEventListener("click", enterPhoneHome);
$("mode-xr").addEventListener("click", () => enterHouseXR());
$("btn-enter-ar")?.addEventListener("click", () => { closeFabMenus(); enterHouseXR(); });
$("mode-camera")?.addEventListener("click", enterCameraAR);
$("mode-preview").addEventListener("click", enterRoomPreview);


$("btn-fetch")?.addEventListener("click", () => setFetchMode(!fetchMode));
$("btn-come")?.addEventListener("click", startCome);

// Optional voice commands via the Web Speech API ("fetch", "come here"/"come", "sit")
let voiceRec = null;
let voiceOn = false;
const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition || null;
function handleVoicePhrase(text) {
  const s = String(text || "").toLowerCase();
  flog("voice:" + s);
  if (/\bcome\b/.test(s)) { startCome(); return "come"; }
  if (/\bfetch\b/.test(s)) { setFetchMode(true); return "fetch"; }
  if (/\bsit\b/.test(s)) { startSit(); return "sit"; }
  return null;
}
function toggleVoice() {
  if (!SpeechRec) { showToast("🎙️ Voice commands aren't supported in this browser — use the 🎾 Fetch and 🐾 Come buttons"); return false; }
  if (voiceOn) {
    voiceOn = false;
    try { voiceRec?.stop(); } catch {}
    $("btn-voice")?.classList.remove("listening");
    showToast("🎙️ Voice commands off");
    return false;
  }
  try {
    voiceRec = new SpeechRec();
    voiceRec.lang = "en-US";
    voiceRec.continuous = true;
    voiceRec.interimResults = false;
    voiceRec.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) handleVoicePhrase(e.results[i][0].transcript);
      }
    };
    voiceRec.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        voiceOn = false;
        $("btn-voice")?.classList.remove("listening");
        showToast("🎙️ Microphone permission denied — buttons still work");
      }
    };
    voiceRec.onend = () => { if (voiceOn) { try { voiceRec.start(); } catch {} } };
    voiceRec.start();
    voiceOn = true;
    $("btn-voice")?.classList.add("listening");
    showToast("🎙️ Listening: say \"fetch\", \"come here\" or \"sit\"");
    return true;
  } catch {
    showToast("🎙️ Voice commands couldn't start — use the buttons");
    return false;
  }
}
$("btn-voice")?.addEventListener("click", toggleVoice);
if (!SpeechRec) $("btn-voice")?.classList.add("unsupported");

$("btn-feed").addEventListener("click", () => tossTreat());
$("btn-pet").addEventListener("click", () => petCompanion());
$("btn-walk").addEventListener("click", () => {
  walkMode = walkMode === "follow" ? "explore" : "follow";
  showToast(walkMode === "follow" ? "🚶 Follow Mode: walk around & Lumi will follow!" : "🐾 Explore Mode: Lumi roams freely!");
  updateHUD();
});
$("btn-hide").addEventListener("click", startHideAndSeek);
$("btn-tag").addEventListener("click", openTagSheet);
$("minimap-wrap").addEventListener("click", openTagSheet);

$("btn-tag-close").addEventListener("click", closeTagSheet);
document.querySelectorAll("#label-cats .tag-chip").forEach((btn) => {
  btn.addEventListener("click", () => {
    const cat = btn.dataset.cat;
    const label = btn.dataset.label;
    closeTagSheet();
    if (cat === "doorway") {
      pendingLabel = { cat: "doorway", label: "Doorway", step: 1, firstPt: null };
      bannerEl.textContent = "🚪 Tap the LEFT side of the doorway";
      bannerEl.classList.remove("hidden");
      showToast("Tap left side of doorway, then right side");
    } else {
      pendingLabel = { cat, label, step: 0, firstPt: null };
      bannerEl.textContent = "🏷️ Tap anywhere to place " + label;
      bannerEl.classList.remove("hidden");
      showToast("Point & tap to label " + label);
    }
  });
});
document.querySelectorAll("#quick-rooms .tag-chip").forEach((btn) => {
  btn.addEventListener("click", () => {
    const pos = walkMode === "follow" && appMode === "xr" ? getCameraLocalPos() : petPos;
    if (btn.dataset.kind === "area") {
      const rm = SpatialWorld.assignRoom(state, btn.dataset.name, pos.x, pos.z);
      if (rm) {
        if (appMode !== "xr") diorama.sync(state);
        saveState(state);
        updateHUD();
        showToast("🏠 Assigned area: " + rm.name);
        closeTagSheet();
      }
    } else {
      saveTaggedSpot(btn.dataset.name, btn.dataset.kind);
    }
  });
});
$("btn-edit-label-close")?.addEventListener("click", () => $("edit-label-sheet").classList.add("hidden"));
$("btn-edit-label-save")?.addEventListener("click", () => {
  const obj = (state.house.objects || []).find((o) => o.id === editingObjId);
  if (obj) {
    const nv = $("edit-label-input").value.trim().slice(0, 24);
    if (nv) obj.label = nv;
    obj.source = "manual";
    obj.manualName = true;
    obj.confidence = 1.0;
    if (appMode !== "xr") diorama.sync(state);
    saveState(state);
    showToast("✓ Confirmed " + obj.label);
  }
  $("edit-label-sheet").classList.add("hidden");
});
$("btn-edit-label-hop")?.addEventListener("click", () => hopToObject(editingObjId));
$("btn-show-me-label")?.addEventListener("click", () => { if (editingObjId) { $("edit-label-sheet").classList.add("hidden"); startGuideTo(editingObjId); } });
$("btn-my-home")?.addEventListener("click", () => openHomeInventory());
$("btn-my-home-ar")?.addEventListener("click", () => openHomeInventory());
$("btn-inv-close")?.addEventListener("click", () => $("home-inventory-sheet").classList.add("hidden"));
$("inv-search")?.addEventListener("input", (e) => openHomeInventory(e.target.value));
$("btn-guide-stop")?.addEventListener("click", stopGuide);
$("btn-scan-room")?.addEventListener("click", () => scanRoomActive ? stopScanRoom() : startScanRoom());
$("btn-scan-done")?.addEventListener("click", stopScanRoom);
$("btn-move-portal")?.addEventListener("click", () => $("move-portal-sheet").classList.remove("hidden"));
$("btn-move-close")?.addEventListener("click", () => $("move-portal-sheet").classList.add("hidden"));
$("btn-move-keep")?.addEventListener("click", () => movePortal(false));
$("btn-move-fresh")?.addEventListener("click", () => movePortal(true));
$("btn-rescan-room")?.addEventListener("click", () => $("rescan-sheet").classList.remove("hidden"));
$("btn-rescan-close")?.addEventListener("click", () => $("rescan-sheet").classList.add("hidden"));
$("btn-rescan-confirm")?.addEventListener("click", () => rescanRoom(!!$("toggle-rescan-keep-manual")?.checked));
$("btn-reset-map")?.addEventListener("click", () => $("reset-map-sheet").classList.remove("hidden"));
$("btn-reset-close")?.addEventListener("click", () => $("reset-map-sheet").classList.add("hidden"));
$("btn-reset-confirm")?.addEventListener("click", () => resetHouseMap(false));
$("btn-edit-label-delete")?.addEventListener("click", () => {
  if (Array.isArray(state.house.objects)) {
    state.house.objects = state.house.objects.filter((o) => o.id !== editingObjId);
    if (appMode !== "xr") diorama.sync(state);
    saveState(state);
    showToast("🗑️ Deleted label");
  }
  $("edit-label-sheet").classList.add("hidden");
});
$("btn-save-room").addEventListener("click", () => saveTaggedSpot($("custom-spot-name").value, "room"));
$("btn-save-hide").addEventListener("click", () => saveTaggedSpot($("custom-spot-name").value, "hiding"));

$("btn-profile").addEventListener("click", openProfileSheet);
$("btn-prof-close").addEventListener("click", () => $("profile-sheet").classList.add("hidden"));
$("btn-rename-save").addEventListener("click", () => {
  const n = $("rename-input").value.trim().slice(0, 18);
  if (n) {
    state.pet.name = n;
    saveState(state);
    updateHUD();
    openProfileSheet();
    showToast("Renamed to " + n + "!");
  }
});

$("btn-journal").addEventListener("click", openJournalSheet);
$("btn-journal-close").addEventListener("click", () => $("journal-sheet").classList.add("hidden"));

$("btn-audio").addEventListener("click", () => {
  const muted = audio.toggleMute();
  $("btn-audio").textContent = muted ? "🔇" : "🔊";
});

$("btn-settings").addEventListener("click", () => $("settings-sheet").classList.remove("hidden"));
$("btn-settings-close").addEventListener("click", () => $("settings-sheet").classList.add("hidden"));

$("btn-export").addEventListener("click", () => {
  saveState(state);
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `lumihome-${state.pet.name.toLowerCase()}-backup.json`;
  a.click();
  showToast("Backup exported!");
});
$("btn-import").addEventListener("click", () => $("import-file").click());
$("import-file").addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    if (!parsed?.pet || !parsed?.house) throw new Error("Invalid");
    state = parsed;
    petPos.set(state.house.petPos.x || 0, 0, state.house.petPos.z || 0);
    petTarget.copy(petPos);
    rebuildPetOrEgg();
    diorama.sync(state);
    saveState(state);
    updateHUD();
    showToast("Backup restored! Welcome back, " + state.pet.name);
    $("settings-sheet").classList.add("hidden");
  } catch {
    showToast("Invalid backup file");
  }
});

$("btn-grow-day").addEventListener("click", () => {
  if (!state.pet.hatched) { showToast("Hatch your Star-Egg first!"); return; }
  const prev = getLifeStage(state.pet).label;
  state.pet.bonusDays = (state.pet.bonusDays || 0) + 3;
  const next = getLifeStage(state.pet).label;
  if (next !== prev) {
    addJournal(state, "🌟", `${state.pet.name} grew into a ${next}!`);
    rebuildPetOrEgg();
    audio.playHatchFanfare();
    showToast(`🌟 ${state.pet.name} grew into a ${next}!`);
  } else {
    showToast(`${state.pet.name} is now ${Math.round(getLifeStage(state.pet).days || 0)} days old!`);
  }
  saveState(state);
  updateHUD();
});

$("btn-realign-info").addEventListener("click", () => {
  $("settings-sheet").classList.add("hidden");
  if (appMode === "xr") {
    xrBasePlaced = false;
    homeRoot.visible = false;
    updateHUD();
  } else {
    enterHouseXR();
  }
});

// Helper: camera position in Home-Base-local floor coordinates
const _camWorld = new THREE.Vector3();
const _camLocal = new THREE.Vector3();
const _camFwd = new THREE.Vector3();
const _camUp = new THREE.Vector3();
const _petWorld = new THREE.Vector3();

function getCameraLocalPos() {
  camera.getWorldPosition(_camWorld);
  _camLocal.copy(_camWorld);
  homeRoot.worldToLocal(_camLocal);
  return _camLocal;
}

// Resize handler
window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight, false);
});

// Startup (restore Room preview directly; auto-offer Resume AR pill if last mode was House AR)
if (lastSavedMode === "preview") {
  enterRoomPreview();
} else {
  enterPhoneHome({ silent: true });
}
if (loaded.away) {
  showToast(loaded.away.summary);
}

// Main 60 FPS Animation Loop
let lastNow = performance.now();
let wanderTimer = 2.5;
let saveTimer = 0;
let minimapTimer = 0;

renderer.setAnimationLoop((now, frame) => {
  try {
  tickFrame(now, frame);
  } catch (e) {
    onFrameError(e, !!frame);
  }
});

function onFrameError(e, inXR) {
  const msg = errText(e);
  if (msg !== onFrameError.last || performance.now() - (onFrameError.at || 0) > 2000) {
    dbg("frame error" + (inXR ? " (AR)" : "") + ": " + msg + (e && e.stack ? " @ " + String(e.stack).split("\n")[1] : ""), true);
    onFrameError.last = msg; onFrameError.at = performance.now();
  }
  if (inXR) { xrFrameErrors++; xrLastErr = msg.slice(0, 48); }
  try { renderer.render(scene, camera); } catch {}
}

function tickFrame(now, frame) {
  if (frame && appMode === "xr") {
    const pnow = performance.now();
    xrFrames++; xrLastFrameAt = pnow; xrFpsFrames++;
    if (pnow - xrFpsAt >= 500) {
      xrFps = Math.round((xrFpsFrames * 1000) / (pnow - xrFpsAt));
      xrFpsFrames = 0; xrFpsAt = pnow;
    }
    if (xrFrameErrors > 0 && xrFrames % 30 === 0) xrFrameErrors--;
  }
  const dt = Math.min(0.05, (now - lastNow) * 0.001);
  lastNow = now;
  const t = now * 0.001;

  // 1. WebXR Spatial Recognition: Plane Detection, Continuous Hit-Test & Floor Calibration
  if (appMode === "xr" && frame) {
    lastXRFrame = frame;
    const refSpace = renderer.xr.getReferenceSpace();
    const pnow2 = performance.now();
    camera.getWorldPosition(_camWorld);

    // 1a. Plane detection (~4x/sec)
    if (refSpace && pnow2 - xrPlaneAt >= 250) {
      xrPlaneAt = pnow2;
      const pr = spatial.updateFromPlanes(frame, refSpace);
      if (pr.recalibrated && xrBasePlaced) recalibrateFloor(pr.floorY, "plane");
      if (xrBasePlaced && pnow2 - xrSurfSyncAt >= 1500) {
        xrSurfSyncAt = pnow2;
        spatial.syncToHouseMemory(state, homeRoot);
      }
    }

    // 1b. Multi-ray Hit-Test Surface Mapping (works even when WebXR plane-detection is unsupported!)
    const hitInterval = scanRoomActive ? 140 : 220;
    if (xrGridHitSources.length > 0 && refSpace && (!xrBasePlaced || pnow2 - xrBgHitAt >= hitInterval)) {
      if (xrBasePlaced) xrBgHitAt = pnow2;
      let totalHits = 0;
      let centerHitPose = null;
      let centerHr = null;
      let newlyDiscovered = null;

      for (let i = 0; i < xrGridHitSources.length; i++) {
        const src = xrGridHitSources[i];
        let hits = [];
        try { hits = frame.getHitTestResults(src); } catch { continue; }
        totalHits += hits.length;
        if (hits.length > 0) {
          const pose = hits[0].getPose(refSpace);
          if (!pose) continue;
          const hr = spatial.addHitPoint(pose.transform.matrix, _camWorld.y);
          if (hr.recalibrated && xrBasePlaced) recalibrateFloor(hr.floorY, "hit");
          if (hr.discovered) newlyDiscovered = hr.discovered;
          if (i === 0) { lastHitResult = hits[0]; centerHitPose = pose; centerHr = hr; }
        }
      }
      xrLastHitCount = totalHits;

      if (newlyDiscovered) {
        if (xrBasePlaced) {
          spatial.syncToHouseMemory(state, homeRoot);
          rebuildARSurfaceOutlines();
          saveState(state);
        }
        showToast(iconForType(newlyDiscovered.type) + " Found a " + newlyDiscovered.label + " (" + newlyDiscovered.height.toFixed(2) + " m)!");
      }

      if (!xrBasePlaced) {
        if (centerHitPose && centerHr) {
          reticle.visible = true;
          reticle.matrix.fromArray(centerHitPose.transform.matrix);
          const pulse = 0.92 + Math.sin(t * 5) * 0.08;
          retRing.scale.set(pulse, pulse, pulse);
          updateSurfacePill(centerHr.hitType, centerHr.hitLabel);
        } else {
          reticle.visible = false;
        }
      }
    }

    if (xrBasePlaced && pnow2 - xrSurfSyncAt >= 1200) {
      xrSurfSyncAt = pnow2;
      spatial.syncToHouseMemory(state, homeRoot);
      rebuildARSurfaceOutlines();
    }

    // Hide surface pill once Home Base is placed so nothing clutters the camera view
    if (xrBasePlaced) $("surface-pill")?.classList.add("hidden");
    // Auto-retry plain viewer hit-test once after 3s if ARCore returned 0 hits
    if (!xrHitRetryDone && xrLastHitCount === 0 && pnow2 - xrStartedAt > 3000 && xrSession) {
      xrHitRetryDone = true;
      xrSession.requestReferenceSpace("viewer").then((vs) => xrSession && xrSession.requestHitTestSource({ space: vs }))
        .then((hs) => { if (hs) { xrHitTestSource = hs; xrGridHitSources = [hs]; dbg("hit-test auto-retried"); } })
        .catch(() => {});
    }

    if (xrAnchor && refSpace) {
      const ap = frame.getPose(xrAnchor.anchorSpace, refSpace);
      if (ap) {
        const ax = ap.transform.position.x, az = ap.transform.position.z;
        homeRoot.position.set(ax, spatial.floorConfirmed ? spatial.floorY : ap.transform.position.y, az);
      }
    }

    // 1d. Floor-scan coaching progress & extended diagnostics (~4x/sec)
    if (pnow2 - xrDiagAt >= 250) {
      xrDiagAt = pnow2;
      const coach = $("floor-coach");
      if (coach) {
        if (spatial.floorConfirmed || xrBasePlaced) {
          coach.classList.add("hidden");
        } else {
          coach.classList.remove("hidden");
          const pct = Math.min(92, Math.round(Math.max(spatial.scanProgress, Math.min(0.75, xrFrames / 240)) * 100));
          const cb = $("floor-coach-bar"); if (cb) cb.style.width = pct + "%";
        }
      }
      const diagEl = $("xr-diag");
      if (diagEl) {
        const sc = spatial.getSurfaceCounts();
        if (scanRoomActive) {
          const elapsed = (pnow2 - scanRoomStartedAt) * 0.001;
          const pct = Math.min(100, Math.round((elapsed / 20) * 100));
          const sb = $("scan-bar"); if (sb) sb.style.width = pct + "%";
          const st = $("scan-step-txt");
          if (st) {
            st.textContent = elapsed < 5 ? "🧭 1/4 · Sweep slowly over the FLOOR…"
              : elapsed < 10 ? "🧭 2/4 · Point at the COUCH seat & sweep across…"
              : elapsed < 15 ? "🧭 3/4 · Point at a TABLE top or desk…"
              : "🧭 4/4 · Point at a CHAIR or doorway…";
          }
          const objCount = (state.house.objects || []).length;
          const roomCount = (state.house.rooms || []).length;
          const cnt = $("scan-counts");
          if (cnt) cnt.textContent = objCount + " objects · " + roomCount + " rooms" + (detector.status === "ready" ? " · " + detector.modelName + "/" + detector.ep : " · loading AI…");
          const tipEl = $("scan-tip");
          if (tipEl) tipEl.textContent = appMode === "camera"
            ? "Cam AR mode: placement is approximate · People are never saved"
            : "Pan slowly across furniture, walls & doorways · People are never saved";
          if (elapsed >= 20) {
            stopScanRoom();
            showToast("✨ Room scan done! Found " + sc.total + " surface(s).");
          }
        }
        const flStr = (spatial.floorConfirmed || spatial.hasLocalFloor) ? spatial.floorY.toFixed(2) + "m" : "?";
        const retStr = reticle.visible ? "ON(" + reticleSurfaceLabel + ")" : "OFF";
        const planeStr = spatial.planesSupported === false ? "unsupported" : String(spatial.planes.length + spatial.walls.length);
        const surfStr = sc.floor + "F/" + sc.couch + "C/" + sc.table + "T/" + sc.chair + "Ch";
        diagEl.textContent = "v" + APP_VERSION + " · " + xrFps + "fps · f:" + xrFrames + " · hits:" + xrLastHitCount + " · hitpts:" + spatial.hitPointCount + " · surf:" + surfStr + " · ret:" + retStr + " · base:" + (xrBasePlaced ? "YES" : "NO") + " · floor:" + flStr + " · planes:" + planeStr + " · src:" + spatial.floorSource + " · model:" + detector.modelName + "/" + detector.ep + " · inf:" + detector.infMs + "ms · objs:" + (state.house.objects || []).length + " · rooms:" + (state.house.rooms || []).length + " · cam:" + detector.camSource + " · err:" + (xrLastErr || "none");
      }
    }
  } else {
    // Smooth Orbit Camera for Phone Home & Room AR Preview
    const focusX = homeRoot.position.x + (state.pet.hatched ? petPos.x * 0.65 : 0);
    const focusZ = homeRoot.position.z + (state.pet.hatched ? petPos.z * 0.65 : 0);
    camera.position.set(
      focusX + Math.sin(orbitYaw) * Math.cos(orbitPitch) * orbitDist,
      homeRoot.position.y + 0.14 + Math.sin(orbitPitch) * orbitDist,
      focusZ + Math.cos(orbitYaw) * Math.cos(orbitPitch) * orbitDist
    );
    camera.lookAt(focusX, homeRoot.position.y + 0.12, focusZ);
  }

  if (appMode === "xr" && frame && xrLightProbe && !xrSafeSession && xrFrames % 15 === 0) {
    try {
      const est = frame.getLightEstimate(xrLightProbe);
      const li = est && est.primaryLightIntensity;
      const ld = est && est.primaryLightDirection;
      if (li) {
        const maxC = Math.max(li.x, li.y, li.z, 0.001);
        const lum = clamp((li.x + li.y + li.z) / 3, 0.45, 2.2);
        dirLight.intensity += (lum - dirLight.intensity) * 0.28;
        dirLight.color.lerp(new THREE.Color(li.x / maxC, li.y / maxC, li.z / maxC), 0.25);
      }
      if (ld) {
        dirLight.position.set(ld.x * 3, Math.max(1.2, ld.y * 3), ld.z * 3);
      }
    } catch { xrLightProbe = null; }
  }
  // Auto-degrade fur shells if AR FPS dips below 26 fps to hold 30+ fps on S24 Ultra
  if (appMode === "xr" && xrFps > 0 && petRig && typeof petRig.setFurQuality === "function") {
    petRig.setFurQuality(xrFps < 20 ? 0 : xrFps < 26 ? 2 : 4);
  }

  // Run on-device YOLOv8n-OIV7 Web Worker detector (~3 Hz, keeps AR >= 30 fps)
  if ((appMode === "xr" && xrBasePlaced) || appMode === "camera") {
    detector.maybeDetect({
      now: performance.now(),
      fps: appMode === "xr" ? xrFps : 30,
      frame: appMode === "xr" ? frame : null,
      refSpace: appMode === "xr" ? renderer.xr.getReferenceSpace() : null,
      gl: appMode === "xr" ? renderer.getContext() : null,
      videoEl: appMode === "camera" ? $("camera-video") : null,
      onDetections: (_raw, confirmed, srcCanvas) => {
        if (confirmed && confirmed.length) liftDetectionsTo3D(confirmed, srcCanvas);
      },
    });
  }
  // Draw live 2D bounding boxes when Scan Home is active
  const boxCanvas = $("scan-boxes-canvas");
  if (boxCanvas) {
    if (boxCanvas.width !== window.innerWidth || boxCanvas.height !== window.innerHeight) {
      boxCanvas.width = window.innerWidth; boxCanvas.height = window.innerHeight;
    }
    detector.drawBoxesOverlay(boxCanvas, scanRoomActive && (appMode === "xr" || appMode === "camera"));
  }
  if (guideTargetObjId) updateGuideArrow();

  // Project floating glass AR labels (~10 Hz)
  if (performance.now() - arLabelsAt >= 100) {
    arLabelsAt = performance.now();
    updateFloatingLabels();
  }

  // Update spatial audio listener
  camera.getWorldPosition(_camWorld);
  camera.getWorldDirection(_camFwd);
  _camUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
  audio.updateListener(_camWorld, _camFwd, _camUp);

  portalBed.userData.update(t);
  const camLocal = getCameraLocalPos();

  // 2. Egg or Pet Simulation
  if (!state.pet.hatched && eggRig) {
    eggWobbleBoost = Math.max(0, eggWobbleBoost - dt * 1.4);
    eggRig.update(t, eggWobbleBoost);
  } else if (state.pet.hatched && petRig) {
    decayNeeds(state.pet, dt);
    if (petHappyTimer > 0) petHappyTimer = Math.max(0, petHappyTimer - dt);

    // Check stage growth dynamically
    const stage = getLifeStage(state.pet);
    if (stage.id !== currentBuiltStage) rebuildPetOrEgg();

    // Hide-and-Seek hot/cold spatial audio & haptic cues
    if (hideGame) {
      const dToUser = Math.hypot(camLocal.x - petPos.x, camLocal.z - petPos.z);
      const cue = dToUser < 0.75 ? "🔥 BURNING HOT! Look right nearby & tap!"
        : dToUser < 1.35 ? "🟠 WARM! Getting closer…"
        : dToUser < 2.2 ? "🔵 COOL… keep searching!"
        : "❄️ COLD… wander further!";
      bannerEl.textContent = `🙈 Hide & Seek: ${cue}`;
      bannerEl.classList.toggle("hot", dToUser < 0.9);

      hideGame.giggleTimer -= dt;
      if (hideGame.giggleTimer <= 0) {
        hideGame.giggleTimer = clamp(dToUser * 1.1, 1.1, 3.2);
        _petWorld.copy(petPos);
        homeRoot.localToWorld(_petWorld);
        audio.playGiggleSpatial(_petWorld);
      }
      hideGame.hapticTimer -= dt;
      if (hideGame.hapticTimer <= 0 && dToUser < 1.5) {
        hideGame.hapticTimer = clamp(dToUser * 0.65, 0.35, 1.4);
        if (navigator.vibrate) { try { navigator.vibrate(dToUser < 0.8 ? 35 : 15); } catch {} }
      }
      petRig.animate(dt, t, { speed: 0, hiding: true, lookTargetLocal: null });
    } else {
      // Autonomous wandering, Follow-Me walking & Deliberate Surface Hopping
      const playCtl = updatePlayCommands(dt);
      let desiredSurf = targetSurface;
      if (treatActive) {
        desiredSurf = treatSurface;
        petTarget.set(treatGroup.position.x, treatSurface ? treatSurface.height : 0, treatGroup.position.z);
        treatCore.rotation.y = t * 3.5;
        const baseY = treatSurface ? treatSurface.height : 0;
        treatGroup.position.y = baseY + 0.032 + Math.abs(Math.sin(t * 5)) * 0.018;
      } else if (playCtl && playCtl.active) {
        desiredSurf = playCtl.desiredSurf;
        if (playCtl.hold) petTarget.set(petPos.x, petPos.y, petPos.z);
      } else if (walkMode === "follow" && appMode === "xr") {
        desiredSurf = null;
        targetSurface = null;
        const distU = Math.hypot(camLocal.x - petPos.x, camLocal.z - petPos.z);
        if (distU > 0.65) petTarget.set(camLocal.x, 0, camLocal.z);
      } else if (!petHop) {
        wanderTimer -= dt;
        if (wanderTimer <= 0) {
          wanderTimer = 3.8 + Math.random() * 4.5;
          const raised = (state.house.surfaces || []).filter((s) => s.type !== "floor" && (s.height || 0) >= 0.25);
          if (petSurface && Math.random() < 0.65) {
            // Hop back down to the floor after perching!
            targetSurface = null; desiredSurf = null;
            const a = Math.random() * Math.PI * 2;
            petTarget.set(Math.cos(a) * 0.6, 0, Math.sin(a) * 0.6);
          } else if (!petSurface && (state.house.objects || []).length > 0 && Math.random() < 0.42) {
            // Semantic room behaviors: nap on couch/bed, peek around doorway, or sit by TV!
            const objs = state.house.objects || [];
            const pick = objs[Math.floor(Math.random() * objs.length)];
            if (pick.type === "couch" || pick.type === "bed") {
              const s = SpatialWorld.findRaisedSurfaceAt(state, pick.x, pick.z) || { id: pick.id, type: pick.type, label: pick.label, height: pick.height || 0.45, cx: pick.x, cz: pick.z, polygon: [{ x: pick.x - 0.4, z: pick.z - 0.3 }, { x: pick.x + 0.4, z: pick.z - 0.3 }, { x: pick.x + 0.4, z: pick.z + 0.3 }, { x: pick.x - 0.4, z: pick.z + 0.3 }] };
              targetSurface = s; desiredSurf = s; petActivity = "napping";
              petTarget.set(pick.x, s.height, pick.z);
            } else if (pick.type === "doorway") {
              targetSurface = null; desiredSurf = null; petActivity = "peeking";
              petTarget.set(pick.x, 0, pick.z);
            } else if (pick.type === "tv") {
              targetSurface = null; desiredSurf = null; petActivity = "watching TV";
              petTarget.set(pick.x, 0, pick.z + 0.45);
            } else {
              targetSurface = null; desiredSurf = null; petActivity = "";
              petTarget.set(pick.x, 0, pick.z);
            }
          } else if (!petSurface && raised.length > 0 && Math.random() < 0.55) {
            // Personality "favorite perch": deliberately hop onto a learned couch/table!
            const s = raised[Math.floor(Math.random() * raised.length)];
            targetSurface = s; desiredSurf = s; petActivity = "perching";
            petTarget.set(s.cx, s.height, s.cz);
          } else if (state.house.zones.length > 1 && Math.random() < 0.62) {
            const zn = state.house.zones[Math.floor(Math.random() * state.house.zones.length)];
            const zs = zn.surfaceId ? (state.house.surfaces || []).find((s) => s.id === zn.surfaceId) : null;
            targetSurface = zs || null; desiredSurf = targetSurface;
            petTarget.set(zn.x + (Math.random() - 0.5) * 0.2, zs ? zs.height : 0, zn.z + (Math.random() - 0.5) * 0.2);
          } else {
            targetSurface = null; desiredSurf = null;
            const a = Math.random() * Math.PI * 2;
            const r = 0.22 + Math.random() * 0.72;
            petTarget.set(Math.cos(a) * r, 0, Math.sin(a) * r);
          }
        }
      }

      let speed = 0;
      if (petHop) {
        // Parabolic hop arc between floor and raised surface!
        petHop.t = Math.min(1, petHop.t + dt / petHop.duration);
        const u = petHop.t;
        const ease = u * u * (3 - 2 * u);
        petPos.x = petHop.start.x + (petHop.end.x - petHop.start.x) * ease;
        petPos.z = petHop.start.z + (petHop.end.z - petHop.start.z) * ease;
        const baseY = petHop.start.y + (petHop.end.y - petHop.start.y) * ease;
        const arc = 4 * u * (1 - u) * Math.max(0.24, petHop.peakY - Math.max(petHop.start.y, petHop.end.y));
        petPos.y = baseY + arc;
        speed = 0.45;
        if (petRig?.root) {
          const stretch = 1 + Math.sin(u * Math.PI) * 0.14;
          petRig.root.scale.set(1 / Math.sqrt(stretch), stretch, 1 / Math.sqrt(stretch));
        }
        if (u >= 1) {
          petPos.copy(petHop.end);
          petSurface = petHop.toSurface;
          if (petRig?.root) petRig.root.scale.set(1, 1, 1);
          petHop = null;
          audio.playChirp(null, 1.25);
        }
      } else {
        // Decide waypoint: if switching between floor & raised surface, walk to edge first then hop!
        let wpX = petTarget.x, wpZ = petTarget.z;
        let pendingHop = null;
        const curId = petSurface ? petSurface.id : null;
        const desId = desiredSurf ? desiredSurf.id : null;
        if (curId !== desId) {
          if (petSurface) {
            const ap = SpatialWorld.approachPointForSurface(petTarget.x, petTarget.z, petSurface, 0.24);
            wpX = ap.topEdge.x; wpZ = ap.topEdge.z;
            pendingHop = { toSurface: null, end: new THREE.Vector3(ap.floorEdge.x, 0, ap.floorEdge.z) };
          } else if (desiredSurf) {
            const ap = SpatialWorld.approachPointForSurface(petPos.x, petPos.z, desiredSurf, 0.22);
            wpX = ap.floorEdge.x; wpZ = ap.floorEdge.z;
            pendingHop = { toSurface: desiredSurf, end: new THREE.Vector3(ap.topEdge.x, desiredSurf.height, ap.topEdge.z) };
          }
        }

        const dx = wpX - petPos.x;
        const dz = wpZ - petPos.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.05) {
          const playing = (playCtl && playCtl.active) ? fetchSpeedBoost : 1;
          const maxSpd = (treatActive ? 0.52 : stage.id === "baby" ? 0.28 : 0.38) * playing;
          speed = Math.min(maxSpd, dist * 1.8);
          let nx = petPos.x + (dx / dist) * speed * dt;
          let nz = petPos.z + (dz / dist) * speed * dt;
          if (petSurface) {
            // Stay safely inside current raised surface — never walk off edges!
            const clamped = clampInsidePolygon(nx, nz, petSurface.polygon, 0.07);
            nx = clamped.x; nz = clamped.z;
            petPos.y = petSurface.height;
          } else {
            // Floor walking: stay at y=0 and avoid cutting through known furniture footprints
            petPos.y = 0;
            const blockers = (state.house.surfaces || []).filter((s) => s.type !== "floor" && s.id !== desId && (s.height || 0) >= 0.25);
            for (const b of blockers) {
              if (pointInPolygon(nx, nz, b.polygon, 0.05)) {
                const push = SpatialWorld.approachPointForSurface(nx, nz, b, 0.1).floorEdge;
                nx = push.x; nz = push.z;
              }
            }
            const wc = SpatialWorld.resolveWallCollision(state, petPos.x, petPos.z, nx, nz);
            nx = wc.x; nz = wc.z;
          }
          petPos.x = nx; petPos.z = nz;
          const desiredYaw = Math.atan2(dx, dz);
          let diff = desiredYaw - petFacing;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          petFacing += diff * Math.min(1, dt * 8);
        } else if (pendingHop) {
          // Trigger deliberate hop arc!
          const start = petPos.clone();
          const end = pendingHop.end;
          petFacing = Math.atan2(end.x - start.x, end.z - start.z);
          petHop = {
            start,
            end,
            t: 0,
            duration: 0.6,
            peakY: Math.max(start.y, end.y) + 0.28,
            toSurface: pendingHop.toSurface,
          };
          audio.playChirp(null, pendingHop.toSurface ? 1.35 : 0.95);
        } else if (treatActive && curId === desId) {
          // Ate the Star-Berry!
          treatActive = false;
          treatSurface = null;
          treatGroup.visible = false;
          petHappyTimer = 1.9;
          state.pet.needs.hunger = clamp(state.pet.needs.hunger + 22, 0, 100);
          state.pet.needs.energy = clamp(state.pet.needs.energy + 8, 0, 100);
          state.pet.traits.foodie += 0.9;
          state.pet.stats.feeds += 1;
          boostNearestZone(state, petPos.x, petPos.z, 3, "fed");
          audio.playChirp(null, 1.45);
          spawnPopEmoji("🍓");
          if (appMode !== "xr") diorama.sync(state);
          saveState(state);
          updateHUD();
        }
      }

      // Record floor exploration tile whenever pet or user moves >= 0.35m
      if (petPos.distanceTo(lastRecordPos) >= 0.35) {
        lastRecordPos.copy(petPos);
        recordExplorationStep(state, petPos.x, petPos.z);
        state.house.petPos = { x: Math.round(petPos.x * 100) / 100, z: Math.round(petPos.z * 100) / 100 };
        if (appMode !== "xr") diorama.sync(state);
      }

      petRig.root.position.copy(petPos);
      petRig.root.rotation.y = petFacing;

      // Compute camera direction relative to pet for adorable eye/head tracking
      let lookLocal = new THREE.Vector3(camLocal.x - petPos.x, camLocal.y - 0.14, camLocal.z - petPos.z);
      if (fetchBall.active && !fetchBall.held && (fetchPhase === "flying" || fetchPhase === "chase")) {
        lookLocal.set(fetchBall.pos.x - petPos.x, fetchBall.pos.y + 0.1, fetchBall.pos.z - petPos.z);
      }
      lookLocal.applyAxisAngle(new THREE.Vector3(0, 1, 0), -petFacing);
      const baseSurfY = petHop ? Math.min(petHop.start.y, petHop.end.y) : (petSurface ? petSurface.height : 0);
      petRig.animate(dt, t, {
        speed,
        happy: petHappyTimer,
        sleepy: state.pet.needs.energy < 24 || fetchPhase === "tired",
        sitting: fetchPhase === "sit",
        hiding: false,
        hopHeight: Math.max(0, petPos.y - baseSurfY),
        lookTargetLocal: lookLocal,
      });
    }
  }

  // Update minimap (~2/sec in XR to keep frames light, ~6/sec otherwise)
  minimapTimer += dt;
  if (minimapTimer > (appMode === "xr" ? 0.5 : 0.16)) {
    minimapTimer = 0;
    renderMinimap(minimapCanvas, state, appMode === "xr" ? camLocal : null, petPos, !!hideGame);
  }

  // Autosave every 15s
  saveTimer += dt;
  if (saveTimer > 15) {
    saveTimer = 0;
    saveState(state);
    updateHUD();
  }

  renderer.render(scene, camera);
}

// Register offline PWA Service Worker + reload prompt when a new build arrives
let swRefreshing = false;
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (swRefreshing) return;
    swRefreshing = true;
    if (appMode === "xr") { $("update-banner").classList.remove("hidden"); swRefreshing = false; return; }
    window.location.reload();
  });
  navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" }).then((reg) => {
    const check = () => reg.update().catch(() => {});
    check();
    document.addEventListener("visibilitychange", () => { if (!document.hidden) check(); });
    reg.addEventListener("updatefound", () => {
      const nw = reg.installing;
      nw && nw.addEventListener("statechange", () => {
        if (nw.state === "installed" && navigator.serviceWorker.controller) $("update-banner").classList.remove("hidden");
      });
    });
  }).catch(() => {});
}

// ---- v1.1.0 UI: version badge, Safe AR toggle, debug log, problem sheet, update banner
$("version-badge").textContent = "v" + APP_VERSION;
updateFetchCounter();
$("settings-version").textContent = "LumiHome v" + APP_VERSION;
$("toggle-ar-labels")?.addEventListener("change", (e) => {
  showARLabels = !!e.target.checked;
  updateFloatingLabels();
});
$("toggle-auto-det")?.addEventListener("change", (e) => {
  detector.enabled = !!e.target.checked;
  if (detector.enabled && detector.status === "off") detector.init().catch(() => {});
});
$("toggle-safe-ar").checked = safeAREnabled();
$("toggle-safe-ar").addEventListener("change", (e) => {
  try { localStorage.setItem(SAFE_AR_KEY, e.target.checked ? "1" : "0"); } catch {}
  showToast(e.target.checked ? "Safe AR on: minimal AR features" : "Safe AR off");
});
$("btn-problem-cam")?.addEventListener("click", () => { hideARProblem(); enterCameraAR(); });
$("btn-settings-cam")?.addEventListener("click", () => { $("settings-sheet").classList.add("hidden"); enterCameraAR(); });
$("btn-place-here")?.addEventListener("click", placeHomeBaseInFront);
$("btn-switch-cam")?.addEventListener("click", enterCameraAR);
$("btn-problem-safe").addEventListener("click", () => { hideARProblem(); enterHouseXR({ safe: true }); });

// Prevent DOM overlay HUD taps from firing WebXR 'select'
function closeFabMenus() {
  $("paw-menu")?.classList.add("hidden");
  $("more-menu")?.classList.add("hidden");
  $("btn-paw-fab")?.classList.remove("open");
  $("btn-paw-fab")?.setAttribute("aria-expanded", "false");
  $("btn-more-fab")?.setAttribute("aria-expanded", "false");
}
$("btn-paw-fab")?.addEventListener("click", (e) => {
  e.stopPropagation();
  const pm = $("paw-menu");
  const open = pm.classList.contains("hidden");
  closeFabMenus();
  if (open) { pm.classList.remove("hidden"); $("btn-paw-fab")?.classList.add("open"); $("btn-paw-fab")?.setAttribute("aria-expanded", "true"); }
});
$("btn-more-fab")?.addEventListener("click", (e) => {
  e.stopPropagation();
  const mm = $("more-menu");
  const open = mm.classList.contains("hidden");
  closeFabMenus();
  if (open) { mm.classList.remove("hidden"); $("btn-more-fab")?.setAttribute("aria-expanded", "true"); }
});
document.querySelectorAll("#paw-menu button, #more-menu button").forEach((b) => {
  b.addEventListener("click", () => closeFabMenus());
});
canvas.addEventListener("pointerdown", () => closeFabMenus());
$("toggle-dev-info")?.addEventListener("change", (e) => {
  showDevInfo = !!e.target.checked;
  $("xr-diag")?.classList.toggle("hidden", !(showDevInfo && appMode === "xr"));
});
$("btn-toggle-minimap")?.addEventListener("click", () => {
  showMinimapOverlay = !showMinimapOverlay;
  $("minimap-wrap")?.classList.toggle("hidden", !showMinimapOverlay);
});

for (const sel of [".hud-top-clean", ".top-banners", ".fab-dock", ".fab-menu", "#update-banner", ".sheet"]) {
  document.querySelectorAll(sel).forEach((el) => {
    el.addEventListener("beforexrselect", (e) => e.preventDefault());
  });
}
$("btn-problem-retry").addEventListener("click", () => { hideARProblem(); enterHouseXR(); });
$("btn-problem-close").addEventListener("click", hideARProblem);
$("btn-update-reload").addEventListener("click", () => window.location.reload());
$("btn-copy-log").addEventListener("click", async () => {
  const txt = "LumiHome v" + APP_VERSION + "\n" + navigator.userAgent + "\n" + debugLines.join("\n");
  try { await navigator.clipboard.writeText(txt); showToast("Debug log copied"); } catch { showToast("Copy failed"); }
});
try {
  const prev = JSON.parse(localStorage.getItem(DEBUG_KEY) || "[]");
  if (prev.length) debugLines.push(...prev.map((l) => "(prev) " + l).slice(-15));
} catch {}
dbg("LumiHome v" + APP_VERSION + " loaded");


// Clean demo/test hook for Playwright verification & media capture
window.__LUMI__ = {
  tapEgg: () => tapEgg(),
  petCompanion: () => petCompanion(),
  tossTreat: () => tossTreat(new THREE.Vector3(0.32, 0.03, 0.25)),
  enterPhoneHome,
  enterRoomPreview,
  startHideAndSeek,
  tagSpot: (name, kind) => saveTaggedSpot(name, kind),
  openProfile: openProfileSheet,
  closeProfile: () => $("profile-sheet").classList.add("hidden"),
  openJournal: openJournalSheet,
  closeJournal: () => $("journal-sheet").classList.add("hidden"),
  openTagSheet,
  closeTagSheet,
  growDays: (d = 3) => {
    state.pet.bonusDays = (state.pet.bonusDays || 0) + d;
    rebuildPetOrEgg();
    saveState(state);
    updateHUD();
  },
  version: APP_VERSION,
  openPawMenu: () => { closeFabMenus(); $("paw-menu")?.classList.remove("hidden"); $("btn-paw-fab")?.classList.add("open"); },
  openMoreMenu: () => { closeFabMenus(); $("more-menu")?.classList.remove("hidden"); },
  closeFabMenus,
  setDevInfo: (on) => { showDevInfo = !!on; $("xr-diag")?.classList.toggle("hidden", !(showDevInfo && appMode === "xr")); },
  setCameraOrbit: (yaw, pitch, dist) => { orbitYaw = yaw; orbitPitch = pitch; orbitDist = dist; },
  enterHouseXR,
  enterCameraAR,
  placeHomeBaseInFront,
  getXRDebug: () => ({
    frames: xrFrames, fps: xrFps, hits: xrLastHitCount, reticle: reticle.visible,
    reticleLabel: reticleSurfaceLabel, base: xrBasePlaced,
    floorY: spatial.floorY, floorConfirmed: spatial.floorConfirmed, floorSource: spatial.floorSource,
    planes: spatial.planes.length, homeY: homeRoot.position.y,
    petPos: { x: +petPos.x.toFixed(2), y: +petPos.y.toFixed(2), z: +petPos.z.toFixed(2) },
    petSurface: petSurface ? petSurface.label : "Floor",
    hopping: !!petHop,
    savedSurfaces: (state.house.surfaces || []).length,
    errors: xrFrameErrors, mode: appMode, safe: xrSafeSession,
  }),
  tossTreatOn: (x, z, surf) => tossTreat(new THREE.Vector3(x, 0, z), surf),
  getSurfaces: () => state.house.surfaces || [],
  getObjects: () => state.house.objects || [],
  getWalls: () => state.house.walls || [],
  getRooms: () => state.house.rooms || [],
  getDetectorStatus: () => ({ status: detector.status, model: detector.modelName, ep: detector.ep, classes: detector.classCount, infMs: detector.infMs, cam: detector.camSource, enabled: detector.enabled }),
  initDetector: () => detector.init(),
  detectCanvas: async (c, opts) => { const d = await detector.detectCanvas(c, opts); liftDetectionsTo3D(d, c); return { confirmed: d, raw: detector.lastDetections, infMs: detector.infMs, ep: detector.ep }; },
  liftDetections: (d, c) => liftDetectionsTo3D(d, c),
  openHomeInventory,
  closeHomeInventory: () => $("home-inventory-sheet")?.classList.add("hidden"),
  startGuideTo,
  stopGuide,
  getRoomGraph: () => state.house.roomGraph || [],
  getThumbs: () => getAllThumbs(),
  addManualObject: (type, label, x, y, z) => {
    const r = SpatialWorld.upsertObject(state, { type, label, source: "manual", confidence: 1.0, x, y, z });
    diorama.sync(state); saveState(state); updateFloatingLabels(); return r;
  },
  assignRoom: (name, x, z) => { const r = SpatialWorld.assignRoom(state, name, x, z); saveState(state); return r; },
  startScanRoom,
  stopScanRoom,
  movePortal,
  rescanRoom,
  resetHouseMap,
  hopToObject,
  triggerWanderNow: () => { wanderTimer = 0; },
  setFetchMode,
  throwBall,
  startCome,
  startSit,
  handleVoicePhrase,
  toggleVoice,
  voiceSupported: () => !!SpeechRec,
  getFetchState: () => ({
    mode: fetchMode, phase: fetchPhase, come: comeCmd ? comeCmd.phase : null,
    ball: { active: fetchBall.active, held: fetchBall.held, resting: fetchBall.resting, rolling: fetchBall.rolling,
      x: +fetchBall.pos.x.toFixed(3), y: +fetchBall.pos.y.toFixed(3), z: +fetchBall.pos.z.toFixed(3),
      bounces: fetchBall.bounces, wallBounces: fetchBall.wallBounces, supportY: fetchBall.supportY,
      parent: ballGroup.parent === homeRoot ? "home" : "mouth" },
    pet: { x: +petPos.x.toFixed(3), y: +petPos.y.toFixed(3), z: +petPos.z.toFixed(3), facing: +petFacing.toFixed(3), surface: petSurface ? petSurface.label : "Floor" },
    cam: (() => { const c = getCameraLocalPos(); return { x: +c.x.toFixed(3), z: +c.z.toFixed(3) }; })(),
    fetches: fetchCount(), energy: +state.pet.needs.energy.toFixed(1), fun: +state.pet.needs.fun.toFixed(1),
    caughtAir: fetchCaughtAir, log: fetchLog.slice(), bounds: houseBounds(state), goal: pointInFrontOfCamera(0.5), target: { x: +petTarget.x.toFixed(3), z: +petTarget.z.toFixed(3) },
  }),
  setEnergy: (v) => { state.pet.needs.energy = v; },
  setPetPos: (x, y, z, surf) => { petPos.set(x, y, z); petTarget.copy(petPos); petSurface = surf || null; targetSurface = surf || null; },
  addTestSurface: (s) => { state.house.surfaces = state.house.surfaces || []; state.house.surfaces.push(s); },
  addTestWall: (w) => { state.house.walls = state.house.walls || []; state.house.walls.push(w); },
  getSurfaceCounts: () => spatial.getSurfaceCounts(),
  getStats: () => ({
    name: state.pet.name,
    hatched: state.pet.hatched,
    stage: getLifeStage(state.pet).label,
    house: getHouseStats(state),
    mode: appMode,
    hiding: !!hideGame,
  }),
};
