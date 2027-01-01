// Aether Pool AR — Main Application Controller (WebXR AR + Camera Gyro Fallback + Room Preview)
import * as THREE from "./lib/three.module.min.js";
import { PART_LABELS } from "./dna.js";
import { createReticle, createPortal } from "./portal3d.js";
import { SpatialAudio } from "./audio.js";
import { Ecosystem3D } from "./sim3d.js";
import { BestiaryViewer3D } from "./bestiary3d.js";

const $ = (id) => document.getElementById(id);

const canvas = $("gl-canvas");
const videoEl = $("camera-video");
const roomImg = $("room-backdrop");
const landingEl = $("landing");
const overlayEl = $("ar-overlay");
const promptEl = $("ar-prompt");
const modeBadge = $("mode-badge");
const hudStats = $("hud-stats");
const xrStatusEl = $("xr-status");

// Core Three.js Renderer (alpha: true for AR passthrough & camera video backdrop)
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: true,
  powerPreference: "high-performance",
  preserveDrawingBuffer: true, // Needed for clean Photo Mode snapshots
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.xr.enabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.18;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.02, 24);
camera.position.set(0, 0.78, 1.42);
camera.lookAt(0, 0.34, 0);

// Lighting (dynamically modulated by WebXR Light Estimation when available)
const hemiLight = new THREE.HemisphereLight(0x8beeff, 0x1b1038, 1.15);
const dirLight = new THREE.DirectionalLight(0xd8f4ff, 1.4);
dirLight.position.set(1.2, 2.4, 1.5);
const rimLight = new THREE.DirectionalLight(0xb26bff, 0.85);
rimLight.position.set(-1.6, 0.6, -1.2);
scene.add(hemiLight, dirLight, rimLight);

// Reticle & Bioluminescent Portal Anchor Root
const reticle = createReticle();
scene.add(reticle);

const portalRoot = new THREE.Group();
portalRoot.visible = false;
scene.add(portalRoot);

const portal = createPortal();
portalRoot.add(portal);

// Spatial Audio & 3D Ecosystem
const audio = new SpatialAudio();
let toastTimer = 0;

function showToast(title, subtitle, hue = 188) {
  const toast = $("toast");
  $("toast-dot").style.background = `hsl(${Math.round(hue)}, 95%, 62%)`;
  $("toast-dot").style.boxShadow = `0 0 12px hsl(${Math.round(hue)}, 95%, 62%)`;
  $("toast-txt").innerHTML = `<strong>${title}</strong><span>${subtitle}</span>`;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 3600);
}

function showAwaySummary(report) {
  if (!report) return;
  const hrs = report.hours >= 24
    ? `${(report.hours / 24).toFixed(1)} days`
    : `${Math.max(1, Math.round(report.hours * 60))} min`;
  $("away-desc").textContent = `Your Aether Pool kept evolving for ${hrs} while you were away.`;
  $("away-births").textContent = String(report.births);
  $("away-new").textContent = String(report.newSpecies.length);
  $("away-living").textContent = String(report.livingCount);
  $("away-names").textContent = report.newSpecies.length
    ? "New lineages emerged: " + report.newSpecies.slice(0, 6).join(", ")
    : "Your existing lineages drifted and adapted to the room.";
  $("away-sheet").classList.remove("hidden");
}

const eco = new Ecosystem3D(portalRoot, audio, {
  onNewSpecies(sp) {
    showToast("New Species Evolved", `${sp.name} · ${sp.archetype}`, sp.colorHue);
  },
  onStats(st) {
    hudStats.textContent = `${st.creatures} creatures · ${st.speciesAlive} species · G${st.generation}`;
  },
  onAwaySummary: showAwaySummary,
});

// App Mode State
let appMode = "landing"; // "landing" | "xr" | "camera" | "preview"
let backdropIsRoom = true;
let portalPlaced = false;
let xrSession = null;
let xrHitTestSource = null;
let xrLightProbe = null;
let xrAnchor = null;
let lastHitResult = null;
let cameraStream = null;

// Orbit & Gyroscope State (for Preview & Camera Fallback modes)
let orbitYaw = 0;
let orbitPitch = 0.26;
let orbitDist = 1.88;
let targetCenter = new THREE.Vector3(0, 0.16, 0.1);
let gyroEnabled = false;
let gyroYaw = 0, gyroPitch = 0;
let dragging = false, dragMoved = false, lastPx = 0, lastPy = 0;

