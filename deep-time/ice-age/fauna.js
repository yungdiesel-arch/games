import * as THREE from "../lib/three.module.min.js";

function createShaggyFurTexture(baseHex, darkHex, hiHex) {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 256;
  const ctx = c.getContext("2d");
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4200; i++) {
    const x = (i * 73) % 256;
    const y = (i * 197 + (i % 17) * 13) % 256;
    ctx.strokeStyle = i % 3 === 0 ? darkHex : (i % 5 === 0 ? hiHex : baseHex);
    ctx.lineWidth = 1.2 + (i % 3) * 0.5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + ((i % 5) - 2) * 1.2, y + 7 + (i % 7));
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildColumbianMammoth(furMat, darkFurMat, ivoryMat, scale = 1.0) {
  const root = new THREE.Group();
  root.scale.setScalar(scale);

  // Sculpted ribcage + muscular sloped rump + shoulder hump
  const torso = new THREE.Mesh(new THREE.SphereGeometry(1.52, 22, 16), furMat);
  torso.scale.set(1.42, 1.04, 0.92);
  torso.position.set(0, 2.55, 0);
  torso.castShadow = true; torso.receiveShadow = true;
  root.add(torso);

  const shoulder = new THREE.Mesh(new THREE.SphereGeometry(1.22, 18, 14), furMat);
  shoulder.scale.set(1.05, 1.22, 0.94);
  shoulder.position.set(1.02, 3.05, 0);
  shoulder.castShadow = true;
  root.add(shoulder);

  const rump = new THREE.Mesh(new THREE.SphereGeometry(1.18, 18, 14), furMat);
  rump.scale.set(1.15, 0.95, 0.88);
  rump.position.set(-1.28, 2.25, 0);
  rump.castShadow = true;
  root.add(rump);

  // Soft rounded shaggy underbelly coat (no jagged triangles!)
  const belly = new THREE.Mesh(new THREE.SphereGeometry(1.38, 18, 12), darkFurMat);
  belly.scale.set(1.32, 0.56, 0.82);
  belly.position.set(0.05, 1.72, 0);
  belly.castShadow = true;
  root.add(belly);

  // Head + Iconic High Domed Mammoth Cranium
  const head = new THREE.Group();
  head.position.set(2.02, 2.95, 0);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.84, 18, 14), furMat);
  skull.scale.set(1.02, 1.12, 0.88);
  skull.castShadow = true;
  head.add(skull);

  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.60, 16, 12), furMat);
  dome.position.set(-0.04, 0.72, 0);
  dome.scale.set(0.95, 1.15, 0.84);
  dome.castShadow = true;
  head.add(dome);

  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), darkFurMat);
    ear.scale.set(0.24, 1.18, 0.86);
    ear.position.set(-0.44, 0.08, s * 0.72);
    head.add(ear);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), new THREE.MeshStandardMaterial({ color: 0x110d0a, roughness: 0.2 }));
    eye.position.set(0.46, 0.14, s * 0.62);
    head.add(eye);
  }

  // Sweeping Curved Columbian Mammoth Ivory Tusks
  for (const s of [-1, 1]) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.48, -0.26, s * 0.34),
      new THREE.Vector3(1.52, -0.78, s * 0.66),
      new THREE.Vector3(2.42, -0.44, s * 0.90),
      new THREE.Vector3(2.85,  0.52, s * 0.64),
      new THREE.Vector3(2.58,  1.24, s * 0.28),
    ]);
    const tGeo = new THREE.TubeGeometry(curve, 24, 0.135, 10, false);
    const pos = tGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const frac = Math.min(1, Math.floor(i / 11) / 24);
      const cPt = curve.getPoint(frac);
      const taper = 1.0 - frac * 0.84;
      pos.setXYZ(
        i,
        cPt.x + (pos.getX(i) - cPt.x) * taper,
        cPt.y + (pos.getY(i) - cPt.y) * taper,
        cPt.z + (pos.getZ(i) - cPt.z) * taper
      );
    }
    tGeo.computeVertexNormals();
    const tusk = new THREE.Mesh(tGeo, ivoryMat);
    tusk.castShadow = true;
    head.add(tusk);
  }

  // Multi-Segment Animated Trunk
  const trunkSegs = [];
  let prev = head;
  for (let i = 0; i < 5; i++) {
    const pivot = new THREE.Group();
    pivot.position.set(i === 0 ? 0.72 : 0, i === 0 ? -0.24 : -0.44, 0);
    const rTop = 0.27 - i * 0.036;
    const rBot = 0.23 - i * 0.034;
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, 0.50, 10), furMat);
    seg.position.y = -0.23;
    seg.castShadow = true;
    pivot.add(seg);
    prev.add(pivot);
    trunkSegs.push(pivot);
    prev = pivot;
  }
  root.add(head);

  // 4 Articulated Pillar Legs
  const legs = [];
  const legPos = [
    [ 1.06, 1.85,  0.64], [ 1.06, 1.85, -0.64],
    [-1.12, 1.78,  0.62], [-1.12, 1.78, -0.62],
  ];
  for (let i = 0; i < 4; i++) {
    const hip = new THREE.Group();
    hip.position.set(...legPos[i]);
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.34, 1.15, 12), furMat);
    upper.position.y = -0.52; upper.castShadow = true;
    hip.add(upper);
    const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.92, 12), darkFurMat);
    lower.position.y = -1.42; lower.castShadow = true;
    hip.add(lower);
    root.add(hip);
    legs.push(hip);
  }

  const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.04, 0.95, 6), darkFurMat);
  tail.position.set(-2.35, 1.98, 0);
  tail.rotation.z = -0.35;
  root.add(tail);

  return { root, head, legs, trunkSegs };
}

