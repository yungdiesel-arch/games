// LumiHome v2.2.0 — Pixar-Cute Shell-Fur 3D Companion, Expressive Eyes, Contact Shadow & Portal Bed
import * as THREE from "./lib/three.module.min.js";

let GLOW_TEX = null;
export function getGlowTexture() {
  if (GLOW_TEX) return GLOW_TEX;
  const c = document.createElement("canvas");
  c.width = 128; c.height = 128;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0.0, "rgba(255,255,255,1.0)");
  g.addColorStop(0.28, "rgba(255,255,255,0.62)");
  g.addColorStop(0.6, "rgba(255,255,255,0.16)");
  g.addColorStop(1.0, "rgba(255,255,255,0.0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  GLOW_TEX = new THREE.CanvasTexture(c);
  GLOW_TEX.colorSpace = THREE.SRGBColorSpace;
  return GLOW_TEX;
}

let SHADOW_TEX = null;
function getContactShadowTexture() {
  if (SHADOW_TEX) return SHADOW_TEX;
  const c = document.createElement("canvas");
  c.width = 128; c.height = 128;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  g.addColorStop(0.0, "rgba(8, 12, 24, 0.56)");
  g.addColorStop(0.45, "rgba(8, 12, 24, 0.30)");
  g.addColorStop(0.8, "rgba(8, 12, 24, 0.08)");
  g.addColorStop(1.0, "rgba(8, 12, 24, 0.0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  SHADOW_TEX = new THREE.CanvasTexture(c);
  SHADOW_TEX.colorSpace = THREE.SRGBColorSpace;
  return SHADOW_TEX;
}

// Procedural tiled fur-strand alpha texture for shell-texturing fur
const FUR_TEX_CACHE = [];
function getFurShellTexture(layerIdx) {
  if (FUR_TEX_CACHE[layerIdx]) return FUR_TEX_CACHE[layerIdx];
  const size = 128;
  const c = document.createElement("canvas");
  c.width = size; c.height = size;
  const ctx = c.getContext("2d");
  const img = ctx.createImageData(size, size);
  const d = img.data;
  // Deterministic soft tuft noise: outer layers are sparser & softer
  const threshold = 0.28 + layerIdx * 0.14;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Hash-based strand density
      const h = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
      const n = h - Math.floor(h);
      const i = (y * size + x) * 4;
      d[i] = 255; d[i + 1] = 255; d[i + 2] = 255;
      d[i + 3] = n > threshold ? Math.round(((n - threshold) / (1 - threshold)) * (165 - layerIdx * 24)) : 0;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  FUR_TEX_CACHE[layerIdx] = tex;
  return tex;
}

function hsl(h, s, l) {
  const c = new THREE.Color();
  c.setHSL((((h % 360) + 360) % 360) / 360, s, l);
  return c;
}

/** Soft, natural, Pixar-like coat tint derived from DNA hue (avoids harsh flat neon) */
function softCoatColor(hue) {
  return hsl(hue, 0.42, 0.72);
}

/** Glowing circular Home Base Portal / Pet Bed. */
export function createPortalBed() {
  const group = new THREE.Group();
  const c = document.createElement("canvas");
  c.width = 512; c.height = 512;
  const ctx = c.getContext("2d");
  const cx = 256, cy = 256;
  const rad = ctx.createRadialGradient(cx, cy, 12, cx, cy, 240);
  rad.addColorStop(0.0, "rgba(185, 255, 248, 0.75)");
  rad.addColorStop(0.35, "rgba(72, 224, 245, 0.42)");
  rad.addColorStop(0.68, "rgba(138, 92, 255, 0.22)");
  rad.addColorStop(1.0, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, 512, 512);

  ctx.beginPath();
  ctx.arc(cx, cy, 206, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(132, 250, 255, 0.72)";
  ctx.lineWidth = 6;
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;

  const disc = new THREE.Mesh(
    new THREE.PlaneGeometry(0.42, 0.42).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      map: tex, transparent: true, opacity: 0.78,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    })
  );
  disc.position.y = 0.004;
  group.add(disc);

  const cushion = new THREE.Mesh(
    new THREE.TorusGeometry(0.175, 0.012, 14, 40).rotateX(Math.PI / 2),
    new THREE.MeshStandardMaterial({
      color: 0x2c3b72, emissive: 0x45d8ff, emissiveIntensity: 0.55, roughness: 0.55,
    })
  );
  cushion.position.y = 0.015;
  group.add(cushion);

  group.userData.update = (t) => {
    disc.rotation.y = t * 0.38;
    const s = 0.98 + 0.03 * Math.sin(t * 2.2);
    disc.scale.setScalar(s);
  };
  return group;
}