// Bestiary 3D Viewer (lazy init)
let bestiaryViewer = null;
let activeBestiarySpId = null;

// Check WebXR immersive-ar availability
async function checkXRSupport() {
  if (!navigator.xr) {
    xrStatusEl.textContent = "WebXR AR not detected in this browser — Camera AR & 3D Room Preview ready.";
    return false;
  }
  try {
    const ok = await navigator.xr.isSessionSupported("immersive-ar");
    if (ok) {
      xrStatusEl.textContent = "✦ ARCore WebXR Ready — Tap Start WebXR AR to place creatures in your room.";
    } else {
      xrStatusEl.textContent = "This device uses Camera AR / 3D Preview mode (iPhone Safari & Desktop supported).";
    }
    return ok;
  } catch {
    xrStatusEl.textContent = "Camera AR & 3D Room Preview ready.";
    return false;
  }
}
checkXRSupport();

// Enter Mode 1: True WebXR immersive-ar (Android Chrome / Samsung S24 Ultra)
async function startWebXR() {
  audio.init();
  if (!navigator.xr) {
    showToast("WebXR Unavailable", "Switching to Camera AR Mode", 280);
    return startCameraFallback();
  }
  try {
    const supported = await navigator.xr.isSessionSupported("immersive-ar");
    if (!supported) {
      showToast("WebXR AR Unavailable", "Switching to Camera AR Mode", 280);
      return startCameraFallback();
    }

    const sessionInit = {
      requiredFeatures: ["hit-test"],
      optionalFeatures: ["dom-overlay", "light-estimation", "anchors", "plane-detection"],
      domOverlay: { root: overlayEl },
    };
    xrSession = await navigator.xr.requestSession("immersive-ar", sessionInit);
    renderer.xr.setReferenceSpaceType("local");
    await renderer.xr.setSession(xrSession);

    // Hit-test source from viewer space
    const viewerSpace = await xrSession.requestReferenceSpace("viewer");
    xrHitTestSource = await xrSession.requestHitTestSource({ space: viewerSpace });

    // Light estimation probe if supported by ARCore
    if (typeof xrSession.requestLightProbe === "function") {
      try {
        xrLightProbe = await xrSession.requestLightProbe();
      } catch {
        xrLightProbe = null;
      }
    }

    appMode = "xr";
    portalPlaced = false;
    portalRoot.visible = false;
    reticle.visible = false;
    xrAnchor = null;
    landingEl.classList.add("hidden");
    videoEl.classList.add("hidden");
    roomImg.classList.add("hidden");
    $("btn-gyro").classList.add("hidden");
    modeBadge.textContent = "WebXR AR";
    promptEl.textContent = "Point at your floor or table, then tap the ring to open the Portal";
    promptEl.classList.remove("hidden");

    xrSession.addEventListener("select", onXRSelect);
    xrSession.addEventListener("end", () => {
      xrSession = null;
      xrHitTestSource = null;
      xrLightProbe = null;
      xrAnchor = null;
      exitToLanding();
    });
  } catch (err) {
    showToast("AR Session Fallback", "Opening Camera AR Mode instead", 320);
    startCameraFallback();
  }
}

function onXRSelect() {
  if (!portalPlaced) {
    if (!reticle.visible) return;
    portalRoot.position.setFromMatrixPosition(reticle.matrix);
    portalRoot.quaternion.setFromRotationMatrix(reticle.matrix);
    portalRoot.visible = true;
    portalPlaced = true;
    reticle.visible = false;
    if (lastHitResult && typeof lastHitResult.createAnchor === "function") {
      lastHitResult.createAnchor().then((anchor) => { xrAnchor = anchor; }).catch(() => {});
    }
    portal.userData.resetBloom();
    audio.playPortalOpen();
    promptEl.textContent = "Tap any creature to inspect · Tap Feed to drop glowing plankton";
    setTimeout(() => promptEl.classList.add("hidden"), 3800);
    if (navigator.vibrate) { try { navigator.vibrate([20, 30, 20]); } catch {} }
  } else {
    // Drop food near center of portal or reticle
    const dropPos = new THREE.Vector3((Math.random() - 0.5) * 0.4, 0.35, (Math.random() - 0.5) * 0.4);
    eco.dropFood(dropPos, 5);
  }
}

