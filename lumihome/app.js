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

const $ = (id) => document.getElementById(id);

// ---- LumiHome version & on-screen debug log (v1.1.0 AR freeze fix)
const APP_VERSION = "1.2.0";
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
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.xr.enabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;

const scene = new THREE.Scene();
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

// Active 3D Egg or Pet Rig
let eggRig = null;
let petRig = null;
let currentBuiltStage = null;
const petPos = new THREE.Vector3(state.house.petPos.x || 0, 0, state.house.petPos.z || 0);
const petTarget = new THREE.Vector3(petPos.x, 0, petPos.z);
let petFacing = 0;
let petHappyTimer = 0;
let eggWobbleBoost = 0;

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
function showToast(msg) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 3200);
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
  $("hud-mood").textContent = state.pet.hatched
    ? `${mood.emoji} ${mood.label} · ${getTopTraits(state.pet)[0]}`
    : `🥚 Tap Star-Egg (${state.pet.eggTaps}/3) to hatch`;

  for (const k of ["hunger", "energy", "fun", "affection"]) {
    const v = Math.round(state.pet.needs[k]);
    $("val-" + k).textContent = v + "%";
    $("bar-" + k).style.width = v + "%";
  }

  $("minimap-lbl").textContent = `House · ${hStats.sqM} m² (${hStats.rooms + hStats.hiding} spots)`;
  $("btn-walk").innerHTML = walkMode === "follow"
    ? '<span class="ico">🚶</span>Follow'
    : '<span class="ico">🐾</span>Explore';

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
    dbg("Camera AR started (no WebXR)");
    showToast("📷 Camera AR active — drag to adjust view");
  } catch (e) {
    dbg("Camera AR fallback: " + errText(e), true);
    stopCamera();
    showToast("Camera unavailable — opening Room AR Preview");
    return enterRoomPreview();
  }
  updateHUD();
}

