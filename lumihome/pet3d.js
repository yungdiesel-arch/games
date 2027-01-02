// LumiHome v2.2.1 — Pixar-Cute Shell-Fur 3D Companion, Expressive Eyes, Contact Shadow & Portal Bed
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

  const headGeo = new THREE.SphereGeometry(0.062, 64, 48);
  const headMesh = new THREE.Mesh(headGeo, coatMat);
  headMesh.scale.set(1.10, 0.96, 1.02);
  headGroup.add(headMesh);
  // Remove head fur across the entire face mask (eyes, blush and muzzle).
  const headFurGeo = new THREE.SphereGeometry(0.062, 48, 36);
  {
    const pos = headFurGeo.attributes.position;
    const src = headFurGeo.index.array;
    const kept = [];
    const inFace = (i) => {
      const x = pos.getX(i) * 1.10, y = pos.getY(i) * 0.96, z = pos.getZ(i) * 1.02;
      return z > 0.012 && Math.pow(x / 0.060, 2) + Math.pow((y - 0.001) / 0.043, 2) < 1.0;
    };
    for (let i = 0; i < src.length; i += 3) {
      if (inFace(src[i]) || inFace(src[i + 1]) || inFace(src[i + 2])) continue;
      kept.push(src[i], src[i + 1], src[i + 2]);
    }
    headFurGeo.setIndex(kept);
  }
  addFurShells(headGroup, headFurGeo, [1.10, 0.96, 1.02], 0.008);

  // Soft cheeks & muzzle
  const muzzleC = { x: 0, y: -0.020, z: 0.054 };
  const muzzleR = { x: 0.027, y: 0.0165, z: 0.0175 };
  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28), bellyMat);
  muzzle.position.set(muzzleC.x, muzzleC.y, muzzleC.z);
  muzzle.scale.set(muzzleR.x, muzzleR.y, muzzleR.z);
  headGroup.add(muzzle);
  const muzzleZ = (x, y) => {
    const q = 1 - Math.pow((x - muzzleC.x) / muzzleR.x, 2) - Math.pow((y - muzzleC.y) / muzzleR.y, 2);
    const mz = muzzleC.z + muzzleR.z * Math.sqrt(Math.max(0, q));
    const hq = 1 - Math.pow(x / (0.062 * 1.10), 2) - Math.pow(y / (0.062 * 0.96), 2);
    const hz = 0.062 * 1.02 * Math.sqrt(Math.max(0, hq));
    return Math.max(mz, hz);
  };

  // Tiny glossy, slightly triangular nose resting on the upper muzzle
  const noseShape = new THREE.Shape();
  noseShape.moveTo(0, -0.0046);
  noseShape.bezierCurveTo(-0.003, -0.0036, -0.0067, -0.0006, -0.0064, 0.0017);
  noseShape.bezierCurveTo(-0.0060, 0.0041, -0.0028, 0.0044, 0, 0.0043);
  noseShape.bezierCurveTo(0.0028, 0.0044, 0.0060, 0.0041, 0.0064, 0.0017);
  noseShape.bezierCurveTo(0.0067, -0.0006, 0.003, -0.0036, 0, -0.0046);
  const noseGeo = new THREE.ExtrudeGeometry(noseShape, {
    depth: 0.0012, bevelEnabled: true, bevelThickness: 0.0018, bevelSize: 0.0014,
    bevelSegments: 4, curveSegments: 16,
  });
  noseGeo.computeVertexNormals();
  const nose = new THREE.Mesh(noseGeo, noseMat);
  nose.position.set(0, -0.0125, muzzleZ(0, -0.0125) - 0.0010);
  headGroup.add(nose);

  // Small rounded "w" smile conforming to the muzzle surface
  const mouthCurves = [];
  for (const side of [-1, 1]) {
    const pts = [];
    for (let i = 0; i <= 16; i++) {
      const u = i / 16;
      const x = side * 0.0105 * u;
      const y = -0.0208 - 0.0044 * Math.sin(Math.PI * u) + 0.0004 * u;
      pts.push(new THREE.Vector3(x, y, muzzleZ(x, y) + 0.0007));
    }
    mouthCurves.push(new THREE.CatmullRomCurve3(pts));
  }
  {
    const pts = [];
    for (let i = 0; i <= 6; i++) {
      const y = -0.0164 - (0.0044 * i) / 6;
      pts.push(new THREE.Vector3(0, y, muzzleZ(0, y) + 0.0007));
    }
    mouthCurves.push(new THREE.CatmullRomCurve3(pts));
  }
  const mouthMat = new THREE.MeshStandardMaterial({ color: 0x493441, roughness: 0.55 });
  for (const curve of mouthCurves) {
    headGroup.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.00095, 8, false), mouthMat));
    for (const end of [0, 1]) {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.00095, 10, 8), mouthMat);
      cap.position.copy(curve.getPoint(end));
      headGroup.add(cap);
    }
  }

  // Soft blush patches laid onto the head surface
  const blushCanvas = document.createElement("canvas");
  blushCanvas.width = blushCanvas.height = 128;
  {
    const c = blushCanvas.getContext("2d");
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.45, "rgba(255,255,255,0.55)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = g; c.fillRect(0, 0, 128, 128);
  }
  blushMat.map = new THREE.CanvasTexture(blushCanvas);
  blushMat.polygonOffset = true;
  blushMat.polygonOffsetFactor = -2;
  blushMat.polygonOffsetUnits = -2;
  for (const side of [-1, 1]) {
    const geo = new THREE.PlaneGeometry(0.027, 0.017, 12, 8);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = side * 0.041 + p.getX(i), y = -0.019 + p.getY(i);
      const q = 1 - Math.pow(x / (0.062 * 1.10), 2) - Math.pow(y / (0.062 * 0.96), 2);
      p.setXYZ(i, x, y, 0.062 * 1.02 * Math.sqrt(Math.max(0, q)) + 0.0008);
    }
    geo.computeVertexNormals();
    const cheek = new THREE.Mesh(geo, blushMat);
    cheek.renderOrder = 2;
    headGroup.add(cheek);
  }

  // One continuous eye surface: sclera, iris gradient, round pupil and catchlights
  // are painted into a single texture, eliminating intersecting eye geometry.
  const eyeCanvas = document.createElement("canvas");
  eyeCanvas.width = eyeCanvas.height = 512;
  {
    const c = eyeCanvas.getContext("2d");
    const css = (col) => "#" + col.getHexString(THREE.SRGBColorSpace);
    c.fillStyle = "#fffaf5"; c.fillRect(0, 0, 512, 512);
    const cx = 256, cy = 256;
    const outer = c.createRadialGradient(cx, cy, 150, cx, cy, 256);
    outer.addColorStop(0, "#fffdf9");
    outer.addColorStop(1, "#e5e1e6");
    c.fillStyle = outer; c.fillRect(0, 0, 512, 512);

    c.beginPath(); c.arc(cx, cy, 224, 0, Math.PI * 2);
    c.fillStyle = css(hsl(dna.eyeHue, 0.55, 0.16)); c.fill();

    const irisGrad = c.createRadialGradient(cx, cy + 78, 12, cx, cy, 222);
    irisGrad.addColorStop(0, css(hsl(dna.eyeHue, 0.68, 0.72)));
    irisGrad.addColorStop(0.45, css(hsl(dna.eyeHue, 0.62, 0.52)));
    irisGrad.addColorStop(0.78, css(hsl(dna.eyeHue, 0.60, 0.34)));
    irisGrad.addColorStop(1, css(hsl(dna.eyeHue, 0.55, 0.15)));
    c.beginPath(); c.arc(cx, cy, 211, 0, Math.PI * 2);
    c.fillStyle = irisGrad; c.fill();

    // Fine, soft radial iris fibers
    c.save();
    c.beginPath(); c.arc(cx, cy, 210, 0, Math.PI * 2); c.clip();
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * Math.PI * 2;
      c.beginPath();
      c.moveTo(cx + Math.cos(a) * 125, cy + Math.sin(a) * 125);
      c.lineTo(cx + Math.cos(a + 0.025) * 207, cy + Math.sin(a + 0.025) * 207);
      c.strokeStyle = i % 2 ? "rgba(255,255,255,0.10)" : "rgba(10,12,30,0.10)";
      c.lineWidth = 2.2; c.stroke();
    }
    c.restore();

    // Smooth round dark pupil
    c.beginPath(); c.arc(cx, cy - 4, 122, 0, Math.PI * 2);
    c.fillStyle = "#11101c"; c.fill();

    // Two crisp catchlights, consistently placed upper-left and lower-right
    c.fillStyle = "#ffffff";
    c.beginPath(); c.arc(cx - 62, cy - 70, 49, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.arc(cx + 66, cy + 65, 23, 0, Math.PI * 2); c.fill();
  }
  const eyeTex = new THREE.CanvasTexture(eyeCanvas);
  eyeTex.colorSpace = THREE.SRGBColorSpace;
  eyeTex.anisotropy = 4;
  const eyeMat = new THREE.MeshBasicMaterial({
    map: eyeTex, toneMapped: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
  });
  // Clear cornea: only adds a subtle reflective rim, preserving the iris and catchlights.
  const corneaMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: [
      "varying vec3 vNormalView;",
      "varying vec3 vViewPos;",
      "void main() {",
      "  vec4 mv = modelViewMatrix * vec4(position, 1.0);",
      "  vNormalView = normalize(normalMatrix * normal);",
      "  vViewPos = -mv.xyz;",
      "  gl_Position = projectionMatrix * mv;",
      "}"
    ].join("\n"),
    fragmentShader: [
      "varying vec3 vNormalView;",
      "varying vec3 vViewPos;",
      "void main() {",
      "  vec3 n = normalize(vNormalView);",
      "  vec3 v = normalize(vViewPos);",
      "  float f = pow(1.0 - abs(dot(n, v)), 3.0);",
      "  vec3 h = normalize(normalize(vec3(-0.35, 0.55, 1.0)) + v);",
      "  float gloss = pow(max(dot(n, h), 0.0), 90.0);",
      "  gl_FragColor = vec4(vec3(0.75, 0.90, 1.0) * (0.12 * f) + vec3(0.04 * gloss), 1.0);",
      "}"
    ].join("\n"),
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6,
  });

  // Eyes follow the curvature of the head; their outer rims tuck into it.
  const ER = 0.0222, EY = 0.0232;
  const headSurfaceZ = (x, y) => {
    const q = 1 - Math.pow(x / (0.062 * 1.10), 2) - Math.pow(y / (0.062 * 0.96), 2);
    return 0.062 * 1.02 * Math.sqrt(Math.max(0, q));
  };
  const smooth = (a, b, x) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  function eyeLift(r) {
    const core = 0.0011 + 0.0028 * Math.max(0, 1 - r * r);
    const t = smooth(0.90, 1.0, r);
    return core * (1 - t) - 0.0010 * t;
  }
  function corneaLift(r) {
    return eyeLift(r) + 0.00045 * (1 - smooth(0.88, 1.0, r));
  }
  function safeLidLift(r) {
    // Always outside the eye and cornea; the outer rim tucks into the head.
    if (r <= 1.0) return Math.max(corneaLift(r) + 0.00075, 0.0021 + 0.0026 * (1 - r * r));
    const t = smooth(1.0, 1.10, r);
    return 0.0021 * (1 - t) - 0.0012 * t;
  }

  function eyeCapGeometry(ex, ey, layerLift) {
    const rings = 24, segments = 64;
    const positions = [], uvs = [], indices = [];
    for (let j = 0; j <= rings; j++) {
      const r = j / rings;
      for (let i = 0; i <= segments; i++) {
        const a = (i / segments) * Math.PI * 2;
        const u = r * Math.cos(a), v = r * Math.sin(a);
        const x = ex + u * ER, y = ey + v * EY;
        positions.push(x, y, headSurfaceZ(x, y) + layerLift(r));
        uvs.push(0.5 + u * 0.47, 0.5 + v * 0.47);
      }
    }
    for (let j = 0; j < rings; j++) {
      for (let i = 0; i < segments; i++) {
        const a = j * (segments + 1) + i, b = a + 1;
        const c = a + segments + 1, d = c + 1;
        indices.push(a, c, d, a, d, b);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  // Eyelids cover the eye from outside and never intersect the pupil.
  const lidMaterial = coatMat.clone();
  lidMaterial.polygonOffset = true;
  lidMaterial.polygonOffsetFactor = -4;
  lidMaterial.polygonOffsetUnits = -8;

  const eyes = [];
  for (const side of [-1, 1]) {
    const eyePivot = new THREE.Group();
    const ex = side * 0.0300, ey = 0.0090;

    const eye = new THREE.Mesh(eyeCapGeometry(ex, ey, eyeLift), eyeMat);
    eye.name = "lumi-eye";
    eye.renderOrder = 3;
    eyePivot.add(eye);

    const cornea = new THREE.Mesh(eyeCapGeometry(ex, ey, corneaLift), corneaMat);
    cornea.name = "lumi-cornea";
    cornea.renderOrder = 4;
    eyePivot.add(cornea);

    const cols = 40, rows = 20;
    const lids = [true, false].map((upper) => {
      const positions = new Float32Array((cols + 1) * (rows + 1) * 3);
      const indices = [];
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          const a = j * (cols + 1) + i, b = a + 1, c = a + cols + 1, d = c + 1;
          if (upper) indices.push(a, c, b, b, c, d);
          else indices.push(a, b, c, b, d, c);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
      g.setIndex(indices);
      const m = new THREE.Mesh(g, lidMaterial);
      m.name = upper ? "lumi-upper-lid" : "lumi-lower-lid";
      m.visible = false;
      m.renderOrder = 5;
      m.frustumCulled = false;
      eyePivot.add(m);
      return m;
    });

    // Gentle curved seam visible only when the eye is fully closed.
    const seamPts = [];
    const closedEdge = (x) => {
      const e = Math.sqrt(Math.max(0, 1 - x * x));
      return -0.15 * e - 0.10 * e * (1 - x * x);
    };
    for (let i = 0; i <= 20; i++) {
      const u = -0.76 + 1.52 * i / 20;
      const v = closedEdge(u);
      const x = ex + u * ER * 1.10, y = ey + v * EY * 1.10;
      const r = Math.hypot(u, v) * 1.10;
      seamPts.push(new THREE.Vector3(x, y, headSurfaceZ(x, y) + safeLidLift(r) + 0.00045));
    }
    const seam = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(seamPts), 32, 0.00065, 8, false),
      new THREE.MeshBasicMaterial({ color: 0x514453, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -10 })
    );
    seam.visible = false;
    seam.renderOrder = 6;
    eyePivot.add(seam);

    headGroup.add(eyePivot);
    eyes.push({ pivot: eyePivot, lid: lids[0], lids, iris: eye, pupil: eye, cornea, seam, ex, ey, side, closure: -1 });
  }

  function setEyeClosure(e, closure) {
    const v = Math.max(0, Math.min(1, closure));
    if (Math.abs(v - e.closure) < 0.002) return;
    e.closure = v;
    const closed = v >= 1;
    e.iris.visible = !closed;
    e.cornea.visible = !closed;
    e.seam.visible = closed;
    e.lids.forEach((lid, li) => {
      lid.visible = v > 0.01;
      if (!lid.visible) return;
      const attr = lid.geometry.attributes.position;
      const upper = li === 0;
      for (let j = 0; j <= 20; j++) {
        for (let i = 0; i <= 40; i++) {
          const idx = j * 41 + i;
          const u = -1 + (2 * i) / 40;
          const edge = Math.sqrt(Math.max(0, 1 - u * u));
          const f = j / 20;
          const target = -edge * 0.15 - 0.10 * edge * (1 - u * u);
          const start = upper ? edge : -edge;
          const end = start + (target - start) * v;
          const w = start + (end - start) * f;
          const x = e.ex + u * ER * 1.10, y = e.ey + w * EY * 1.10;
          const r = Math.hypot(u, w) * 1.10;
          attr.setXYZ(idx, x, y, headSurfaceZ(x, y) + safeLidLift(r));
        }
      }
      attr.needsUpdate = true;
      lid.geometry.computeVertexNormals();
      lid.geometry.computeBoundingSphere();
    });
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
    materials: [coatMat, bellyMat, accentTipMat, blushMat, lidMaterial],
    setStageScale(s) { rigRoot.scale.setScalar(s); },
    setFurQuality(layers) {
      if (layers === currentFurLayers) return;
      currentFurLayers = layers;
      for (const f of furShells) f.mesh.visible = f.layer < layers;
    },
    setHidingVisual(isHiding) {
      lidMaterial.transparent = isHiding;
      lidMaterial.opacity = isHiding ? 0.65 : 1.0;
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
      const targetClosure = sleepy || blinkDur > 0 ? 1 : 0; // Happy pets keep their eyes wide open.
      for (const e of eyes) {
        const current = Math.max(0, e.closure);
        let next = current + (targetClosure - current) * Math.min(1, dt * 24);
        if (Math.abs(next - targetClosure) < 0.01) next = targetClosure;
        setEyeClosure(e, next);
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