// Enter Mode 2: Camera AR + Gyroscope Fallback (iPhone Safari / non-WebXR phones)
async function startCameraFallback() {
  audio.init();
  appMode = "camera";
  landingEl.classList.add("hidden");
  roomImg.classList.add("hidden");
  modeBadge.textContent = "Camera AR";
  $("btn-gyro").classList.remove("hidden");

  try {
    if (navigator.mediaDevices?.getUserMedia) {
      cameraStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      videoEl.srcObject = cameraStream;
      videoEl.classList.remove("hidden");
      await videoEl.play().catch(() => {});
    } else {
      throw new Error("No camera API");
    }
  } catch {
    // Gracefully show room backdrop if camera permission denied or unavailable
    videoEl.classList.add("hidden");
    roomImg.classList.remove("hidden");
    modeBadge.textContent = "3D Room";
    showToast("Camera Unavailable", "Using Sample Room Backdrop", 200);
  }

  placeDemoPortal();
  promptEl.textContent = "Tap 🧭 for Gyro look · Tap creatures to inspect & catch";
  promptEl.classList.remove("hidden");
  setTimeout(() => promptEl.classList.add("hidden"), 4200);
}

// Enter Mode 3: Sample Room Preview / 3D Sanctuary (Desktop & Demo)
function startRoomPreview(useRoom = true) {
  audio.init();
  appMode = "preview";
  backdropIsRoom = useRoom;
  landingEl.classList.add("hidden");
  videoEl.classList.add("hidden");
  roomImg.classList.toggle("hidden", !backdropIsRoom);
  $("btn-gyro").classList.add("hidden");
  modeBadge.textContent = backdropIsRoom ? "Room Preview" : "3D Abyss";
  $("btn-backdrop").innerHTML = backdropIsRoom
    ? '<span class="ico">🌌</span>Abyss'
    : '<span class="ico">🛋️</span>Room';
  placeDemoPortal();
  promptEl.classList.add("hidden");
}

function placeDemoPortal() {
  portalRoot.position.set(0, -0.42, 0.18);
  portalRoot.rotation.set(0, 0, 0);
  portalRoot.visible = true;
  portalPlaced = true;
  reticle.visible = false;
  portal.userData.resetBloom();
  orbitYaw = 0;
  orbitPitch = 0.26;
  orbitDist = 1.88;
  audio.playPortalOpen();
}

function exitToLanding() {
  if (xrSession) {
    xrSession.end().catch(() => {});
    xrSession = null;
  }
  if (cameraStream) {
    cameraStream.getTracks().forEach((t) => t.stop());
    cameraStream = null;
  }
  videoEl.classList.add("hidden");
  roomImg.classList.add("hidden");
  portalRoot.visible = false;
  reticle.visible = false;
  appMode = "landing";
  closeCreatureCard();
  landingEl.classList.remove("hidden");
}

// Gyroscope permission & listener (supports iOS Safari 13+ requestPermission)
async function enableGyroscope() {
  if (typeof DeviceOrientationEvent === "undefined") {
    showToast("Gyroscope", "Not supported on this device — drag to orbit", 210);
    return;
  }
  if (typeof DeviceOrientationEvent.requestPermission === "function") {
    try {
      const res = await DeviceOrientationEvent.requestPermission();
      if (res !== "granted") {
        showToast("Gyroscope Denied", "Drag screen to look around", 340);
        return;
      }
    } catch {
      return;
    }
  }
  gyroEnabled = !gyroEnabled;
  $("btn-gyro").classList.toggle("active", gyroEnabled);
  if (gyroEnabled) {
    window.addEventListener("deviceorientation", onDeviceOrientation, true);
    showToast("Gyroscope Active", "Move your phone to look around the pool", 185);
  } else {
    window.removeEventListener("deviceorientation", onDeviceOrientation, true);
  }
}

function onDeviceOrientation(e) {
  if (!gyroEnabled || e.alpha == null) return;
  const beta = THREE.MathUtils.degToRad((e.beta || 60) - 65);
  const alpha = THREE.MathUtils.degToRad(e.alpha || 0);
  gyroYaw = -alpha * 0.55;
  gyroPitch = THREE.MathUtils.clamp(beta * 0.45, -0.4, 0.75);
}

