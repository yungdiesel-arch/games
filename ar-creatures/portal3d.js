// Aether Pool AR — Bioluminescent Portal, AR Hit-Test Reticle, Food Pellets & Ambient Spores
import * as THREE from "./lib/three.module.min.js";
import { getGlowTexture } from "./creature3d.js";

function makePortalTexture() {
  const c = document.createElement("canvas");
  c.width = 512; c.height = 512;
  const ctx = c.getContext("2d");
  const cx = 256, cy = 256;

  // Deep glowing bioluminescent vortex pool
  const rad = ctx.createRadialGradient(cx, cy, 10, cx, cy, 245);
  rad.addColorStop(0.0, "rgba(170, 255, 250, 0.95)");
  rad.addColorStop(0.24, "rgba(38, 224, 232, 0.72)");
  rad.addColorStop(0.55, "rgba(76, 98, 255, 0.44)");
  rad.addColorStop(0.82, "rgba(148, 52, 238, 0.22)");
  rad.addColorStop(1.0, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, 512, 512);

  // Swirling caustic filaments
  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < 18; i++) {
    ctx.rotate((Math.PI * 2) / 18);
    ctx.beginPath();
    ctx.strokeStyle = i % 2 === 0 ? "rgba(130, 255, 248, 0.38)" : "rgba(198, 128, 255, 0.32)";
    ctx.lineWidth = 3 + (i % 3);
    ctx.moveTo(28, 0);
    ctx.bezierCurveTo(95, 42, 165, -28, 225, 16);
    ctx.stroke();
  }
  ctx.restore();

  // Outer luminous boundary ring
  ctx.beginPath();
  ctx.arc(cx, cy, 218, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(128, 252, 255, 0.85)";
  ctx.lineWidth = 6;
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Sleek sci-fi hit-test reticle that locks onto detected real-world floors & tables.
 */
export function createReticle() {
  const group = new THREE.Group();
  group.matrixAutoUpdate = false;
  group.visible = false;

  const outer = new THREE.Mesh(
    new THREE.RingGeometry(0.11, 0.135, 40).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      color: 0x62f5ff,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  group.add(outer);

  const inner = new THREE.Mesh(
    new THREE.RingGeometry(0.055, 0.068, 32).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      color: 0xc58aff,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  group.add(inner);

  const dot = new THREE.Mesh(
    new THREE.CircleGeometry(0.014, 16).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide,
    })
  );
  group.add(dot);

  group.userData.update = (t) => {
    const s = 1.0 + 0.08 * Math.sin(t * 4.5);
    outer.scale.setScalar(s);
    inner.rotation.y = t * 1.4;
  };
  return group;
}

/**
 * Bioluminescent Pool Portal placed on a real surface.
 */
export function createPortal() {
  const group = new THREE.Group();
  const tex = makePortalTexture();

  // Main swirling vortex disc
  const disc1 = new THREE.Mesh(
    new THREE.PlaneGeometry(0.68, 0.68).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  disc1.position.y = 0.004;
  group.add(disc1);

  // Counter-rotating secondary caustic ring
  const disc2 = new THREE.Mesh(
    new THREE.PlaneGeometry(0.56, 0.56).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      map: tex,
      color: 0xc77dff,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  disc2.position.y = 0.009;
  group.add(disc2);

  // Rising energy aura cylinder (soft bioluminescent shimmer above the pool)
  const auraGeo = new THREE.CylinderGeometry(0.32, 0.25, 0.32, 28, 1, true);
  const auraMat = new THREE.MeshBasicMaterial({
    color: 0x3ef2ff,
    transparent: true,
    opacity: 0.14,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const aura = new THREE.Mesh(auraGeo, auraMat);
  aura.position.y = 0.16;
  group.add(aura);

  // Ambient floating bioluminescent plankton spores in the room air above the portal
  const count = 130;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const speeds = new Float32Array(count);
  const phases = new Float32Array(count);
  const cTmp = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const r = Math.sqrt(Math.random()) * 1.15;
    const a = Math.random() * Math.PI * 2;
    positions[i * 3] = Math.cos(a) * r;
    positions[i * 3 + 1] = Math.random() * 1.35 + 0.04;
    positions[i * 3 + 2] = Math.sin(a) * r;
    speeds[i] = 0.025 + Math.random() * 0.06;
    phases[i] = Math.random() * Math.PI * 2;
    const hue = [0.51, 0.56, 0.78, 0.86, 0.44][i % 5];
    cTmp.setHSL(hue, 0.95, 0.72);
    colors[i * 3] = cTmp.r;
    colors[i * 3 + 1] = cTmp.g;
    colors[i * 3 + 2] = cTmp.b;
  }

  const sporeGeo = new THREE.BufferGeometry();
  sporeGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  sporeGeo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const sporeMat = new THREE.PointsMaterial({
    size: 0.026,
    map: getGlowTexture(),
    vertexColors: true,
    transparent: true,
    opacity: 0.82,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const spores = new THREE.Points(sporeGeo, sporeMat);
  group.add(spores);

  // Opening bloom animation progress (0 -> 1)
  let openT = 0;
  group.userData.resetBloom = () => { openT = 0; };
  group.userData.update = (dt, t) => {
    openT = Math.min(1, openT + dt * 1.35);
    const ease = 1 - Math.pow(1 - openT, 3);
    disc1.scale.setScalar(ease);
    disc2.scale.setScalar(ease * (0.94 + 0.06 * Math.sin(t * 2.3)));
    aura.scale.set(ease, ease, ease);
    disc1.rotation.y = t * 0.42;
    disc2.rotation.y = -t * 0.65;
    auraMat.opacity = (0.1 + 0.06 * Math.sin(t * 2.8)) * ease;

    // Drift spores upward gently like deep-sea marine snow
    const pos = sporeGeo.attributes.position.array;
    for (let i = 0; i < count; i++) {
      pos[i * 3 + 1] += speeds[i] * dt;
      pos[i * 3] += Math.sin(t * 0.9 + phases[i]) * 0.015 * dt;
      pos[i * 3 + 2] += Math.cos(t * 0.8 + phases[i]) * 0.015 * dt;
      if (pos[i * 3 + 1] > 1.42) {
        const r = Math.sqrt(Math.random()) * 0.34;
        const a = Math.random() * Math.PI * 2;
        pos[i * 3] = Math.cos(a) * r;
        pos[i * 3 + 1] = 0.02;
        pos[i * 3 + 2] = Math.sin(a) * r;
      }
    }
    sporeGeo.attributes.position.needsUpdate = true;
  };

  return group;
}

/**
 * Creates a glowing floating food pellet mesh.
 */
export function createFoodMesh(pos) {
  const group = new THREE.Group();
  group.position.copy(pos);

  const core = new THREE.Mesh(
    new THREE.SphereGeometry(0.013, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xffe97d })
  );
  group.add(core);

  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: getGlowTexture(),
    color: 0x7effc8,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }));
  halo.scale.setScalar(0.095);
  group.add(halo);

  return { group, halo, core };
}
