// Aether Pool AR — True 3D Procedural Bioluminescent Creature Builder & Animator
import * as THREE from "./lib/three.module.min.js";
import { wrapHue, computeTraits } from "./dna.js";

// Shared cached geometries for smooth 60 FPS on mobile GPUs
let GEO = null;
let GLOW_TEX = null;

export function getGlowTexture() {
  if (GLOW_TEX) return GLOW_TEX;
  const c = document.createElement("canvas");
  c.width = 128; c.height = 128;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0.0, "rgba(255,255,255,1.0)");
  g.addColorStop(0.22, "rgba(255,255,255,0.65)");
  g.addColorStop(0.55, "rgba(255,255,255,0.18)");
  g.addColorStop(1.0, "rgba(255,255,255,0.0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  GLOW_TEX = new THREE.CanvasTexture(c);
  GLOW_TEX.colorSpace = THREE.SRGBColorSpace;
  return GLOW_TEX;
}

function initGeometries() {
  if (GEO) return GEO;

  // Sculpted jellyfish bell dome (LatheGeometry)
  const bellPts = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    const ang = t * Math.PI * 0.62;
    const r = Math.sin(ang) * (1.0 + 0.08 * Math.sin(t * Math.PI * 3));
    const y = Math.cos(ang) * 0.85 - 0.12;
    bellPts.push(new THREE.Vector2(Math.max(0.001, r), y));
  }
  const bellGeo = new THREE.LatheGeometry(bellPts, 20);
  bellGeo.rotateX(Math.PI * 0.5); // dome points +Z (forward)

  // Organic tapered trunk pod
  const podPts = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const r = Math.sin(t * Math.PI) * (0.58 + 0.25 * Math.sin(t * Math.PI * 0.7));
    const y = (t - 0.5) * 1.4;
    podPts.push(new THREE.Vector2(Math.max(0.001, r), y));
  }
  const podGeo = new THREE.LatheGeometry(podPts, 14);
  podGeo.rotateX(Math.PI * 0.5);

  // Swept translucent fin wing (Extrude-like thin curved shape)
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0);
  finShape.quadraticCurveTo(0.45, 0.32, 1.05, 0.06);
  finShape.quadraticCurveTo(0.55, -0.36, 0, -0.18);
  finShape.closePath();
  const finGeo = new THREE.ShapeGeometry(finShape, 8);
  finGeo.rotateX(-Math.PI * 0.5);

  // Gossamer sail membrane
  const sailShape = new THREE.Shape();
  sailShape.moveTo(0, 0);
  sailShape.bezierCurveTo(0.25, 0.85, 0.95, 0.95, 1.15, 0.22);
  sailShape.quadraticCurveTo(0.55, -0.1, 0, 0);
  const sailGeo = new THREE.ShapeGeometry(sailShape, 10);

  // Iridescent shell dome
  const shellGeo = new THREE.SphereGeometry(0.68, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58);
  shellGeo.scale(0.95, 0.62, 1.25);

  // Tail fluke
  const flukeShape = new THREE.Shape();
  flukeShape.moveTo(0, 0);
  flukeShape.quadraticCurveTo(0.25, 0.42, 0.65, 0.58);
  flukeShape.quadraticCurveTo(0.32, 0.05, 0.25, 0);
  flukeShape.quadraticCurveTo(0.32, -0.05, 0.65, -0.58);
  flukeShape.quadraticCurveTo(0.25, -0.42, 0, 0);
  const flukeGeo = new THREE.ShapeGeometry(flukeShape, 6);
  flukeGeo.rotateY(Math.PI * 0.5);

  // Curved jaw mandible
  const jawGeo = new THREE.ConeGeometry(0.16, 0.72, 7);
  jawGeo.rotateX(Math.PI * 0.5);
  jawGeo.translate(0, 0, 0.34);

  // Sharp crystalline spike
  const spikeGeo = new THREE.ConeGeometry(0.11, 0.68, 6);
  spikeGeo.translate(0, 0.34, 0);

  // Segment cylinder for tentacles, legs, tails
  const segGeo = new THREE.CylinderGeometry(0.085, 0.125, 0.42, 8);
  segGeo.rotateX(Math.PI * 0.5);
  segGeo.translate(0, 0, -0.21);

  const limbGeo = new THREE.CylinderGeometry(0.065, 0.095, 0.42, 7);
  limbGeo.translate(0, -0.21, 0);

  const orbGeo = new THREE.SphereGeometry(0.18, 10, 8);
  const eyeBallGeo = new THREE.SphereGeometry(0.16, 10, 8);
  const pupilGeo = new THREE.SphereGeometry(0.09, 8, 6);
  const ribRingGeo = new THREE.TorusGeometry(0.46, 0.045, 6, 16);

  GEO = {
    bellGeo, podGeo, finGeo, sailGeo, shellGeo, flukeGeo,
    jawGeo, spikeGeo, segGeo, limbGeo, orbGeo, eyeBallGeo, pupilGeo, ribRingGeo,
  };
  return GEO;
}