// Raycasting: Tap Creature to Inspect or Tap Surface to Drop Food
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.26);

function handleCanvasTap(clientX, clientY) {
  if (appMode === "landing" || !portalPlaced) return;
  audio.init();
  ndc.x = (clientX / window.innerWidth) * 2 - 1;
  ndc.y = -(clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(ndc, camera);

  // 1) Check creatures first
  const hits = raycaster.intersectObjects(eco.getHitMeshes(), false);
  if (hits.length > 0) {
    const id = hits[0].object.userData.creatureId;
    const c = eco.selectCreature(id);
    if (c) openCreatureCard(c);
    return;
  }

  // 2) Otherwise drop glowing food at tapped surface plane
  const hitPt = new THREE.Vector3();
  if (raycaster.ray.intersectPlane(floorPlane, hitPt)) {
    const localPt = portalRoot.worldToLocal(hitPt.clone());
    localPt.x = THREE.MathUtils.clamp(localPt.x, -0.85, 0.85);
    localPt.z = THREE.MathUtils.clamp(localPt.z, -0.85, 0.85);
    localPt.y = 0.24;
    eco.dropFood(localPt, 5);
  }
}

// Pointer drag orbit + tap detection on WebGL canvas
canvas.addEventListener("pointerdown", (e) => {
  dragging = true;
  dragMoved = false;
  lastPx = e.clientX;
  lastPy = e.clientY;
});
canvas.addEventListener("pointermove", (e) => {
  if (!dragging || appMode === "xr") return;
  const dx = e.clientX - lastPx;
  const dy = e.clientY - lastPy;
  if (Math.hypot(dx, dy) > 6) dragMoved = true;
  orbitYaw -= dx * 0.008;
  orbitPitch = THREE.MathUtils.clamp(orbitPitch + dy * 0.006, -0.15, 0.95);
  lastPx = e.clientX;
  lastPy = e.clientY;
});
canvas.addEventListener("pointerup", (e) => {
  if (dragging && !dragMoved) handleCanvasTap(e.clientX, e.clientY);
  dragging = false;
});
canvas.addEventListener("wheel", (e) => {
  if (appMode === "xr") return;
  orbitDist = THREE.MathUtils.clamp(orbitDist + e.deltaY * 0.0012, 0.65, 2.8);
}, { passive: true });

// Creature Inspector Card
function openCreatureCard(c) {
  const sp = eco.species.get(c.spId);
  const title = c.nickname ? `${c.nickname} (${sp?.name || "Unknown"})` : (sp?.name || "Specimen");
  $("cc-name").textContent = title;
  $("cc-swatch").style.background = `hsl(${Math.round(c.genome.hue)}, 95%, 60%)`;
  $("cc-swatch").style.boxShadow = `0 0 10px hsl(${Math.round(c.genome.hue)}, 95%, 60%)`;
  $("cc-sub").textContent = `${c.traits.archetype} · ${c.traits.dietLabel}`;
  $("cc-size").textContent = `${c.traits.sizeCm} cm`;
  $("cc-gen").textContent = `G${c.gen}`;
  $("cc-energy").textContent = `${Math.min(100, Math.round(c.energy))}%`;
  $("cc-hab").textContent = c.traits.habitat === "floor" ? "Floor" : c.traits.habitat === "surface" ? "Upper" : "Mid";

  const uniqueParts = [...new Set(c.genome.parts.map((p) => PART_LABELS[p.t] || p.t))];
  $("cc-parts").innerHTML = uniqueParts.slice(0, 7).map((p) => `<span class="part-tag">${p}</span>`).join("");
  $("btn-cc-catch").textContent = c.caught ? "✓ Caught" : "🧬 Catch";
  $("creature-card").classList.remove("hidden");
}

function closeCreatureCard() {
  eco.selectCreature(null);
  $("creature-card").classList.add("hidden");
}

// Bestiary Drawer
function openBestiary() {
  $("bestiary-sheet").classList.remove("hidden");
  if (!bestiaryViewer) {
    bestiaryViewer = new BestiaryViewer3D($("bestiary-canvas"));
  }
  renderBestiaryGrid();
}

function closeBestiary() {
  $("bestiary-sheet").classList.add("hidden");
  bestiaryViewer?.stop();
}

function renderBestiaryGrid() {
  const list = [...eco.species.values()].sort((a, b) => (b.caught - a.caught) || (b.count - a.count));
  const grid = $("bestiary-grid");
  grid.innerHTML = "";
  if (list.length === 0) return;
  if (!activeBestiarySpId || !eco.species.has(activeBestiarySpId)) {
    activeBestiarySpId = list[0].id;
  }

  for (const sp of list) {
    const btn = document.createElement("button");
    btn.className = "sp-item" + (sp.id === activeBestiarySpId ? " active" : "");
    btn.innerHTML = `
      <div class="sp-item-head">
        <span class="cc-swatch" style="background:hsl(${sp.colorHue},95%,60%)"></span>
        <span>${sp.name}</span>
      </div>
      <div class="sp-item-sub">${sp.archetype}</div>
      <div class="sp-badges">
        <span class="mini-badge">${sp.dietLabel}</span>
        ${sp.caught > 0 ? `<span class="mini-badge caught">Caught ×${sp.caught}</span>` : ""}
        ${sp.extinct ? '<span class="mini-badge extinct">Extinct</span>' : `<span class="mini-badge">${sp.count} live</span>`}
      </div>
    `;
    btn.addEventListener("click", () => {
      activeBestiarySpId = sp.id;
      selectBestiarySpecies(sp);
      renderBestiaryGrid();
    });
    grid.appendChild(btn);
  }
  selectBestiarySpecies(eco.species.get(activeBestiarySpId));
}

function selectBestiarySpecies(sp) {
  if (!sp || !bestiaryViewer) return;
  $("bestiary-sel-name").textContent = `${sp.name} · ${sp.archetype}`;
  $("bestiary-sel-meta").textContent = sp.caught > 0 ? `Caught ×${sp.caught} · Drag to spin 3D` : "Drag to spin 3D specimen";
  bestiaryViewer.showSpecies(sp.genome);
}

// Photo Mode Snapshot (composites live Camera Video or Room Backdrop + 3D WebGL Creatures)
function capturePhoto() {
  const out = document.createElement("canvas");
  const w = Math.min(1080, Math.round(window.innerWidth * Math.min(window.devicePixelRatio || 1, 2)));
  const h = Math.min(1920, Math.round(window.innerHeight * Math.min(window.devicePixelRatio || 1, 2)));
  out.width = w;
  out.height = h;
  const ctx = out.getContext("2d");

  // 1) Draw background layer
  let note = "Composited room + live 3D bioluminescent creatures.";
  if (appMode === "camera" && videoEl.readyState >= 2 && !videoEl.classList.contains("hidden")) {
    drawCover(ctx, videoEl, videoEl.videoWidth, videoEl.videoHeight, w, h);
    note = "Captured live camera frame composited with your 3D creatures.";
  } else if (appMode === "preview" && backdropIsRoom && roomImg.complete && roomImg.naturalWidth > 0) {
    drawCover(ctx, roomImg, roomImg.naturalWidth, roomImg.naturalHeight, w, h);
    note = "Sample room preview render composited with live 3D creatures.";
  } else {
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.45, 20, w * 0.5, h * 0.5, h * 0.7);
    grad.addColorStop(0, "#0b1e3f");
    grad.addColorStop(1, "#030712");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    if (appMode === "xr") {
      note = "Note: WebXR locks raw camera passthrough pixels for privacy — captured glowing creatures on a deep-ocean backdrop. Use Camera AR mode for a live-room composite photo.";
    }
  }

  // 2) Render latest WebGL frame & composite on top
  renderer.render(scene, camera);
  ctx.drawImage(canvas, 0, 0, w, h);

  // 3) Subtle sci-fi watermark pill
  ctx.fillStyle = "rgba(6, 13, 30, 0.72)";
  ctx.beginPath();
  ctx.roundRect(24, h - 68, 250, 42, 21);
  ctx.fill();
  ctx.strokeStyle = "rgba(92, 242, 255, 0.45)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = "#7ef9ff";
  ctx.font = "700 18px system-ui, sans-serif";
  ctx.fillText("✦ AETHER POOL AR", 42, h - 41);

  const dataUrl = out.toDataURL("image/png");
  $("photo-img").src = dataUrl;
  $("btn-photo-save").href = dataUrl;
  $("photo-note").textContent = note;
  $("photo-sheet").classList.remove("hidden");
  return dataUrl;
}

