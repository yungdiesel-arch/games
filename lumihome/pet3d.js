// LumiHome — Adorable Expressive 3D Procedural Pet, Star-Egg & Portal Bed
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

function hsl(h, s, l) {
  const c = new THREE.Color();
  c.setHSL((((h % 360) + 360) % 360) / 360, s, l);
  return c;
}

/**
 * Glowing circular Home Base Portal / Pet Bed.
 */
export function createPortalBed() {
  const group = new THREE.Group();
  const c = document.createElement("canvas");
  c.width = 512; c.height = 512;
  const ctx = c.getContext("2d");
  const cx = 256, cy = 256;
  const rad = ctx.createRadialGradient(cx, cy, 12, cx, cy, 240);
  rad.addColorStop(0.0, "rgba(185, 255, 248, 0.92)");
  rad.addColorStop(0.32, "rgba(72, 224, 245, 0.62)");
  rad.addColorStop(0.65, "rgba(138, 92, 255, 0.34)");
  rad.addColorStop(1.0, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, 512, 512);

  ctx.beginPath();
  ctx.arc(cx, cy, 206, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(132, 250, 255, 0.9)";
  ctx.lineWidth = 8;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, 156, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(218, 156, 255, 0.65)";
  ctx.lineWidth = 4;
  ctx.setLineDash([18, 14]);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;

  const disc = new THREE.Mesh(
    new THREE.PlaneGeometry(0.46, 0.46).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  disc.position.y = 0.005;
  group.add(disc);

  // Cozy cushioned rim ring
  const cushion = new THREE.Mesh(
    new THREE.TorusGeometry(0.19, 0.013, 14, 40).rotateX(Math.PI / 2),
    new THREE.MeshStandardMaterial({
      color: 0x2c3b72,
      emissive: 0x45d8ff,
      emissiveIntensity: 0.75,
      roughness: 0.55,
    })
  );
  cushion.position.y = 0.02;
  group.add(cushion);

  group.userData.update = (t) => {
    disc.rotation.y = t * 0.45;
    const s = 0.97 + 0.04 * Math.sin(t * 2.5);
    disc.scale.setScalar(s);
  };
  return group;
}

/**
 * Glowing Star-Egg that wobbles inside the portal before hatching.
 */
export function buildEgg3D(dna) {
  const root = new THREE.Group();
  const pts = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    const y = t * 0.16;
    const r = Math.sin(t * Math.PI) * (0.068 - t * 0.014);
    pts.push(new THREE.Vector2(Math.max(0.001, r), y));
  }
  const eggGeo = new THREE.LatheGeometry(pts, 24);
  const eggMat = new THREE.MeshStandardMaterial({
    color: hsl(dna.hue, 0.65, 0.78),
    emissive: hsl(dna.accentHue, 0.95, 0.48),
    emissiveIntensity: 0.55,
    roughness: 0.22,
    metalness: 0.08,
  });
  const eggMesh = new THREE.Mesh(eggGeo, eggMat);
  root.scale.setScalar(1.38);
  root.add(eggMesh);

  // Glowing decorative spots on the egg
  const spotMat = new THREE.MeshBasicMaterial({ color: hsl(dna.accentHue, 1.0, 0.78) });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const spot = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 8), spotMat);
    spot.position.set(Math.cos(a) * 0.056, 0.06 + (i % 2) * 0.032, Math.sin(a) * 0.056);
    root.add(spot);
  }

  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: getGlowTexture(),
    color: hsl(dna.hue, 1.0, 0.68),
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }));
  halo.position.y = 0.08;
  halo.scale.set(0.32, 0.32, 1);
  root.add(halo);

  // Tap collider
  const hit = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.y = 0.08;
  hit.userData.isPet = true;
  root.add(hit);

  return {
    root,
    hit,
    update(t, wobbleBoost = 0) {
      const w = (0.08 + wobbleBoost * 0.26) * Math.sin(t * (5.5 + wobbleBoost * 8));
      eggMesh.rotation.z = w;
      root.position.y = Math.abs(Math.sin(t * 3.5)) * (0.008 + wobbleBoost * 0.025);
    },
  };
}