function buildBison(furMat, darkMat, hornMat) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.95, 14, 12), furMat);
  body.scale.set(1.45, 0.95, 0.78); body.position.set(0, 1.48, 0); body.castShadow = true;
  g.add(body);
  const hump = new THREE.Mesh(new THREE.SphereGeometry(0.82, 12, 10), darkMat);
  hump.scale.set(1.0, 1.18, 0.88); hump.position.set(0.65, 1.85, 0); hump.castShadow = true;
  g.add(hump);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.46, 12, 10), darkMat);
  head.position.set(1.38, 1.45, 0); head.castShadow = true;
  g.add(head);
  for (const s of [-1, 1]) {
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.65, 6), hornMat);
    horn.position.set(1.35, 1.78, s * 0.44);
    horn.rotation.x = s * 0.95; horn.rotation.z = -0.3;
    g.add(horn);
  }
  const legs = [];
  for (const [lx, lz] of [[0.7, 0.36], [0.7, -0.36], [-0.75, 0.34], [-0.75, -0.34]]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.11, 1.15, 8), darkMat);
    leg.position.set(lx, 0.58, lz); leg.castShadow = true;
    g.add(leg); legs.push(leg);
  }
  return { root: g, legs };
}

function buildGiantSloth(furMat, darkMat) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(1.05, 14, 12), furMat);
  body.scale.set(0.95, 1.45, 0.85); body.position.set(0, 1.85, 0); body.castShadow = true;
  g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.44, 12, 10), furMat);
  head.scale.set(1.2, 0.9, 0.85); head.position.set(0.28, 3.25, 0); head.castShadow = true;
  g.add(head);
  for (const s of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.16, 1.45, 8), darkMat);
    arm.position.set(0.58, 2.35, s * 0.72); arm.rotation.z = 0.65; arm.castShadow = true;
    g.add(arm);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.24, 1.1, 8), darkMat);
    leg.position.set(-0.1, 0.55, s * 0.55); leg.castShadow = true;
    g.add(leg);
  }
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.36, 1.4, 8), furMat);
  tail.position.set(-0.78, 0.65, 0); tail.rotation.z = 0.75;
  g.add(tail);
  return { root: g };
}