/** Glowing Star-Egg that wobbles inside the portal before hatching. */
export function buildEgg3D(dna) {
  const root = new THREE.Group();
  const pts = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    const y = t * 0.16;
    const r = Math.sin(t * Math.PI) * (0.068 - t * 0.014);
    pts.push(new THREE.Vector2(Math.max(0.001, r), y));
  }
  const eggMesh = new THREE.Mesh(
    new THREE.LatheGeometry(pts, 28),
    new THREE.MeshStandardMaterial({
      color: softCoatColor(dna.hue),
      emissive: hsl(dna.accentHue, 0.75, 0.42),
      emissiveIntensity: 0.35,
      roughness: 0.28, metalness: 0.05,
    })
  );
  root.scale.setScalar(1.38);
  root.add(eggMesh);

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(0.24, 0.24).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: getContactShadowTexture(), transparent: true, depthWrite: false, opacity: 0.85 })
  );
  shadow.position.y = 0.002;
  root.add(shadow);

  const hit = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.y = 0.09;
  hit.userData.isEgg = true;
  root.add(hit);

  return {
    root, hit,
    update(t, boost = 0) {
      eggMesh.rotation.z = Math.sin(t * (3.2 + boost * 6)) * (0.06 + boost * 0.14);
      eggMesh.position.y = Math.abs(Math.sin(t * (2.5 + boost * 5))) * (0.006 + boost * 0.025);
    },
  };
}

/**
 * Pixar-quality procedural small companion:
 * - Big expressive head, soft rounded pear body, 4 planted paws with pads, inner-ear hollows, fluffy tail
 * - Shell-texturing fur (4 offset shells, auto-degradable for 30+ fps)
 * - Glossy eyes with iris, pupil, dual catchlights & animated eyelids, tiny nose & smile, rosy blush
 * - Subtle bioluminescent glow on ear tips & tail tip
 * - Soft grounded contact shadow on floor/surface
 * - Smooth state-blended procedural animation (idle, walk, hop, happy, sit, sleep)
 */