function drawCover(ctx, src, sw, sh, dw, dh) {
  const sRatio = sw / sh;
  const dRatio = dw / dh;
  let sx = 0, sy = 0, cw = sw, ch = sh;
  if (sRatio > dRatio) { cw = sh * dRatio; sx = (sw - cw) * 0.5; }
  else { ch = sw / dRatio; sy = (sh - ch) * 0.5; }
  ctx.drawImage(src, sx, sy, cw, ch, 0, 0, dw, dh);
}

async function sharePhoto() {
  const url = $("photo-img").src;
  try {
    const res = await fetch(url);
    const blob = await res.blob();
    const file = new File([blob], "aether-pool-ar.png", { type: "image/png" });
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ title: "Aether Pool AR", text: "Bioluminescent creatures evolving in my room!", files: [file] });
      return;
    }
  } catch {}
  showToast("Saved Ready", "Tap Save PNG to download to your gallery", 195);
}

async function shareApp() {
  const shareData = {
    title: "Aether Pool AR",
    text: "Open a glowing bioluminescent portal in your room and watch 3D creatures evolve!",
    url: window.location.href.split("?")[0],
  };
  try {
    if (navigator.share) { await navigator.share(shareData); return; }
  } catch {}
  try {
    await navigator.clipboard.writeText(shareData.url);
    showToast("Link Copied", "Share it with friends & family!", 188);
  } catch {
    showToast("Share Link", shareData.url, 188);
  }
}

