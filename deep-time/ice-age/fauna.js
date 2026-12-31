import * as THREE from "../lib/three.module.min.js";
import * as SkeletonUtils from "./lib/utils/SkeletonUtils.js";

function prepShadows(root) {
  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
      if (o.material) o.material.envMapIntensity = 0.85;
    }
  });
}

function pickClip(clips, preferred) {
  for (const name of preferred) {
    const found = clips.find((c) => c.name.toLowerCase().includes(name.toLowerCase()));
    if (found) return found;
  }
  return clips[0] || null;
}

export async function createIceAgeFauna(scene, loader, getHeightAt, heroOrigin) {
  const [mamGltf, bisonGltf, wolfGltf, horseGltf, condorGltf] = await Promise.all([
    loader.loadAsync("./assets/models/columbian_mammoth.glb"),
    loader.loadAsync("./assets/models/ancient_bison.glb"),
    loader.loadAsync("./assets/models/dire_wolf.glb"),
    loader.loadAsync("./assets/models/pleistocene_horse.glb"),
    loader.loadAsync("./assets/models/condor.glb"),
  ]);

  const animals = [];
  const mixers = [];

  // 1) 6 Real Rigged & Animated Columbian Mammoths (Walk / Idle / Graze via AnimationMixer!)
  // Model faces +Z in glTF (adapted from Blender +Y forward). dir=0 means walking +Z; rotation.y = dir.
  const mammothSpots = [
    { dx:  4, dz:  -9, s: 1.08, dir:  0.55, clip: "Walk",  spd: 0.36 }, // Hero bull mammoth!
    { dx: 17, dz: -15, s: 0.96, dir:  0.38, clip: "Graze", spd: 0.0  },
    { dx: -9, dz: -18, s: 0.92, dir:  0.78, clip: "Walk",  spd: 0.30 },
    { dx: -7, dz:   4, s: 0.62, dir:  0.52, clip: "Walk",  spd: 0.30 }, // Calf in open meadow
    { dx: 28, dz: -26, s: 1.00, dir:  0.25, clip: "Idle",  spd: 0.0  },
    { dx: -19, dz: -28, s: 0.98, dir: 0.65, clip: "Graze", spd: 0.0  },
  ];
  mammothSpots.forEach((sp, i) => {
    const root = SkeletonUtils.clone(mamGltf.scene);
    root.scale.setScalar(sp.s);
    prepShadows(root);
    const x = heroOrigin.x + sp.dx, z = heroOrigin.z + sp.dz;
    root.position.set(x, getHeightAt(x, z) - 0.05, z);
    root.rotation.y = sp.dir;
    scene.add(root);

    const mixer = new THREE.AnimationMixer(root);
    const clip = pickClip(mamGltf.animations, [sp.clip, "Walk", "Idle"]);
    if (clip) {
      const act = mixer.clipAction(clip);
      act.time = (i * 0.7) % Math.max(0.1, clip.duration);
      act.timeScale = 0.75 + (i % 3) * 0.1;
      act.play();
    }
    mixers.push(mixer);
    animals.push({ kind: "mammoth", root, x, z, dir: sp.dir, speed: sp.spd, phase: i * 1.4, hero: i === 0 });
  });

  // 2) 7 Real Rigged Quaternius CC0 Ancient Bison (Walk / Eating / Idle)
  for (let i = 0; i < 7; i++) {
    const root = SkeletonUtils.clone(bisonGltf.scene);
    root.scale.setScalar(0.56 + (i % 3) * 0.05);
    prepShadows(root);
    const x = heroOrigin.x + 32 + (i % 4) * 8.2;
    const z = heroOrigin.z - 38 + Math.floor(i / 4) * 9.5;
    const dir = 0.9 + (i % 3) * 0.35;
    root.position.set(x, getHeightAt(x, z) - 0.04, z);
    root.rotation.y = dir;
    scene.add(root);

    const mixer = new THREE.AnimationMixer(root);
    const clip = pickClip(bisonGltf.animations, i % 2 === 0 ? ["Walk"] : ["Eating", "Idle"]);
    if (clip) {
      const act = mixer.clipAction(clip);
      act.time = (i * 0.5) % Math.max(0.1, clip.duration);
      act.play();
    }
    mixers.push(mixer);
    animals.push({ kind: "bison", root, x, z, dir, speed: i % 2 === 0 ? 0.65 : 0.0, phase: i * 0.9 });
  }

  // 3) 4 Real Rigged Quaternius CC0 Dire Wolves patrolling near Coyote Creek
  for (let i = 0; i < 4; i++) {
    const root = SkeletonUtils.clone(wolfGltf.scene);
    root.scale.setScalar(0.52 + (i % 2) * 0.05);
    prepShadows(root);
    const x = heroOrigin.x - 22 + i * 6.5;
    const z = heroOrigin.z + 12 + (i % 2) * 5.5;
    const dir = 0.6 + i * 0.25;
    root.position.set(x, getHeightAt(x, z) - 0.03, z);
    root.rotation.y = dir;
    scene.add(root);

    const mixer = new THREE.AnimationMixer(root);
    const clip = pickClip(wolfGltf.animations, ["Walk", "Gallop", "Idle"]);
    if (clip) {
      const act = mixer.clipAction(clip);
      act.time = (i * 0.4) % Math.max(0.1, clip.duration);
      act.play();
    }
    mixers.push(mixer);
    animals.push({ kind: "wolf", root, x, z, dir, speed: 1.15, phase: i * 1.1 });
  }

  // 4) 4 Real Rigged Quaternius CC0 Pleistocene Western Horses (Equus occidentalis)
  for (let i = 0; i < 4; i++) {
    const root = SkeletonUtils.clone(horseGltf.scene);
    root.scale.setScalar(0.52);
    prepShadows(root);
    const x = heroOrigin.x - 26 - i * 7.2;
    const z = heroOrigin.z - 12 - (i % 2) * 7.5;
    const dir = 1.2 + i * 0.3;
    root.position.set(x, getHeightAt(x, z) - 0.04, z);
    root.rotation.y = dir;
    scene.add(root);

    const mixer = new THREE.AnimationMixer(root);
    const clip = pickClip(horseGltf.animations, i % 2 === 0 ? ["Eating", "Idle"] : ["Walk"]);
    if (clip) {
      const act = mixer.clipAction(clip);
      act.time = (i * 0.6) % Math.max(0.1, clip.duration);
      act.play();
    }
    mixers.push(mixer);
    animals.push({ kind: "horse", root, x, z, dir, speed: i % 2 === 0 ? 0.0 : 0.72, phase: i * 1.3 });
  }

  // 5) 5 Real Animated Soaring Condors / Teratorns (from condor.glb)
  const condors = [];
  for (let i = 0; i < 5; i++) {
    const root = condorGltf.scene.clone(true);
    root.scale.setScalar(0.032 + (i % 2) * 0.006);
    prepShadows(root);
    scene.add(root);

    const mixer = new THREE.AnimationMixer(root);
    if (condorGltf.animations[0]) {
      const act = mixer.clipAction(condorGltf.animations[0]);
      act.timeScale = 0.55;
      act.time = i * 0.35;
      act.play();
    }
    mixers.push(mixer);
    condors.push({ root, r: 22 + i * 10, h: 19 + i * 4.2, spd: 0.19 + i * 0.03, ph: i * 1.3 });
  }

  function update(t, dt) {
    for (const m of mixers) m.update(dt);

    for (const a of animals) {
      if (a.speed > 0.01) {
        a.dir += Math.sin(t * 0.22 + a.phase) * 0.06 * dt;
        a.x += Math.sin(a.dir) * a.speed * dt;
        a.z += Math.cos(a.dir) * a.speed * dt;
        const dx = a.x - heroOrigin.x, dz = a.z - heroOrigin.z;
        if (dx * dx + dz * dz > 72 * 72) a.dir = Math.atan2(-dx, -dz);
        a.root.position.set(a.x, getHeightAt(a.x, a.z) - 0.04, a.z);
        a.root.rotation.y = a.dir;
      }
    }

    for (const c of condors) {
      const ang = t * c.spd + c.ph;
      const cx = heroOrigin.x + Math.cos(ang) * c.r;
      const cz = heroOrigin.z + Math.sin(ang) * c.r;
      c.root.position.set(cx, heroOrigin.y + c.h + Math.sin(t * 0.65 + c.ph) * 2.0, cz);
      c.root.rotation.y = -ang;
    }
  }

  return { animals, heroMammoth: animals[0], update };
}