export function buildPet3D(dna, stageId = "baby") {
  const root = new THREE.Group();
  const rigRoot = new THREE.Group();
  root.add(rigRoot);

  // Realistic scale: baby ~13 cm, juvenile ~20 cm, adult ~27 cm (fuller, clearly readable silhouette)
  const stageScale = stageId === "adult" ? 1.55 : stageId === "juvenile" ? 1.25 : 0.96;
  rigRoot.scale.setScalar(stageScale);

  // Soft contact shadow planted at y = 0.002 so Lumi never looks floating in AR
  const contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(0.26, 0.24).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      map: getContactShadowTexture(), transparent: true, opacity: 0.92, depthWrite: false,
    })
  );
  contactShadow.position.y = 0.007;
  rigRoot.add(contactShadow);

  // Soft natural Pixar-like materials
  const coatCol = softCoatColor(dna.hue);
  const warmRimCol = hsl((dna.hue + 18) % 360, 0.55, 0.80);
  const coatMat = new THREE.MeshStandardMaterial({
    color: coatCol,
    emissive: warmRimCol,
    emissiveIntensity: 0.09, // subtle subsurface warmth
    roughness: 0.78,
    metalness: 0.02,
  });
  const bellyMat = new THREE.MeshStandardMaterial({
    color: hsl(dna.hue, 0.24, 0.93),
    emissive: hsl(dna.hue, 0.3, 0.82),
    emissiveIntensity: 0.06,
    roughness: 0.82,
    metalness: 0.0,
  });
  const innerEarMat = new THREE.MeshStandardMaterial({
    color: hsl(345, 0.58, 0.82),
    emissive: hsl(345, 0.5, 0.65),
    emissiveIntensity: 0.08,
    roughness: 0.72,
  });
  const pawPadMat = new THREE.MeshStandardMaterial({
    color: hsl(348, 0.52, 0.78),
    roughness: 0.65,
  });
  const accentTipMat = new THREE.MeshStandardMaterial({
    color: hsl(dna.accentHue, 0.68, 0.78),
    emissive: hsl(dna.accentHue, 0.92, 0.60),
    emissiveIntensity: 0.68, // signature gentle bioluminescent glow on ear & tail tips
    roughness: 0.35,
  });
  const noseMat = new THREE.MeshStandardMaterial({
    color: 0x3b2a36, roughness: 0.22, metalness: 0.08,
  });
  const blushMat = new THREE.MeshBasicMaterial({
    color: 0xff8ea8, transparent: true, opacity: 0.42, depthWrite: false,
  });
  const eyeDarkMat = new THREE.MeshStandardMaterial({
    color: 0x101322, roughness: 0.05, metalness: 0.14, envMapIntensity: 1.5,
  });
  const irisMat = new THREE.MeshStandardMaterial({
    color: hsl(dna.eyeHue, 0.72, 0.54),
    emissive: hsl(dna.eyeHue, 0.75, 0.35),
    emissiveIntensity: 0.35,
    roughness: 0.12,
  });
  const eyeWhiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

  // Shell-fur helper (4 concentric soft fur shells, toggleable for auto-degrade)
  const furShells = []; // [{ layer, mesh }]
  function addFurShells(parent, geo, scaleVec, maxOffset = 0.0085) {
    for (let l = 0; l < 4; l++) {
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
        color: coatCol.clone().lerp(warmRimCol, l * 0.12),
        emissive: warmRimCol,
        emissiveIntensity: 0.06 + l * 0.025,
        alphaMap: getFurShellTexture(l),
        transparent: true,
        opacity: 0.52 - l * 0.08,
        roughness: 0.92,
        depthWrite: false,
      }));
      const grow = 1 + ((l + 1) / 4) * (maxOffset / 0.06);
      m.scale.set(scaleVec[0] * grow, scaleVec[1] * grow, scaleVec[2] * grow);
      parent.add(m);
      furShells.push({ layer: l, mesh: m });
    }
  }

  // Body pivot (feet sit cleanly at y = 0)
  const bodyGroup = new THREE.Group();
  bodyGroup.position.set(0, 0.056, 0);
  rigRoot.add(bodyGroup);

  const bodyGeo = new THREE.SphereGeometry(0.054, 24, 20);
  const bodyMesh = new THREE.Mesh(bodyGeo, coatMat);
  bodyMesh.scale.set(1.06, 0.95, 1.14);
  bodyGroup.add(bodyMesh);
  addFurShells(bodyGroup, bodyGeo, [1.06, 0.95, 1.14], 0.007);

  // Soft cream belly + chest tuft
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.041, 18, 14), bellyMat);
  belly.position.set(0, -0.006, 0.028);
  belly.scale.set(0.92, 0.88, 0.72);
  bodyGroup.add(belly);

  // 4 little rounded paws planted firmly on floor y = 0 (bodyGroup.y = 0.056, paw bottom = -0.056)
  const paws = [];
  const pawPositions = [
    [-0.034, -0.042, 0.036, true],
    [0.034, -0.042, 0.036, true],
    [-0.038, -0.042, -0.032, false],
    [0.038, -0.042, -0.032, false],
  ];
  for (const [px, py, pz, isFront] of pawPositions) {
    const pawPivot = new THREE.Group();
    pawPivot.position.set(px, py, pz);
    const pawMesh = new THREE.Mesh(new THREE.SphereGeometry(0.017, 14, 12), coatMat);
    pawMesh.scale.set(0.95, 0.82, 1.18);
    pawPivot.add(pawMesh);
    const pad = new THREE.Mesh(new THREE.SphereGeometry(0.009, 10, 8), pawPadMat);
    pad.position.set(0, -0.009, 0.005);
    pad.scale.set(1, 0.45, 1.1);
    pawPivot.add(pad);
    bodyGroup.add(pawPivot);
    paws.push({ pivot: pawPivot, baseY: py, baseZ: pz, isFront });
  }

  // ---- Head (big expressive Pixar proportions)
  const headGroup = new THREE.Group();
  const headScale = stageId === "baby" ? 1.16 : stageId === "juvenile" ? 1.08 : 1.02;
  headGroup.position.set(0, 0.068, 0.024);
  headGroup.scale.setScalar(headScale);
  bodyGroup.add(headGroup);

  const headGeo = new THREE.SphereGeometry(0.062, 28, 22);
  const headMesh = new THREE.Mesh(headGeo, coatMat);
  headMesh.scale.set(1.10, 0.96, 1.02);
  headGroup.add(headMesh);
  addFurShells(headGroup, headGeo, [1.10, 0.96, 1.02], 0.008);

  // Soft cheeks & muzzle
  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.024, 16, 12), bellyMat);
  muzzle.position.set(0, -0.015, 0.052);
  muzzle.scale.set(1.22, 0.78, 0.76);
  headGroup.add(muzzle);

  // Tiny glossy nose
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 12, 10), noseMat);
  nose.position.set(0, -0.007, 0.069);
  nose.scale.set(1.25, 0.85, 0.75);
  headGroup.add(nose);

  // Cute curved smile mouth
  const smileGeo = new THREE.TorusGeometry(0.0085, 0.0018, 8, 16, Math.PI);
  const smileL = new THREE.Mesh(smileGeo, noseMat);
  smileL.position.set(-0.007, -0.016, 0.066);
  smileL.rotation.z = Math.PI;
  const smileR = new THREE.Mesh(smileGeo, noseMat);
  smileR.position.set(0.007, -0.016, 0.066);
  smileR.rotation.z = Math.PI;
  headGroup.add(smileL, smileR);

  // Rosy blush cheeks
  for (const side of [-1, 1]) {
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.013, 12, 10), blushMat);
    cheek.position.set(side * 0.044, -0.012, 0.046);
    cheek.scale.set(1.15, 0.65, 0.38);
    headGroup.add(cheek);
  }

  // Large glossy Pixar eyes with iris, pupil, dual catchlights & blinking eyelids
  const eyes = [];
  for (const side of [-1, 1]) {
    const eyePivot = new THREE.Group();
    eyePivot.position.set(side * 0.028, 0.008, 0.052);

    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.0195, 18, 16), eyeWhiteMat);
    sclera.scale.set(1.0, 1.06, 0.72);
    eyePivot.add(sclera);

    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.0155, 16, 14), irisMat);
    iris.position.set(0, -0.001, 0.0065);
    iris.scale.set(1.0, 1.06, 0.62);
    eyePivot.add(iris);

    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.0112, 14, 12), eyeDarkMat);
    pupil.position.set(0, 0.0, 0.0102);
    pupil.scale.set(1.0, 1.06, 0.55);
    eyePivot.add(pupil);

    const spark1 = new THREE.Mesh(new THREE.SphereGeometry(0.0046, 10, 8), eyeWhiteMat);
    spark1.position.set(side * 0.0042, 0.0058, 0.0158);
    eyePivot.add(spark1);

    const spark2 = new THREE.Mesh(new THREE.SphereGeometry(0.0022, 8, 6), eyeWhiteMat);
    spark2.position.set(-side * 0.0048, -0.0045, 0.0154);
    eyePivot.add(spark2);

    const lid = new THREE.Mesh(
      new THREE.SphereGeometry(0.0205, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56),
      coatMat
    );
    lid.scale.set(1.02, 1.06, 0.78);
    lid.rotation.x = -Math.PI * 0.94;
    eyePivot.add(lid);

    headGroup.add(eyePivot);
    eyes.push({ pivot: eyePivot, lid, iris, pupil, side });
  }

  // Expressive ears with inner-ear hollows + gentle glowing ear tips
  const ears = [];
  for (const side of [-1, 1]) {
    const earPivot = new THREE.Group();
    const isFox = dna.earStyle === "fox";
    const isFlop = dna.earStyle === "flop";
    earPivot.position.set(side * 0.036, 0.044, -0.004);
    const baseRotZ = isFlop ? -side * 0.95 : -side * 0.24;
    earPivot.rotation.z = baseRotZ;

    const earOuter = new THREE.Mesh(
      isFox ? new THREE.ConeGeometry(0.021, 0.068, 16) : new THREE.CapsuleGeometry(0.015, 0.044, 10, 16),
      coatMat
    );
    earOuter.position.y = 0.032;
    earOuter.scale.set(1.0, 1.0, 0.65);
    earPivot.add(earOuter);

    const earInner = new THREE.Mesh(
      isFox ? new THREE.ConeGeometry(0.012, 0.044, 12) : new THREE.CapsuleGeometry(0.009, 0.028, 8, 12),
      innerEarMat
    );
    earInner.position.set(0, 0.028, 0.006);
    earInner.scale.set(1.0, 1.0, 0.45);
    earPivot.add(earInner);

    // Signature subtle bioluminescent tip
    const earTip = new THREE.Mesh(new THREE.SphereGeometry(0.010, 12, 10), accentTipMat);
    earTip.position.set(0, isFox ? 0.064 : 0.056, 0);
    earPivot.add(earTip);

    headGroup.add(earPivot);
    ears.push({ pivot: earPivot, baseRotZ, side, twitchPhase: side * 1.4 });
  }

  // Fluffy multi-puff tail with secondary-motion sway + glowing tail tip
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.006, -0.056);
  bodyGroup.add(tailPivot);
  const tailSegs = [];
  let prev = tailPivot;
  for (let i = 0; i < 4; i++) {
    const seg = new THREE.Group();
    seg.position.set(0, i === 0 ? 0.008 : 0.014, i === 0 ? -0.012 : -0.020);
    const r = i === 3 ? 0.018 : 0.019 - i * 0.002;
    const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 12), i === 3 ? accentTipMat : coatMat);
    puff.scale.set(1.0, 0.96, 1.15);
    seg.add(puff);
    prev.add(seg);
    tailSegs.push(seg);
    prev = seg;
  }

  // Adult subtle star halo crest
  let crownHalo = null;
  if (stageId === "adult") {
    crownHalo = new THREE.Mesh(
      new THREE.TorusGeometry(0.032, 0.0032, 10, 28).rotateX(Math.PI / 2),
      accentTipMat
    );
    crownHalo.position.set(0, 0.088, 0);
    headGroup.add(crownHalo);
  }

  // Generous invisible tap hit-sphere
  const hit = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.y = 0.095;
  hit.userData.isPet = true;
  root.add(hit);

  // Animation state & smooth blend weights
  let blinkTimer = 2.2 + Math.random() * 2.5;
  let blinkDur = 0;
  let earTwitchTimer = 1.5;
  let earTwitchSide = 1;
  let earTwitchAmt = 0;
  let smoothSpeed = 0;
  let smoothHappy = 0;
  let smoothSleep = 0;
  let smoothSit = 0;
  let currentFurLayers = 4;

  return {
    root,
    rigRoot,
    bodyGroup,
    headGroup,
    hit,
    materials: [coatMat, bellyMat, accentTipMat, blushMat],
    setStageScale(s) { rigRoot.scale.setScalar(s); },
    setFurQuality(layers) {
      if (layers === currentFurLayers) return;
      currentFurLayers = layers;
      for (const f of furShells) f.mesh.visible = f.layer < layers;
    },
    setHidingVisual(isHiding) {
      coatMat.transparent = isHiding;
      coatMat.opacity = isHiding ? 0.65 : 1.0;
    },
    triggerHappy() { smoothHappy = Math.max(smoothHappy, 1.0); },
    animate(dt, t, { speed = 0, happy = 0, sleepy = false, sitting = false, hiding = false, hopHeight = 0, lookTargetLocal = null }) {
      const k = Math.min(1, dt * 7);
      smoothSpeed += (Math.min(1, speed * 2.2) - smoothSpeed) * k;
      smoothHappy += ((happy > 0 ? 1 : 0) - smoothHappy) * k;
      smoothSleep += ((sleepy ? 1 : 0) - smoothSleep) * Math.min(1, dt * 3.5);
      smoothSit += ((sitting && !sleepy ? 1 : 0) - smoothSit) * Math.min(1, dt * 4.5);

      // 1. Contact shadow stays planted on surface, softening as Lumi hops higher
      const hLift = Math.max(0, hopHeight);
      const shScale = Math.max(0.55, 1.0 - hLift * 0.55) * (1 + smoothSleep * 0.16);
      contactShadow.scale.set(shScale, shScale, 1);
      contactShadow.material.opacity = Math.max(0.18, 0.90 - hLift * 1.1);
      contactShadow.position.y = 0.007 - hLift / stageScale;

      // 2. Natural blinking & happy eye squint
      blinkTimer -= dt;
      if (blinkTimer <= 0) {
        blinkDur = 0.13;
        blinkTimer = 2.6 + Math.random() * 3.4;
      }
      if (blinkDur > 0) blinkDur = Math.max(0, blinkDur - dt);
      const lidClosed = sleepy || smoothHappy > 0.55 || blinkDur > 0;
      const targetLidRot = lidClosed ? 0.10 : -Math.PI * 0.94;
      for (const e of eyes) {
        e.lid.rotation.x += (targetLidRot - e.lid.rotation.x) * Math.min(1, dt * 20);
      }

      // 3. Blush warmth
      blushMat.opacity = 0.34 + smoothHappy * 0.38;

      // 4. Blended posture & bouncy gait (feet planted at y = 0 at rest!)
      const walkCycle = Math.abs(Math.sin(t * 10.5));
      const happyBounce = Math.abs(Math.sin(t * 11.5));
      const breath = Math.sin(t * (sleepy ? 1.5 : 2.6));

      let liftY = 0;
      let sx = 1, sy = 1, sz = 1;
      let bodyRoll = 0, bodyPitch = 0;

      if (hiding) {
        liftY = -0.014; sy = 0.78 + 0.02 * Math.sin(t * 6); sx = 1.14; sz = 1.14;
      } else {
        // Walk bounce
        liftY += smoothSpeed * walkCycle * 0.024;
        bodyRoll += smoothSpeed * Math.sin(t * 10.5) * 0.07;
        // Happy wiggle & bounce
        liftY += smoothHappy * happyBounce * 0.036;
        bodyRoll += smoothHappy * Math.sin(t * 13) * 0.14;
        // Sitting / sleeping crouch
        liftY -= smoothSit * 0.010 + smoothSleep * 0.020;
        bodyPitch += smoothSit * -0.18 + smoothSleep * 0.16;

        // Breathing + squash & stretch
        sy = 1.0 + breath * 0.032 + smoothSpeed * (walkCycle * 0.10 - 0.04) + smoothHappy * (happyBounce * 0.14 - 0.05) - smoothSleep * 0.16;
        sx = 1.0 / Math.sqrt(Math.max(0.65, sy));
        sz = sx;
      }

      bodyGroup.position.y = Math.max(0.034, 0.056 + liftY);
      bodyGroup.scale.set(sx, sy, sz);
      bodyGroup.rotation.z = bodyRoll;
      bodyGroup.rotation.x = bodyPitch;

      // 5. Bouncy 4-paw walk cycle
      paws.forEach((p, i) => {
        const ph = (i === 0 || i === 3) ? 0 : Math.PI;
        const swing = smoothSpeed * Math.sin(t * 10.5 + ph);
        const lift = smoothSpeed * Math.max(0, Math.cos(t * 10.5 + ph)) * 0.012;
        p.pivot.position.z = p.baseZ + swing * 0.016;
        p.pivot.position.y = p.baseY + lift + (smoothSleep * 0.008);
      });

      // 6. Independent ear twitches
      earTwitchTimer -= dt;
      if (earTwitchTimer <= 0 && !sleepy) {
        earTwitchTimer = 2.0 + Math.random() * 3.5;
        earTwitchSide = Math.random() < 0.5 ? -1 : 1;
        earTwitchAmt = 1.0;
      }
      earTwitchAmt = Math.max(0, earTwitchAmt - dt * 4.5);
      for (const e of ears) {
        const idleSway = Math.sin(t * 2.8 + e.twitchPhase) * 0.04;
        const happyPerk = smoothHappy * Math.sin(t * 12 + e.side) * 0.18;
        const soloTwitch = e.side === earTwitchSide ? Math.sin(earTwitchAmt * Math.PI * 2) * 0.22 : 0;
        const sleepDroop = smoothSleep * e.side * -0.28;
        e.pivot.rotation.z = e.baseRotZ + (idleSway + happyPerk + soloTwitch) * e.side + sleepDroop;
      }

      // 7. Secondary-motion fluffy tail sway
      const wagFreq = 3.2 + smoothSpeed * 5.0 + smoothHappy * 8.5 - smoothSleep * 1.8;
      const wagAmp = 0.14 + smoothSpeed * 0.16 + smoothHappy * 0.26 - smoothSleep * 0.08;
      tailSegs.forEach((seg, i) => {
        seg.rotation.y = Math.sin(t * wagFreq - i * 0.72) * wagAmp * (1 + i * 0.14);
        seg.rotation.x = 0.12 + Math.cos(t * wagFreq * 0.5 - i * 0.5) * 0.06 - smoothSleep * 0.25;
      });

      // 8. Smooth head & eye tracking toward user or ball
      if (lookTargetLocal && !sleepy) {
        const yaw = Math.max(-0.58, Math.min(0.58, Math.atan2(lookTargetLocal.x, Math.max(0.15, lookTargetLocal.z)) * 0.65));
        const pitch = Math.max(-0.36, Math.min(0.32, -lookTargetLocal.y * 0.30));
        headGroup.rotation.y += (yaw - headGroup.rotation.y) * Math.min(1, dt * 6);
        headGroup.rotation.x += (pitch - headGroup.rotation.x) * Math.min(1, dt * 6);
      } else {
        headGroup.rotation.y += (0 - headGroup.rotation.y) * Math.min(1, dt * 4);
        const sleepPitch = smoothSleep * 0.28;
        headGroup.rotation.x += (sleepPitch - headGroup.rotation.x) * Math.min(1, dt * 4);
      }

      if (crownHalo) {
        crownHalo.position.y = 0.088 + Math.sin(t * 2.8) * 0.006;
        crownHalo.rotation.z = t * 0.65;
      }
    },
  };
}