/**
 * Adorable, expressive 3D Lumi companion built from persistent DNA.
 * Features: blinking eyes with catchlights, DNA ears & tail, squash-and-stretch hops, blush cheeks, adult halo crest.
 */
export function buildPet3D(dna, stageId = "baby") {
  const root = new THREE.Group();
  const rigRoot = new THREE.Group();
  root.add(rigRoot);

  const coatMat = new THREE.MeshStandardMaterial({
    color: hsl(dna.hue, 0.68, 0.58),
    emissive: hsl(dna.hue, 0.9, 0.32),
    emissiveIntensity: 0.38,
    roughness: 0.36,
    metalness: 0.06,
  });
  const bellyMat = new THREE.MeshStandardMaterial({
    color: hsl(dna.bellyHue, 0.55, 0.88),
    emissive: hsl(dna.bellyHue, 0.85, 0.58),
    emissiveIntensity: 0.28,
    roughness: 0.42,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: hsl(dna.accentHue, 0.88, 0.66),
    emissive: hsl(dna.accentHue, 1.0, 0.55),
    emissiveIntensity: 0.72,
    roughness: 0.22,
  });
  const blushMat = new THREE.MeshBasicMaterial({
    color: 0xff8ab8,
    transparent: true,
    opacity: 0.68,
  });
  const eyeWhiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const eyeDarkMat = new THREE.MeshStandardMaterial({
    color: 0x0b1024,
    roughness: 0.08,
    metalness: 0.2,
  });
  const irisMat = new THREE.MeshBasicMaterial({ color: hsl(dna.eyeHue, 0.95, 0.62) });

  // Soft bioluminescent body aura
  const aura = new THREE.Sprite(new THREE.SpriteMaterial({
    map: getGlowTexture(),
    color: hsl(dna.accentHue, 1.0, 0.65),
    transparent: true,
    opacity: 0.34,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }));
  aura.position.set(0, 0.11, 0);
  aura.scale.set(0.36, 0.36, 1);
  rigRoot.add(aura);

  // Pear-shaped cozy torso
  const bodyGroup = new THREE.Group();
  bodyGroup.position.y = 0.072;
  rigRoot.add(bodyGroup);

  const chub = dna.chubbiness || 1.0;
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.068, 22, 18), coatMat);
  torso.scale.set(1.0 * chub, 0.92, 1.12);
  bodyGroup.add(torso);

  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.054, 18, 14), bellyMat);
  belly.position.set(0, -0.008, 0.028);
  belly.scale.set(0.88 * chub, 0.85, 0.85);
  bodyGroup.add(belly);

  // Tiny paws
  const paws = [];
  const pawCoords = [
    [-0.042, -0.048, 0.038], [0.042, -0.048, 0.038],
    [-0.046, -0.05, -0.034], [0.046, -0.05, -0.034],
  ];
  for (const [px, py, pz] of pawCoords) {
    const paw = new THREE.Mesh(new THREE.SphereGeometry(0.021, 12, 10), accentMat);
    paw.scale.set(0.95, 0.72, 1.18);
    paw.position.set(px, py, pz);
    bodyGroup.add(paw);
    paws.push({ mesh: paw, baseY: py, baseZ: pz });
  }

  // Head Group (oversized for Baby stage, balanced for Adult)
  const headGroup = new THREE.Group();
  const headScale = stageId === "baby" ? 1.15 : stageId === "juvenile" ? 1.04 : 0.98;
  headGroup.position.set(0, 0.072, 0.032);
  headGroup.scale.setScalar(headScale);
  bodyGroup.add(headGroup);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.066, 24, 18), coatMat);
  head.scale.set(1.08, 0.96, 1.02);
  headGroup.add(head);

  // Little cute muzzle + tiny nose
  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.028, 14, 12), bellyMat);
  muzzle.position.set(0, -0.014, 0.054);
  muzzle.scale.set(1.15, 0.78, 0.75);
  headGroup.add(muzzle);

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff94c2 }));
  nose.position.set(0, -0.005, 0.072);
  headGroup.add(nose);

  // Rosy glowing cheek blushes
  const cheeks = [];
  for (const side of [-1, 1]) {
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 8), blushMat);
    cheek.scale.set(1.2, 0.65, 0.45);
    cheek.position.set(side * 0.044, -0.016, 0.052);
    headGroup.add(cheek);
    cheeks.push(cheek);
  }

  // Big Expressive Eyes with Iris, Catchlights & Animated Blinking Eyelids
  const eyes = [];
  for (const side of [-1, 1]) {
    const eyePivot = new THREE.Group();
    eyePivot.position.set(side * 0.03, 0.012, 0.056);

    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.0185, 16, 14), eyeDarkMat);
    ball.scale.set(0.95, 1.08, 0.65);
    eyePivot.add(ball);

    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.013, 12, 10), irisMat);
    iris.position.set(0, -0.003, 0.006);
    iris.scale.set(0.9, 0.9, 0.5);
    eyePivot.add(iris);

    // Big glossy Pixar-style catchlight + secondary sparkle
    const spark1 = new THREE.Mesh(new THREE.SphereGeometry(0.0062, 10, 8), eyeWhiteMat);
    spark1.position.set(-0.005 * side, 0.0065, 0.0115);
    eyePivot.add(spark1);
    const spark2 = new THREE.Mesh(new THREE.SphereGeometry(0.0032, 8, 6), eyeWhiteMat);
    spark2.position.set(0.005 * side, -0.005, 0.0115);
    eyePivot.add(spark2);

    // Blinking eyelid cap
    const lid = new THREE.Mesh(
      new THREE.SphereGeometry(0.0205, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.52),
      coatMat
    );
    lid.rotation.x = -Math.PI * 0.52; // Open by default
    eyePivot.add(lid);

    headGroup.add(eyePivot);
    eyes.push({ pivot: eyePivot, lid, iris });
  }

  // DNA-Driven Expressive Ears (fox / floppy / bunny)
  const ears = [];
  const earSc = (dna.earScale || 1.0) * (stageId === "baby" ? 0.86 : stageId === "juvenile" ? 1.06 : 1.18);
  for (const side of [-1, 1]) {
    const earPivot = new THREE.Group();
    if (dna.earStyle === "floppy") {
      earPivot.position.set(side * 0.056, 0.036, 0.002);
      const ear = new THREE.Mesh(new THREE.CapsuleGeometry(0.019, 0.044, 6, 12), coatMat);
      ear.position.set(side * 0.012, -0.026, 0);
      ear.rotation.z = side * 0.35;
      ear.scale.set(0.85, earSc, 0.55);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.017, 10, 8), accentMat);
      tip.position.set(side * 0.02, -0.054 * earSc, 0);
      earPivot.add(ear, tip);
    } else if (dna.earStyle === "bunny") {
      earPivot.position.set(side * 0.028, 0.056, -0.004);
      const ear = new THREE.Mesh(new THREE.CapsuleGeometry(0.016, 0.068, 6, 12), coatMat);
      ear.position.set(0, 0.048 * earSc, 0);
      ear.scale.set(0.95, earSc, 0.52);
      const inner = new THREE.Mesh(new THREE.CapsuleGeometry(0.009, 0.048, 4, 8), accentMat);
      inner.position.set(0, 0.046 * earSc, 0.006);
      inner.scale.set(0.85, earSc, 0.4);
      earPivot.rotation.z = -side * 0.16;
      earPivot.add(ear, inner);
    } else {
      // Fox pointed ears
      earPivot.position.set(side * 0.042, 0.052, 0.0);
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.072 * earSc, 12), coatMat);
      ear.position.set(0, 0.032 * earSc, 0);
      const inner = new THREE.Mesh(new THREE.ConeGeometry(0.015, 0.05 * earSc, 10), accentMat);
      inner.position.set(0, 0.028 * earSc, 0.009);
      earPivot.rotation.z = -side * 0.34;
      earPivot.add(ear, inner);
    }
    headGroup.add(earPivot);
    ears.push({ pivot: earPivot, side, baseRotZ: earPivot.rotation.z });
  }

  // DNA-Driven Expressive Tail (plume / ribbon / lantern)
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.01, -0.066);
  bodyGroup.add(tailPivot);

  const tailSegs = [];
  const tailLen = stageId === "baby" ? 0.78 : stageId === "juvenile" ? 1.05 : 1.25;
  if (dna.tailStyle === "lantern") {
    let parent = tailPivot;
    for (let i = 0; i < 3; i++) {
      const g = new THREE.Group();
      if (i > 0) g.position.set(0, 0.018, -0.032 * tailLen);
      const seg = new THREE.Mesh(new THREE.SphereGeometry(0.016 - i * 0.003, 10, 8), coatMat);
      seg.scale.set(0.85, 0.85, 1.45);
      g.add(seg);
      if (i === 2) {
        const orb = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 10), accentMat);
        orb.position.set(0, 0.01, -0.03);
        g.add(orb);
      }
      parent.add(g);
      tailSegs.push(g);
      parent = g;
    }
  } else if (dna.tailStyle === "ribbon") {
    let parent = tailPivot;
    for (let i = 0; i < 4; i++) {
      const g = new THREE.Group();
      if (i > 0) g.position.set(0, 0.014, -0.028 * tailLen);
      const seg = new THREE.Mesh(new THREE.SphereGeometry(0.022 - i * 0.003, 12, 8), i % 2 === 0 ? coatMat : accentMat);
      seg.scale.set(1.2, 0.55, 1.4);
      g.add(seg);
      parent.add(g);
      tailSegs.push(g);
      parent = g;
    }
  } else {
    // Fluffy plume tail
    let parent = tailPivot;
    for (let i = 0; i < 3; i++) {
      const g = new THREE.Group();
      if (i > 0) g.position.set(0, 0.022, -0.03 * tailLen);
      const r = i === 1 ? 0.034 : i === 2 ? 0.026 : 0.024;
      const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), i === 2 ? accentMat : coatMat);
      puff.scale.set(0.95, 0.95, 1.25);
      g.add(puff);
      parent.add(g);
      tailSegs.push(g);
      parent = g;
    }
  }

  // Adult stage luminous crown halo!
  let crownHalo = null;
  if (stageId === "adult") {
    crownHalo = new THREE.Mesh(
      new THREE.TorusGeometry(0.044, 0.0055, 10, 28).rotateX(Math.PI / 2),
      accentMat
    );
    crownHalo.position.set(0, 0.092, 0);
    headGroup.add(crownHalo);
  }

  // Generous invisible tap hit-sphere so petting/catching in AR feels effortless
  const hit = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.y = 0.1;
  hit.userData.isPet = true;
  root.add(hit);

  let blinkTimer = 2.0 + Math.random() * 2.5;
  let blinkDur = 0;

  return {
    root,
    rigRoot,
    bodyGroup,
    headGroup,
    hit,
    materials: [coatMat, bellyMat, accentMat, blushMat],
    setStageScale(s) {
      rigRoot.scale.setScalar(s);
    },
    setHidingVisual(isHiding) {
      coatMat.transparent = isHiding;
      coatMat.opacity = isHiding ? 0.62 : 1.0;
      aura.material.opacity = isHiding ? 0.14 : 0.34;
    },
    animate(dt, t, { speed = 0, happy = 0, sleepy = false, hiding = false, lookTargetLocal = null }) {
      // 1. Natural blinking
      blinkTimer -= dt;
      if (blinkTimer <= 0) {
        blinkDur = 0.14;
        blinkTimer = 2.4 + Math.random() * 3.4;
      }
      if (blinkDur > 0) blinkDur = Math.max(0, blinkDur - dt);
      const lidClosed = sleepy || happy > 0.35 || blinkDur > 0;
      const targetLidRot = lidClosed ? 0.08 : -Math.PI * 0.54;
      for (const e of eyes) {
        e.lid.rotation.x += (targetLidRot - e.lid.rotation.x) * Math.min(1, dt * 22);
      }

      // 2. Cheek blush glow when happy/petted
      blushMat.opacity = 0.55 + Math.min(0.45, happy * 0.55);

      // 3. Expressive squash-and-stretch hops & idle breathing
      const moving = speed > 0.03;
      let hopY = 0, sx = 1, sy = 1, sz = 1;
      if (hiding) {
        // Tucked down low & peek-shivering
        sy = 0.78 + 0.03 * Math.sin(t * 6);
        sx = 1.14; sz = 1.14;
        hopY = -0.015;
      } else if (happy > 0) {
        const bounce = Math.abs(Math.sin(t * 11));
        hopY = bounce * 0.065;
        sy = 0.88 + bounce * 0.24;
        sx = 1.1 - bounce * 0.12;
        sz = sx;
        bodyGroup.rotation.z = Math.sin(t * 12) * 0.16;
      } else if (moving) {
        const step = Math.abs(Math.sin(t * 10.5));
        hopY = step * 0.045;
        sy = 0.9 + step * 0.2;
        sx = 1.08 - step * 0.09;
        sz = 1.08 - step * 0.09;
        bodyGroup.rotation.z = Math.sin(t * 10.5) * 0.08;
      } else if (sleepy) {
        const br = Math.sin(t * 1.6);
        sy = 0.82 + br * 0.05;
        sx = 1.14 - br * 0.04;
        sz = 1.14 - br * 0.04;
        bodyGroup.rotation.z = 0;
      } else {
        const br = Math.sin(t * 2.6);
        sy = 1.0 + br * 0.045;
        sx = 1.0 - br * 0.025;
        sz = sx;
        bodyGroup.rotation.z *= 0.88;
      }

      bodyGroup.position.y = 0.072 + hopY;
      bodyGroup.scale.set(sx, sy, sz);

      // 4. Paw paddle during hops
      paws.forEach((p, i) => {
        const ph = i < 2 ? 0 : Math.PI;
        p.mesh.position.z = p.baseZ + (moving ? Math.sin(t * 10.5 + ph) * 0.018 : 0);
      });

      // 5. Ear perk & bounce
      for (const e of ears) {
        const twitch = Math.sin(t * (happy > 0 ? 11 : 3.2) + e.side) * (happy > 0 ? 0.22 : 0.06);
        e.pivot.rotation.z = e.baseRotZ + twitch * e.side;
      }

      // 6. Tail wag
      const wagSpeed = happy > 0 ? 12 : moving ? 8.5 : 3.4;
      const wagAmp = happy > 0 ? 0.38 : moving ? 0.26 : 0.16;
      tailSegs.forEach((seg, i) => {
        seg.rotation.y = Math.sin(t * wagSpeed - i * 0.7) * wagAmp;
        seg.rotation.x = Math.cos(t * wagSpeed * 0.5 - i * 0.5) * 0.08;
      });

      // 7. Head look toward user / camera subtly
      if (lookTargetLocal && !sleepy) {
        const yaw = Math.max(-0.55, Math.min(0.55, Math.atan2(lookTargetLocal.x, Math.max(0.15, lookTargetLocal.z)) * 0.6));
        const pitch = Math.max(-0.35, Math.min(0.3, -lookTargetLocal.y * 0.28));
        headGroup.rotation.y += (yaw - headGroup.rotation.y) * Math.min(1, dt * 6);
        headGroup.rotation.x += (pitch - headGroup.rotation.x) * Math.min(1, dt * 6);
      } else {
        headGroup.rotation.y *= 0.92;
        headGroup.rotation.x = sleepy ? 0.25 : headGroup.rotation.x * 0.92;
      }

      if (crownHalo) {
        crownHalo.position.y = 0.092 + Math.sin(t * 3.1) * 0.008;
        crownHalo.rotation.z = t * 0.8;
      }
    },
  };
}