function buildDireWolf(wolfMat, darkMat) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.30, 0.82, 8, 12), wolfMat);
  body.rotation.z = Math.PI / 2; body.position.set(0, 0.86, 0); body.castShadow = true;
  g.add(body);
  const ruff = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 8), darkMat);
  ruff.position.set(0.42, 0.94, 0); ruff.castShadow = true;
  g.add(ruff);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), wolfMat);
  head.scale.set(1.25, 0.92, 0.88); head.position.set(0.76, 1.06, 0); head.castShadow = true;
  g.add(head);
  const snout = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.34, 8), darkMat);
  snout.rotation.z = -Math.PI / 2; snout.position.set(1.06, 1.01, 0);
  g.add(snout);
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.22, 5), darkMat);
    ear.position.set(0.68, 1.32, s * 0.14);
    g.add(ear);
  }
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.68, 6), darkMat);
  tail.position.set(-0.74, 0.88, 0); tail.rotation.z = 0.78;
  g.add(tail);
  const legs = [];
  for (const [lx, lz] of [[0.38, 0.18], [0.38, -0.18], [-0.42, 0.18], [-0.42, -0.18]]) {
    const l = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.055, 0.76, 6), wolfMat);
    l.position.set(lx, 0.38, lz); l.castShadow = true;
    g.add(l); legs.push(l);
  }
  return { root: g, legs };
}

function buildCondor() {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x1e1d20, roughness: 0.8 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.55, 6, 8), mat);
  body.rotation.z = Math.PI / 2; g.add(body);
  const wings = [];
  for (const s of [-1, 1]) {
    const pivot = new THREE.Group();
    const w = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.04, 1.95), mat);
    w.position.z = s * 0.98;
    pivot.add(w); g.add(pivot); wings.push({ pivot, s });
  }
  return { root: g, wings };
}