function hslColor(h, s, l) {
  const c = new THREE.Color();
  c.setHSL(wrapHue(h) / 360, s, l);
  return c;
}

/**
 * Builds a complete, animated 3D creature Group from a Genesis Pool v2 genome.
 * Real-world scale is applied so creatures measure ~5–38 cm in AR.
 */
export function buildCreature3D(genome, creatureId = 0) {
  const geo = initGeometries();
  const traits = computeTraits(genome);
  const root = new THREE.Group();
  root.userData.creatureId = creatureId;

  const glow = genome.glow ?? 0.8;
  const primaryCol = hslColor(genome.hue, 0.85, 0.26);
  const primaryEmissive = hslColor(genome.hue, 1.0, 0.46);
  const accentCol = hslColor(genome.hue2, 0.9, 0.36);
  const accentEmissive = hslColor(genome.hue2, 1.0, 0.52);

  // Deep translucent bioluminescent flesh (high contrast for dim rooms)
  const bodyMat = new THREE.MeshStandardMaterial({
    color: primaryCol,
    emissive: primaryEmissive,
    emissiveIntensity: 0.48 + glow * 0.38,
    roughness: 0.2,
    metalness: 0.16,
    transparent: true,
    opacity: 0.84,
  });

  // Gossamer glowing translucent membrane for bells, fins, sails, fans
  const membraneMat = new THREE.MeshStandardMaterial({
    color: accentCol,
    emissive: accentEmissive,
    emissiveIntensity: 0.58 + glow * 0.45,
    roughness: 0.16,
    metalness: 0.1,
    transparent: true,
    opacity: 0.54,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  // Iridescent dark-obsidian armoured shell with glowing rim
  const shellMat = new THREE.MeshStandardMaterial({
    color: hslColor(genome.hue - 20, 0.65, 0.18),
    emissive: hslColor(genome.hue + 15, 0.95, 0.34),
    emissiveIntensity: 0.36 + glow * 0.25,
    roughness: 0.18,
    metalness: 0.65,
  });

  // Bright bioluminescent core / lure / nodes material
  const coreMat = new THREE.MeshBasicMaterial({
    color: hslColor(genome.hue2, 1.0, 0.78),
    transparent: true,
    opacity: 0.95,
  });

  const darkEyeMat = new THREE.MeshBasicMaterial({ color: 0x050811 });
  const whiteEyeMat = new THREE.MeshBasicMaterial({
    color: hslColor(genome.hue2 + 30, 0.8, 0.88),
  });

  // Animation registry for this creature
  const anims = {
    bells: [],
    fins: [],
    tails: [],
    tentacles: [],
    legs: [],
    jaws: [],
    lures: [],
    sails: [],
    fans: [],
    cilia: [],
    bodyNodes: [],
    halo: null,
  };

  // Scale unit model (~1.6 units long) to real-world AR meters (0.055m - 0.38m)
  const modelGroup = new THREE.Group();
  const unitScale = traits.sizeMeters * 0.28;
  modelGroup.scale.setScalar(unitScale);
  root.add(modelGroup);

  // Soft additive bloom halo around the creature
  const haloMat = new THREE.SpriteMaterial({
    map: getGlowTexture(),
    color: primaryEmissive,
    transparent: true,
    opacity: 0.22 + glow * 0.16,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const halo = new THREE.Sprite(haloMat);
  halo.scale.set(1.9, 1.9, 1);
  modelGroup.add(halo);
  anims.halo = halo;

  const rootPart = genome.parts[0] || { t: "trunk", sz: 1, seg: 3, ph: 0 };
  const isRadial = genome.sym === "radial";
  const radCount = isRadial ? Math.max(3, Math.min(7, genome.rad || 5)) : 1;

  // 1) Build Root Core (trunk or bell)
  let bodyLength = 1.0;
  if (rootPart.t === "bell") {
    const bellGroup = new THREE.Group();
    const bellMesh = new THREE.Mesh(geo.bellGeo, membraneMat);
    bellMesh.scale.setScalar(rootPart.sz * 0.82);
    bellGroup.add(bellMesh);

    // Glowing inner core organ inside bell
    const core = new THREE.Mesh(geo.orbGeo, coreMat);
    core.scale.setScalar(rootPart.sz * 1.45);
    bellGroup.add(core);

    // Glowing radial rib rings
    const rim = new THREE.Mesh(geo.ribRingGeo, coreMat);
    rim.scale.setScalar(rootPart.sz * 1.65);
    rim.position.z = -0.18 * rootPart.sz;
    bellGroup.add(rim);

    modelGroup.add(bellGroup);
    anims.bells.push({ obj: bellGroup, ph: rootPart.ph || 0, base: 1 });
    bodyLength = rootPart.sz * 1.1;
  } else {
    // Segmented organic trunk with glowing bioluminescent ribs
    const segs = Math.max(2, Math.min(4, rootPart.seg || 3));
    const segLen = 0.55 * rootPart.sz;
    bodyLength = segs * segLen;
    for (let s = 0; s < segs; s++) {
      const f = s / Math.max(1, segs - 1);
      const taper = 1.0 - Math.abs(f - 0.35) * 0.55;
      const segGroup = new THREE.Group();
      segGroup.position.z = (0.45 - f) * bodyLength;

      const pod = new THREE.Mesh(geo.podGeo, bodyMat);
      pod.scale.set(rootPart.sz * 0.62 * taper, rootPart.sz * 0.54 * taper, rootPart.sz * 0.58);
      segGroup.add(pod);

      // Glowing dorsal bioluminescent rib ring
      const rib = new THREE.Mesh(geo.ribRingGeo, coreMat);
      rib.scale.setScalar(rootPart.sz * 0.68 * taper);
      segGroup.add(rib);

      modelGroup.add(segGroup);
      anims.bodyNodes.push({ obj: segGroup, idx: s, baseZ: segGroup.position.z });
    }
  }

  // Helper to attach one instance of a part at (side, radialAngle)
  const attachPart = (p, side, radAng) => {
    const partCol = hslColor(genome.hue + (p.hueOff || 0), 0.94, 0.58);
    const zAnchor = (p.j - 0.5) * bodyLength * 0.95;
    const radialOffset = isRadial ? 0.36 * rootPart.sz : 0.28 * rootPart.sz;

    const mount = new THREE.Group();
    if (isRadial) {
      mount.position.set(Math.cos(radAng) * radialOffset, Math.sin(radAng) * radialOffset, zAnchor * 0.45);
      mount.rotation.z = radAng;
    } else {
      mount.position.set(side * radialOffset, 0, zAnchor);
    }

    const sz = p.sz * 0.72;

    switch (p.t) {
      case "fin": {
        const fin = new THREE.Mesh(geo.finGeo, membraneMat);
        fin.scale.set(sz * (side < 0 ? -1 : 1), sz, sz * 0.9);
        mount.add(fin);
        anims.fins.push({ obj: fin, side, ph: p.ph || 0 });
        break;
      }
      case "tail": {
        const chain = [];
        let parent = mount;
        mount.position.set(0, 0, -bodyLength * 0.52);
        const segs = Math.max(2, Math.min(4, p.seg || 3));
        for (let s = 0; s < segs; s++) {
          const g = new THREE.Group();
          if (s > 0) g.position.z = -0.34 * sz;
          const m = new THREE.Mesh(geo.segGeo, bodyMat);
          const sc = sz * (1 - s * 0.18);
          m.scale.set(sc, sc, sc);
          g.add(m);
          if (s === segs - 1) {
            const fluke = new THREE.Mesh(geo.flukeGeo, membraneMat);
            fluke.position.z = -0.36 * sc;
            fluke.scale.setScalar(sz * 1.05);
            g.add(fluke);
          }
          parent.add(g);
          chain.push(g);
          parent = g;
        }
        anims.tails.push({ chain, ph: p.ph || 0 });
        break;
      }
      case "tentacle": {
        const chain = [];
        let parent = mount;
        if (!isRadial) {
          mount.position.set(side * 0.18 * rootPart.sz, -0.1 * rootPart.sz, -bodyLength * 0.35);
        }
        const segs = Math.max(2, Math.min(4, p.seg || 3));
        for (let s = 0; s < segs; s++) {
          const g = new THREE.Group();
          if (s > 0) g.position.z = -0.36 * sz;
          const m = new THREE.Mesh(geo.segGeo, membraneMat);
          const sc = sz * (0.75 - s * 0.14);
          m.scale.set(sc, sc, sz * 0.95);
          g.add(m);
          // Bioluminescent bead node along tentacle
          const bead = new THREE.Mesh(geo.orbGeo, coreMat);
          bead.position.z = -0.32 * sz;
          bead.scale.setScalar(sc * 0.42);
          g.add(bead);
          parent.add(g);
          chain.push(g);
          parent = g;
        }
        anims.tentacles.push({ chain, ph: (p.ph || 0) + radAng + side });
        break;
      }
      case "leg": {
        const upper = new THREE.Group();
        const m1 = new THREE.Mesh(geo.limbGeo, shellMat);
        m1.scale.setScalar(sz * 0.9);
        upper.rotation.z = side * 0.65;
        upper.add(m1);

        const lower = new THREE.Group();
        lower.position.y = -0.38 * sz;
        const m2 = new THREE.Mesh(geo.limbGeo, bodyMat);
        m2.scale.set(sz * 0.68, sz * 0.95, sz * 0.68);
        lower.rotation.z = -side * 0.45;
        lower.add(m2);
        upper.add(lower);

        mount.add(upper);
        anims.legs.push({ upper, lower, side, ph: (p.ph || 0) + zAnchor * 3 });
        break;
      }
      case "shell": {
        mount.position.set(0, 0.14 * rootPart.sz, zAnchor * 0.35);
        const shell = new THREE.Mesh(geo.shellGeo, shellMat);
        shell.scale.set(sz * 1.05, sz * 0.9, sz * 1.15);
        mount.add(shell);
        break;
      }
      case "spike": {
        const sp = new THREE.Mesh(geo.spikeGeo, coreMat);
        sp.scale.setScalar(sz * 0.85);
        sp.rotation.z = -side * 0.72;
        sp.rotation.x = -0.35;
        mount.add(sp);
        break;
      }
      case "jaw": {
        mount.position.set(side * 0.16 * rootPart.sz, -0.04, bodyLength * 0.48);
        const jaw = new THREE.Mesh(geo.jawGeo, shellMat);
        jaw.scale.setScalar(sz * 0.82);
        jaw.rotation.y = -side * 0.25;
        mount.add(jaw);
        anims.jaws.push({ obj: jaw, side, ph: p.ph || 0 });
        break;
      }
      case "lure": {
        mount.position.set(0, 0.24 * rootPart.sz, bodyLength * 0.38);
        const stalk = new THREE.Group();
        const rod = new THREE.Mesh(geo.segGeo, bodyMat);
        rod.rotation.x = -Math.PI * 0.65;
        rod.scale.set(sz * 0.35, sz * 0.35, sz * 1.35);
        stalk.add(rod);

        const bulb = new THREE.Mesh(geo.orbGeo, coreMat);
        bulb.position.set(0, 0.32 * sz, 0.56 * sz);
        bulb.scale.setScalar(sz * 0.9);
        stalk.add(bulb);

        const lureHalo = new THREE.Sprite(new THREE.SpriteMaterial({
          map: getGlowTexture(),
          color: partCol,
          transparent: true,
          opacity: 0.92,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }));
        lureHalo.position.copy(bulb.position);
        lureHalo.scale.setScalar(sz * 1.45);
        stalk.add(lureHalo);

        mount.add(stalk);
        anims.lures.push({ stalk, halo: lureHalo, ph: p.ph || 0, baseScale: sz * 1.45 });
        break;
      }
      case "eye": {
        if (!isRadial) {
          mount.position.set(side * 0.24 * rootPart.sz, 0.14 * rootPart.sz, bodyLength * 0.4);
        }
        const eye = new THREE.Mesh(geo.eyeBallGeo, whiteEyeMat);
        eye.scale.setScalar(sz * 0.88);
        const pupil = new THREE.Mesh(geo.pupilGeo, darkEyeMat);
        pupil.position.z = 0.11;
        eye.add(pupil);
        mount.add(eye);
        break;
      }
      case "sail": {
        mount.position.set(0, 0.22 * rootPart.sz, zAnchor * 0.35);
        const sail = new THREE.Mesh(geo.sailGeo, membraneMat);
        sail.scale.set(sz * 0.95, sz * 1.1, sz);
        sail.rotation.y = Math.PI * 0.5;
        mount.add(sail);
        anims.sails.push({ obj: sail, ph: p.ph || 0 });
        break;
      }
      case "fan": {
        const fanGroup = new THREE.Group();
        for (let k = -2; k <= 2; k++) {
          const plume = new THREE.Mesh(geo.finGeo, membraneMat);
          plume.scale.set(sz * 0.72, sz * 0.5, sz * 0.32);
          plume.rotation.y = k * 0.34;
          plume.rotation.z = k * 0.18;
          fanGroup.add(plume);
        }
        mount.add(fanGroup);
        anims.fans.push({ obj: fanGroup, side, ph: p.ph || 0 });
        break;
      }
      case "cilia": {
        const ciliaGroup = new THREE.Group();
        for (let k = 0; k < 4; k++) {
          const strand = new THREE.Mesh(geo.spikeGeo, membraneMat);
          strand.scale.set(sz * 0.28, sz * 0.7, sz * 0.28);
          strand.position.z = (k - 1.5) * 0.16 * sz;
          strand.rotation.z = -side * 1.25;
          ciliaGroup.add(strand);
        }
        mount.add(ciliaGroup);
        anims.cilia.push({ obj: ciliaGroup, side, ph: p.ph || 0 });
        break;
      }
      case "bell": {
        const b = new THREE.Mesh(geo.bellGeo, membraneMat);
        b.scale.setScalar(sz * 0.62);
        mount.add(b);
        anims.bells.push({ obj: b, ph: p.ph || 0, base: sz * 0.62 });
        break;
      }
      default: break;
    }

    modelGroup.add(mount);
  };

  // 2) Attach all secondary parts with symmetry
  for (let i = 1; i < genome.parts.length; i++) {
    const p = genome.parts[i];
    if (isRadial && p.t !== "shell" && p.t !== "lure" && p.t !== "tail") {
      for (let k = 0; k < radCount; k++) {
        attachPart(p, 1, (k / radCount) * Math.PI * 2);
      }
    } else if (genome.sym === "bilateral" && p.mir && p.t !== "tail" && p.t !== "shell" && p.t !== "sail" && p.t !== "lure") {
      attachPart(p, 1, 0);
      attachPart(p, -1, 0);
    } else {
      attachPart(p, p.ang >= 0 ? 1 : -1, 0);
    }
  }

  // Invisible hit-sphere for easy finger tapping in AR
  const hitGeo = new THREE.SphereGeometry(Math.max(0.11, traits.sizeMeters * 0.85), 8, 6);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const hitMesh = new THREE.Mesh(hitGeo, hitMat);
  hitMesh.userData.creatureId = creatureId;
  root.add(hitMesh);

  // Selection ring (shown when creature is inspected)
  const selRing = new THREE.Mesh(
    new THREE.RingGeometry(traits.sizeMeters * 0.72, traits.sizeMeters * 0.86, 28),
    new THREE.MeshBasicMaterial({
      color: 0x7ef9ff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  selRing.visible = false;
  root.add(selRing);

  return {
    root,
    hitMesh,
    selRing,
    anims,
    traits,
    materials: [bodyMat, membraneMat, shellMat, coreMat, haloMat],
    dispose() {
      hitGeo.dispose();
      hitMat.dispose();
      selRing.geometry.dispose();
      selRing.material.dispose();
      for (const m of this.materials) m.dispose();
    },
  };
}

/**
 * Animates all procedural body parts smoothly each frame.
 */
export function animateCreature3D(rig, time, speedNorm = 0.5, feeding = 0) {
  const { anims } = rig;
  const freq = 2.6 + speedNorm * 4.5;

  // Trunk S-curve undulation
  for (let i = 0; i < anims.bodyNodes.length; i++) {
    const n = anims.bodyNodes[i];
    n.obj.position.x = Math.sin(time * freq - n.idx * 0.9) * 0.08 * (0.5 + speedNorm);
    n.obj.rotation.y = Math.cos(time * freq - n.idx * 0.9) * 0.14 * (0.5 + speedNorm);
  }

  // Jellyfish bell rhythmic jet-pulse
  for (const b of anims.bells) {
    const p = Math.sin(time * 2.8 + b.ph);
    const sx = b.base * (1.0 + p * 0.14);
    const sz = b.base * (1.0 - p * 0.12);
    b.obj.scale.set(sx, sx, sz);
  }

  // Swept fins flapping
  for (const f of anims.fins) {
    f.obj.rotation.z = Math.sin(time * (freq + 0.8) + f.ph) * 0.48 * f.side;
    f.obj.rotation.y = Math.cos(time * freq + f.ph) * 0.18 * f.side;
  }

  // Multi-segment tail traveling wave
  for (const t of anims.tails) {
    for (let i = 0; i < t.chain.length; i++) {
      t.chain[i].rotation.y = Math.sin(time * (freq + 1.2) - i * 0.85 + t.ph) * (0.28 + i * 0.08);
    }
  }

  // Trailing tentacles fluid wave
  for (const t of anims.tentacles) {
    for (let i = 0; i < t.chain.length; i++) {
      t.chain[i].rotation.x = Math.sin(time * 2.4 - i * 0.75 + t.ph) * 0.24;
      t.chain[i].rotation.y = Math.cos(time * 2.0 - i * 0.85 + t.ph) * 0.26;
    }
  }

  // Walker legs gait cycle
  for (const l of anims.legs) {
    const step = Math.sin(time * (freq + 1.5) + l.ph);
    l.upper.rotation.x = step * 0.42;
    l.lower.rotation.x = Math.max(0, -step) * 0.45;
  }

  // Snapping jaws
  for (const j of anims.jaws) {
    const snap = feeding > 0 ? Math.abs(Math.sin(time * 12)) * 0.45 : Math.sin(time * 2.2 + j.ph) * 0.08;
    j.obj.rotation.y = -j.side * (0.18 + snap);
  }

  // Glowing angler lure sway + pulse
  for (const l of anims.lures) {
    l.stalk.rotation.z = Math.sin(time * 2.1 + l.ph) * 0.22;
    const pulse = 0.85 + 0.35 * Math.sin(time * 4.2 + l.ph);
    l.halo.scale.setScalar(l.baseScale * pulse);
  }

  // Billowing sails
  for (const s of anims.sails) {
    s.obj.rotation.z = Math.sin(time * 1.9 + s.ph) * 0.16;
  }

  // Swaying filter fans
  for (const f of anims.fans) {
    f.obj.rotation.y = Math.sin(time * 2.4 + f.ph) * 0.24 * f.side;
  }

  // Shimmering cilia
  for (const c of anims.cilia) {
    c.obj.rotation.x = Math.sin(time * 7.5 + c.ph) * 0.22;
  }

  // Subtle bioluminescent breathing on halo
  if (anims.halo) {
    const b = 1.75 + 0.25 * Math.sin(time * 2.5);
    anims.halo.scale.set(b, b, 1);
  }
}