// Mode Switching
function enterPhoneHome() {
  stopXR();
  stopCamera();
  appMode = "home";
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
    let ok = false;
    try { ok = await withTimeout(navigator.xr.isSessionSupported("immersive-ar"), 6000, "AR support check"); } catch (e) { dbg(errText(e), true); }
    if (!ok) {
      showToast("This browser doesn't support WebXR AR — opening Room AR Preview");
      return enterRoomPreview();
    }

    // Depth sensing is deliberately NOT requested (see note above).
    // Safe AR: only hit-test + DOM overlay.
    const attempts = safe
      ? [{ requiredFeatures: ["hit-test"], optionalFeatures: ["local-floor", "dom-overlay"], domOverlay: { root: overlayEl } },
         { requiredFeatures: ["hit-test"], optionalFeatures: ["dom-overlay"], domOverlay: { root: overlayEl } },
         { requiredFeatures: ["hit-test"] }]
      : [{ requiredFeatures: ["hit-test"], optionalFeatures: ["local-floor", "dom-overlay", "anchors", "light-estimation"], domOverlay: { root: overlayEl } },
         { requiredFeatures: ["hit-test"], optionalFeatures: ["local-floor", "dom-overlay"], domOverlay: { root: overlayEl } },
         { requiredFeatures: ["hit-test"] }];

    let lastErr = null;
    xrSession = null;
    for (const init of attempts) {
      try {
        dbg("requestSession immersive-ar " + (safe ? "[Safe AR] " : "") + JSON.stringify(init.optionalFeatures || []));
        xrSession = await navigator.xr.requestSession("immersive-ar", init);
        break;
      } catch (e) {
        lastErr = e;
        dbg("requestSession failed: " + errText(e), true);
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

    // Hit-test source (non-fatal if it fails: placement falls back to 1 m ahead)
    xrHitTestSource = null;
    try {
      const viewerSpace = await withTimeout(session.requestReferenceSpace("viewer"), 4000, "viewer space");
      xrHitTestSource = await withTimeout(session.requestHitTestSource({ space: viewerSpace }), 5000, "hit-test");
    } catch (e) {
      dbg("Hit-test unavailable: " + errText(e), true);
    }

    xrLightProbe = null;
    if (!safe && typeof session.requestLightProbe === "function") {
      session.requestLightProbe().then((p) => { xrLightProbe = p; }).catch(() => { xrLightProbe = null; });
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
    if (diagEl) { diagEl.textContent = "v" + APP_VERSION + " · XR started (" + refType + ")…"; diagEl.classList.remove("hidden"); }
    roomImg.classList.add("hidden");
    $("camera-video")?.classList.add("hidden");
    diorama.setVisible(false);
    homeRoot.visible = false;
    reticle.visible = false;
    document.body.classList.add("in-xr");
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
  xrSession = null; xrHitTestSource = null; xrAnchor = null; xrLightProbe = null;
  document.body.classList.remove("in-xr");
  $("xr-diag")?.classList.add("hidden");
  $("xr-place-bar")?.classList.add("hidden");
  if (xrPrevClear) { renderer.setClearColor(xrPrevClear.color, xrPrevClear.alpha); xrPrevClear = null; }
  try { renderer.xr.setFramebufferScaleFactor(1); } catch {}
  dbg("AR session ended" + (xrFailReason ? " (watchdog: " + xrFailReason + ")" : ""));
  enterPhoneHome();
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
  const floorY = cp.y > 0.4 ? Math.max(0, cp.y - 1.2) : cp.y - 0.55;
  homeRoot.position.set(cp.x + fwd.x * 1.0, floorY, cp.z + fwd.z * 1.0);
  homeRoot.rotation.set(0, Math.atan2(-fwd.x, -fwd.z), 0);
  homeRoot.visible = true;
  xrBasePlaced = true;
  reticle.visible = false;
  state.house.homeBaseAnchored = true;
  audio.playHatchFanfare();
  showToast("Home Base placed in front of you!");
  saveState(state);
  updateHUD();
}

function onXRSelect() {
  if (!xrBasePlaced) {
    if (!reticle.visible) {
      if (!xrHitTestSource || performance.now() - xrStartedAt > 1800) {
        placeHomeBaseInFront();
      }
      return;
    }
    homeRoot.position.setFromMatrixPosition(reticle.matrix);
    // Align yaw horizontally toward camera so saved house map aligns consistently!
    const camPos = new THREE.Vector3();
    camera.getWorldPosition(camPos);
    const yaw = Math.atan2(camPos.x - homeRoot.position.x, camPos.z - homeRoot.position.z);
    homeRoot.rotation.set(0, yaw, 0);
    homeRoot.visible = true;
    xrBasePlaced = true;
    reticle.visible = false;
    state.house.homeBaseAnchored = true;
    if (lastHitResult && typeof lastHitResult.createAnchor === "function") {
      lastHitResult.createAnchor().then((a) => { xrAnchor = a; }).catch(() => {});
    }
    audio.playHatchFanfare();
    showToast("Home Base anchored! Walk around to teach " + state.pet.name + " your house");
    saveState(state);
    updateHUD();
  } else if (!state.pet.hatched) {
    tapEgg();
  } else {
    tossTreat();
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

function tossTreat(localPt = null) {
  audio.init();
  if (!state.pet.hatched) return tapEgg();
  if (hideGame) { showToast("Find " + state.pet.name + " first!"); return; }

  const p = localPt || new THREE.Vector3(
    petPos.x + (Math.random() - 0.5) * 0.85,
    0.03,
    petPos.z + (Math.random() - 0.5) * 0.85
  );
  p.x = clamp(p.x, -1.8, 1.8);
  p.z = clamp(p.z, -1.8, 1.8);
  p.y = 0.03;
  treatGroup.position.copy(p);
  treatGroup.visible = true;
  treatActive = true;
  petTarget.set(p.x, 0, p.z);
  audio.playChirp(null, 1.25);
  showToast("🍓 Tossed a Star-Berry!");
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

  // Otherwise tap floor to guide pet to explore that spot
  if (state.pet.hatched && !hideGame) {
    floorPlane.constant = -homeRoot.position.y;
    const hitPt = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(floorPlane, hitPt)) {
      const localPt = homeRoot.worldToLocal(hitPt.clone());
      localPt.x = clamp(localPt.x, -2.2, 2.2);
      localPt.z = clamp(localPt.z, -2.2, 2.2);
      petTarget.set(localPt.x, 0, localPt.z);
      recordExplorationStep(state, localPt.x, localPt.z);
      diorama.sync(state);
      spawnPopEmoji("🐾", clientX, clientY);
    }
  }
}

// Orbit & Tap Pointer Listeners
canvas.addEventListener("pointerdown", (e) => {
  dragging = true; dragMoved = false; lastPx = e.clientX; lastPy = e.clientY;
});
canvas.addEventListener("pointermove", (e) => {
  if (!dragging || appMode === "xr") return;
  const dx = e.clientX - lastPx, dy = e.clientY - lastPy;
  if (Math.hypot(dx, dy) > 6) dragMoved = true;
  orbitYaw -= dx * 0.008;
  orbitPitch = clamp(orbitPitch + dy * 0.006, 0.14, 1.18);
  lastPx = e.clientX; lastPy = e.clientY;
});
canvas.addEventListener("pointerup", (e) => {
  if (dragging && !dragMoved) handleTap(e.clientX, e.clientY);
  dragging = false;
});
canvas.addEventListener("wheel", (e) => {
  if (appMode === "xr") return;
  orbitDist = clamp(orbitDist + e.deltaY * 0.0012, 0.75, 3.2);
}, { passive: true });

// Sheets: Tag Spot, Profile, Journal, Settings/Backup
function openTagSheet() { $("tag-sheet").classList.remove("hidden"); }
function closeTagSheet() { $("tag-sheet").classList.add("hidden"); }

function saveTaggedSpot(name, kind) {
  const pos = walkMode === "follow" && appMode === "xr" ? getCameraLocalPos() : petPos;
  const z = tagHouseZone(state, name, pos.x, pos.z, kind);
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
$("mode-xr").addEventListener("click", enterHouseXR);
$("mode-camera")?.addEventListener("click", enterCameraAR);
$("mode-preview").addEventListener("click", enterRoomPreview);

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
document.querySelectorAll("#quick-rooms .tag-chip").forEach((btn) => {
  btn.addEventListener("click", () => saveTaggedSpot(btn.dataset.name, btn.dataset.kind));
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

// Startup
enterPhoneHome();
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

  // 1. WebXR Hit-Test, Anchor & Depth-Sensing Occlusion
  if (appMode === "xr" && frame) {
    const refSpace = renderer.xr.getReferenceSpace();
    if (!xrBasePlaced && xrHitTestSource && refSpace) {
      const hits = frame.getHitTestResults(xrHitTestSource);
      xrLastHitCount = hits.length;
      if (hits.length > 0) {
        lastHitResult = hits[0];
        const pose = lastHitResult.getPose(refSpace);
        if (pose) {
          reticle.visible = true;
          reticle.matrix.fromArray(pose.transform.matrix);
          const pulse = 0.92 + Math.sin(t * 5) * 0.08;
          retRing.scale.set(pulse, pulse, pulse);
        }
      } else {
        reticle.visible = false;
      }
    }
    const pnow2 = performance.now();
    if (pnow2 - xrDiagAt >= 250) {
      xrDiagAt = pnow2;
      const diagEl = $("xr-diag");
      if (diagEl) {
        diagEl.textContent = "v" + APP_VERSION + " · " + xrFps + "fps · f:" + xrFrames + " · hits:" + xrLastHitCount + " · ret:" + (reticle.visible ? "ON" : "OFF") + " · base:" + (xrBasePlaced ? "YES" : "NO") + " · err:" + (xrLastErr || "none");
      }
    }
    if (xrAnchor && refSpace) {
      const ap = frame.getPose(xrAnchor.anchorSpace, refSpace);
      if (ap) homeRoot.position.setFromMatrixPosition(new THREE.Matrix4().fromArray(ap.transform.matrix));
    }

    // Depth sensing disabled in v1.1.0 (three.js r170 crashes the XR loop when CPU depth is granted).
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
      if (li) {
        const lum = Math.max(0.35, Math.min(2.2, (li.x + li.y + li.z) / 3));
        dirLight.intensity += (lum - dirLight.intensity) * 0.3;
      }
    } catch { xrLightProbe = null; }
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
      // Autonomous wandering or Follow-Me walking
      if (treatActive) {
        petTarget.set(treatGroup.position.x, 0, treatGroup.position.z);
        treatCore.rotation.y = t * 3.5;
        treatGroup.position.y = 0.032 + Math.abs(Math.sin(t * 5)) * 0.018;
      } else if (walkMode === "follow" && appMode === "xr") {
        // Follow behind user's footsteps in real room!
        const distU = Math.hypot(camLocal.x - petPos.x, camLocal.z - petPos.z);
        if (distU > 0.65) {
          petTarget.set(camLocal.x, 0, camLocal.z);
        }
      } else {
        wanderTimer -= dt;
        if (wanderTimer <= 0) {
          wanderTimer = 3.6 + Math.random() * 4.5;
          // Prefer roaming between learned favorite zones & Home Base!
          if (state.house.zones.length > 1 && Math.random() < 0.68) {
            const zn = state.house.zones[Math.floor(Math.random() * state.house.zones.length)];
            petTarget.set(zn.x + (Math.random() - 0.5) * 0.25, 0, zn.z + (Math.random() - 0.5) * 0.25);
          } else {
            const a = Math.random() * Math.PI * 2;
            const r = 0.22 + Math.random() * 0.72;
            petTarget.set(Math.cos(a) * r, 0, Math.sin(a) * r);
          }
        }
      }

      // Move smoothly toward petTarget
      const dx = petTarget.x - petPos.x;
      const dz = petTarget.z - petPos.z;
      const dist = Math.hypot(dx, dz);
      let speed = 0;
      if (dist > 0.04) {
        const maxSpd = treatActive ? 0.52 : stage.id === "baby" ? 0.28 : 0.38;
        speed = Math.min(maxSpd, dist * 1.8);
        petPos.x += (dx / dist) * speed * dt;
        petPos.z += (dz / dist) * speed * dt;
        const desiredYaw = Math.atan2(dx, dz);
        let diff = desiredYaw - petFacing;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        petFacing += diff * Math.min(1, dt * 8);
      } else if (treatActive) {
        // Ate the Star-Berry!
        treatActive = false;
        treatGroup.visible = false;
        petHappyTimer = 1.9;
        state.pet.needs.hunger = clamp(state.pet.needs.hunger + 22, 0, 100);
        state.pet.needs.energy = clamp(state.pet.needs.energy + 8, 0, 100);
        state.pet.traits.foodie += 0.9;
        state.pet.stats.feeds += 1;
        boostNearestZone(state, petPos.x, petPos.z, 3, "fed");
        audio.playChirp(null, 1.45);
        spawnPopEmoji("🍓");
        diorama.sync(state);
        saveState(state);
        updateHUD();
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
      const lookLocal = new THREE.Vector3(camLocal.x - petPos.x, camLocal.y - 0.14, camLocal.z - petPos.z);
      lookLocal.applyAxisAngle(new THREE.Vector3(0, 1, 0), -petFacing);
      petRig.animate(dt, t, {
        speed,
        happy: petHappyTimer,
        sleepy: state.pet.needs.energy < 24,
        hiding: false,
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
$("settings-version").textContent = "LumiHome v" + APP_VERSION;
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
for (const sel of [".hud-top", ".hud-bottom", "#xr-place-bar", "#update-banner", ".sheet"]) {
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
  enterHouseXR,
  enterCameraAR,
  placeHomeBaseInFront,
  getXRDebug: () => ({ frames: xrFrames, fps: xrFps, hits: xrLastHitCount, reticle: reticle.visible, base: xrBasePlaced, errors: xrFrameErrors, mode: appMode, safe: xrSafeSession }),
  getStats: () => ({
    name: state.pet.name,
    hatched: state.pet.hatched,
    stage: getLifeStage(state.pet).label,
    house: getHouseStats(state),
    mode: appMode,
    hiding: !!hideGame,
  }),
};