// Wire UI Buttons
$("btn-start-ar").addEventListener("click", startWebXR);
$("btn-start-camera").addEventListener("click", startCameraFallback);
$("btn-start-preview").addEventListener("click", () => startRoomPreview(true));
$("btn-exit").addEventListener("click", exitToLanding);
$("btn-gyro").addEventListener("click", enableGyroscope);
$("btn-share").addEventListener("click", shareApp);
$("btn-audio").addEventListener("click", () => {
  const muted = audio.toggleMute();
  $("btn-audio").textContent = muted ? "🔇" : "🔊";
});

$("btn-feed").addEventListener("click", () => {
  audio.init();
  if (!portalPlaced) return;
  eco.dropFood(new THREE.Vector3((Math.random() - 0.5) * 0.45, 0.34, (Math.random() - 0.5) * 0.45), 6);
});
$("btn-bestiary").addEventListener("click", openBestiary);
$("btn-bestiary-close").addEventListener("click", closeBestiary);
$("btn-photo").addEventListener("click", capturePhoto);
$("btn-photo-close").addEventListener("click", () => $("photo-sheet").classList.add("hidden"));
$("btn-photo-share").addEventListener("click", sharePhoto);
$("btn-evolve").addEventListener("click", () => {
  const report = eco.simulateAwayHours(24);
  showAwaySummary(report);
});
$("btn-backdrop").addEventListener("click", () => {
  if (appMode === "preview") {
    startRoomPreview(!backdropIsRoom);
  } else {
    showToast("Backdrop", "Switchable in 3D Room Preview mode", 220);
  }
});

$("cc-close").addEventListener("click", closeCreatureCard);
$("btn-cc-feed").addEventListener("click", () => {
  if (!eco.selectedId) return;
  const c = eco.feedCreature(eco.selectedId);
  if (c) openCreatureCard(c);
});
$("btn-cc-catch").addEventListener("click", () => {
  if (!eco.selectedId) return;
  const res = eco.catchCreature(eco.selectedId);
  if (res) {
    openCreatureCard(res.creature);
    showToast("Caught to Bestiary!", `${res.species?.name || "Specimen"} added to collection`, res.creature.genome.hue);
  }
});
$("btn-cc-rename").addEventListener("click", () => {
  if (!eco.selectedId) return;
  const c = eco.getCreatureById(eco.selectedId);
  const next = window.prompt("Name this creature:", c?.nickname || "");
  if (next !== null) {
    eco.renameCreature(eco.selectedId, next);
    openCreatureCard(c);
  }
});
$("btn-away-close").addEventListener("click", () => $("away-sheet").classList.add("hidden"));
$("btn-away-ok").addEventListener("click", () => $("away-sheet").classList.add("hidden"));