export function createIceAgeFauna(scene, getHeightAt, heroOrigin) {
  const furTex = createShaggyFurTexture("#6e4427", "#3b2212", "#9e683e");
  const furMat = new THREE.MeshStandardMaterial({ map: furTex, roughness: 0.90, metalness: 0.02 });
  const darkFurMat = new THREE.MeshStandardMaterial({ map: furTex, color: 0x5c3a22, roughness: 0.94 });
  const ivoryMat = new THREE.MeshStandardMaterial({ color: 0xf4ebd6, roughness: 0.34, metalness: 0.06 });
  const bisonMat = new THREE.MeshStandardMaterial({ map: furTex, color: 0x4c3220, roughness: 0.92 });
  const slothMat = new THREE.MeshStandardMaterial({ map: furTex, color: 0x7c6750, roughness: 0.94 });
  const wolfTex = createShaggyFurTexture("#6e6a62", "#3a3834", "#a8a296");
  const wolfMat = new THREE.MeshStandardMaterial({ map: wolfTex, roughness: 0.90 });
  const wolfDark = new THREE.MeshStandardMaterial({ map: wolfTex, color: 0x45423c, roughness: 0.92 });

  const animals = [];

  // 7 Columbian Mammoths — bull facing SW toward golden-hour sun so face/tusks are gloriously lit!
  const mammothSpots = [
    { dx:  6, dz: -10, s: 1.15, dir: 2.35 }, // Hero bull mammoth!
    { dx: 15, dz: -16, s: 1.02, dir: 2.10 },
    { dx: -1, dz: -18, s: 0.94, dir: 2.45 },
    { dx: 12, dz:  -4, s: 0.66, dir: 2.25 }, // Calf
    { dx: 24, dz: -24, s: 1.06, dir: 1.95 },
    { dx: 31, dz: -13, s: 0.96, dir: 2.30 },
    { dx: -10, dz: -26, s: 1.04, dir: 2.15 },
  ];
  mammothSpots.forEach((sp, i) => {
    const m = buildColumbianMammoth(furMat, darkFurMat, ivoryMat, sp.s);
    const x = heroOrigin.x + sp.dx, z = heroOrigin.z + sp.dz;
    m.root.position.set(x, getHeightAt(x, z), z);
    m.root.rotation.y = -sp.dir;
    scene.add(m.root);
    animals.push({ kind: "mammoth", ...m, x, z, dir: sp.dir, speed: 0.55 + (i % 3) * 0.14, phase: i * 1.4, hero: i === 0 });
  });

  // 8 Ancient Bison
  for (let i = 0; i < 8; i++) {
    const b = buildBison(bisonMat, darkFurMat, ivoryMat);
    const x = heroOrigin.x + 30 + (i % 4) * 5.2, z = heroOrigin.z - 32 + Math.floor(i / 4) * 6.5;
    b.root.position.set(x, getHeightAt(x, z), z);
    b.root.rotation.y = -1.8;
    scene.add(b.root);
    animals.push({ kind: "bison", ...b, x, z, dir: 1.8 + (i % 3) * 0.2, speed: 0.72, phase: i * 0.9 });
  }

  // 3 Giant Ground Sloths
  for (let i = 0; i < 3; i++) {
    const sl = buildGiantSloth(slothMat, darkFurMat);
    const x = heroOrigin.x - 18 - i * 8, z = heroOrigin.z - 12 - i * 5;
    sl.root.position.set(x, getHeightAt(x, z), z);
    sl.root.rotation.y = 0.6 + i * 0.8;
    scene.add(sl.root);
    animals.push({ kind: "sloth", ...sl, x, z, phase: i * 2.1 });
  }

  // 4 Dire Wolves
  for (let i = 0; i < 4; i++) {
    const w = buildDireWolf(wolfMat, wolfDark);
    const x = heroOrigin.x - 24 + i * 4.5, z = heroOrigin.z + 18 + (i % 2) * 4;
    w.root.position.set(x, getHeightAt(x, z), z);
    scene.add(w.root);
    animals.push({ kind: "wolf", ...w, x, z, dir: 0.35 + i * 0.2, speed: 1.35, phase: i * 1.1 });
  }

  // 5 Soaring Condors
  const condors = [];
  for (let i = 0; i < 5; i++) {
    const c = buildCondor();
    scene.add(c.root);
    condors.push({ ...c, r: 22 + i * 11, h: 20 + i * 4.5, spd: 0.20 + i * 0.03, ph: i * 1.3 });
  }

  function update(t, dt) {
    for (const a of animals) {
      if (a.kind === "mammoth" || a.kind === "bison" || a.kind === "wolf") {
        a.dir += Math.sin(t * 0.25 + a.phase) * 0.07 * dt;
        a.x += Math.cos(a.dir) * a.speed * dt;
        a.z += Math.sin(a.dir) * a.speed * dt;
        const dx = a.x - heroOrigin.x, dz = a.z - heroOrigin.z;
        if (dx * dx + dz * dz > 75 * 75) a.dir = Math.atan2(-dz, -dx);
        a.root.position.set(a.x, getHeightAt(a.x, a.z), a.z);
        a.root.rotation.y = -a.dir;

        const stride = t * (a.kind === "wolf" ? 6.5 : 2.3) + a.phase;
        a.legs[0].rotation.z =  Math.sin(stride) * 0.26;
        a.legs[1].rotation.z = -Math.sin(stride) * 0.26;
        a.legs[2].rotation.z = -Math.sin(stride) * 0.26;
        a.legs[3].rotation.z =  Math.sin(stride) * 0.26;

        if (a.kind === "mammoth") {
          a.head.rotation.z = Math.sin(t * 0.9 + a.phase) * 0.05;
          a.trunkSegs.forEach((seg, idx) => {
            seg.rotation.z = 0.12 + Math.sin(t * 1.45 + a.phase + idx * 0.42) * (0.14 + idx * 0.03);
          });
        }
      } else if (a.kind === "sloth") {
        a.root.rotation.z = Math.sin(t * 0.65 + a.phase) * 0.04;
      }
    }

    for (const c of condors) {
      const ang = t * c.spd + c.ph;
      const cx = heroOrigin.x + Math.cos(ang) * c.r;
      const cz = heroOrigin.z + Math.sin(ang) * c.r;
      c.root.position.set(cx, heroOrigin.y + c.h + Math.sin(t * 0.7 + c.ph) * 2.0, cz);
      c.root.rotation.y = -ang - Math.PI / 2;
      c.root.rotation.x = 0.16;
      const flap = Math.sin(t * 3.0 + c.ph) * 0.14;
      c.wings.forEach((w) => { w.pivot.rotation.x = w.s * flap; });
    }
  }

  return { animals, heroMammoth: animals[0], update };
}