// Resize Handler
window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight, false);
});

// Main Animation Loop (works for WebXR XRFrame and standard requestAnimationFrame)
const camWorldPos = new THREE.Vector3();
const camFwd = new THREE.Vector3();
const camUp = new THREE.Vector3();
let lastTime = performance.now();

renderer.setAnimationLoop((now, frame) => {
  const dt = Math.min(0.05, (now - lastTime) * 0.001);
  lastTime = now;
  const t = now * 0.001;

  if (appMode === "xr" && frame) {
    const refSpace = renderer.xr.getReferenceSpace();

    // Update Hit-Test Reticle before portal is placed
    if (!portalPlaced && xrHitTestSource && refSpace) {
      const hitResults = frame.getHitTestResults(xrHitTestSource);
      if (hitResults.length > 0) {
        lastHitResult = hitResults[0];
        const pose = lastHitResult.getPose(refSpace);
        if (pose) {
          reticle.visible = true;
          reticle.matrix.fromArray(pose.transform.matrix);
          reticle.userData.update(t);
        }
      } else {
        reticle.visible = false;
      }
    }

    // Apply WebXR Light Estimation so room illumination feels grounded
    if (xrLightProbe && typeof frame.getLightEstimate === "function") {
      try {
        const est = frame.getLightEstimate(xrLightProbe);
        if (est?.primaryLightIntensity) {
          const i = est.primaryLightIntensity;
          const lum = Math.max(0.35, Math.min(2.2, (i.x + i.y + i.z) / 3));
          dirLight.intensity = lum;
          hemiLight.intensity = Math.max(0.55, lum * 0.85);
          if (est.primaryLightDirection) {
            dirLight.position.set(est.primaryLightDirection.x, est.primaryLightDirection.y, est.primaryLightDirection.z);
          }
        }
      } catch {}
    }

    // Keep anchored portal synced if an XRAnchor exists
    if (xrAnchor && refSpace) {
      const anchorPose = frame.getPose(xrAnchor.anchorSpace, refSpace);
      if (anchorPose) {
        portalRoot.position.setFromMatrixPosition(new THREE.Matrix4().fromArray(anchorPose.transform.matrix));
      }
    }
  } else if (appMode === "preview" || appMode === "camera") {
    const yaw = orbitYaw + (gyroEnabled ? gyroYaw : 0);
    const pitch = THREE.MathUtils.clamp(orbitPitch + (gyroEnabled ? gyroPitch : 0), -0.15, 0.95);
    camera.position.set(
      Math.sin(yaw) * Math.cos(pitch) * orbitDist,
      targetCenter.y + Math.sin(pitch) * orbitDist,
      Math.cos(yaw) * Math.cos(pitch) * orbitDist
    );
    camera.lookAt(targetCenter);
  }

  // Update spatial audio listener + 3D ecosystem
  camera.getWorldPosition(camWorldPos);
  camera.getWorldDirection(camFwd);
  camUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
  audio.updateListener(camWorldPos, camFwd, camUp);

  if (portalPlaced) {
    portal.userData.update(dt, t);
    eco.update(dt, camWorldPos);
  }

  renderer.render(scene, camera);
});

// URL query shortcuts for instant preview & automated testing
const params = new URLSearchParams(window.location.search);
if (params.get("mode") === "preview") {
  startRoomPreview(true);
} else if (params.get("mode") === "abyss") {
  startRoomPreview(false);
}

// Register offline PWA Service Worker
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}

// Expose test/demo hook for Playwright verification & mockup rendering
window.__AETHER__ = {
  startRoomPreview,
  openBestiary,
  closeBestiary,
  capturePhoto,
  selectFirstCreature() {
    if (eco.creatures.length > 0) {
      const c = eco.selectCreature(eco.creatures[0].id);
      if (c) openCreatureCard(c);
    }
  },
  closeCreatureCard,
  dropFoodCenter() {
    eco.dropFood(new THREE.Vector3(0, 0.36, 0), 8);
  },
  evolveDays(days = 7) {
    return eco.simulateAwayHours(days * 24);
  },
  getStats() {
    return { creatures: eco.creatures.length, species: eco.species.size, mode: appMode };
  },
};
