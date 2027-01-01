// Aether Pool AR — 3D Bioluminescent Ecosystem, Evolution, Persistence & Away Catch-Up
import * as THREE from "./lib/three.module.min.js";
import {
  archetypeGenome, founderGenome, computeTraits, gdist, mutate, crossover,
  makeSpeciesName, cloneG, mulberry32, clamp,
} from "./dna.js";
import { buildCreature3D, animateCreature3D } from "./creature3d.js";
import { createFoodMesh } from "./portal3d.js";

const STORAGE_KEY = "aether_pool_ar_v1";
const MAX_CREATURES = 42;
const MIN_CREATURES = 14;
const SPECIATION_DIST = 0.72;

export class Ecosystem3D {
  constructor(portalRoot, audio, callbacks = {}) {
    this.portalRoot = portalRoot;
    this.audio = audio;
    this.cb = callbacks; // { onNewSpecies, onStats, onAwaySummary }

    this.creaturesGroup = new THREE.Group();
    this.foodGroup = new THREE.Group();
    this.portalRoot.add(this.creaturesGroup);
    this.portalRoot.add(this.foodGroup);

    this.creatures = [];
    this.foods = [];
    this.species = new Map(); // id -> { id, name, archetype, genome, colorHue, bornAt, peak, count, caught, extinct }
    this.usedNames = new Set();
    this.nextCreatureId = 1;
    this.nextSpeciesId = 1;
    this.selectedId = null;

    this.simTime = 0;
    this.totalBirths = 0;
    this.generationMax = 1;
    this.lastSavedAt = Date.now();
    this._saveTimer = 0;
    this._chirpTimer = 2.0;
    this._autoFoodTimer = 0;
    this._prevCamLocal = new THREE.Vector3();
    this._camSpeed = 0;
    this._tmpV = new THREE.Vector3();
    this._tmpV2 = new THREE.Vector3();
    this._tmpWorld = new THREE.Vector3();
    this._tmpLook = new THREE.Matrix4();
    this._tmpQuat = new THREE.Quaternion();
    this._up = new THREE.Vector3(0, 1, 0);

    // Load saved world or seed a vibrant initial multi-species reef
    const awayReport = this.load();
    if (this.creatures.length === 0) {
      this.seedVibrantWorld();
    }
    if (awayReport && this.cb.onAwaySummary) {
      this.cb.onAwaySummary(awayReport);
    }
  }

  seedVibrantWorld() {
    this.clearAll();
    const rng = mulberry32((Date.now() & 0xffffffff) ^ 0x9e3779b9);
    // Start with a rich mix of 6 iconic body plans so the room immediately feels alive & alien!
    const kinds = ["jelly", "hunter", "drifter", "angler", "walker", "cephalopod"];
    for (let k = 0; k < kinds.length; k++) {
      const g = archetypeGenome(rng, kinds[k]);
      const sp = this._registerSpecies(g, rng, false);
      const count = k < 4 ? 3 : 2;
      for (let i = 0; i < count; i++) {
        const cg = i === 0 ? cloneG(g) : mutate(g, rng, false);
        this.spawnCreature(cg, sp.id, 1, null, true);
      }
    }
    // Also add 2 founder swimmers
    const fg = founderGenome(rng);
    const fsp = this._registerSpecies(fg, rng, false);
    for (let i = 0; i < 2; i++) this.spawnCreature(mutate(fg, rng, false), fsp.id, 1, null, true);
    this.save();
  }

  clearAll() {
    for (const c of this.creatures) {
      this.creaturesGroup.remove(c.rig.root);
      c.rig.dispose();
    }
    for (const f of this.foods) {
      this.foodGroup.remove(f.mesh.group);
    }
    this.creatures = [];
    this.foods = [];
    this.species.clear();
    this.usedNames.clear();
    this.nextCreatureId = 1;
    this.nextSpeciesId = 1;
    this.selectedId = null;
    this.simTime = 0;
    this.totalBirths = 0;
    this.generationMax = 1;
  }

  _registerSpecies(genome, rng = Math.random, announce = true) {
    const id = this.nextSpeciesId++;
    const traits = computeTraits(genome);
    const name = makeSpeciesName(rng, this.usedNames);
    const sp = {
      id,
      name,
      archetype: traits.archetype,
      dietLabel: traits.dietLabel,
      genome: cloneG(genome),
      colorHue: Math.round(genome.hue),
      bornAt: Date.now(),
      peak: 1,
      count: 0,
      caught: 0,
      extinct: false,
    };
    this.species.set(id, sp);
    if (announce && this.cb.onNewSpecies) {
      this.cb.onNewSpecies(sp);
      if (this.audio) this.audio.playDiscovery();
      if (navigator.vibrate) {
        try { navigator.vibrate([25, 45, 35]); } catch {}
      }
    }
    return sp;
  }

  _classifyOrSpeciate(genome, parentSpId) {
    const parent = this.species.get(parentSpId);
    if (parent && gdist(genome, parent.genome) < SPECIATION_DIST) {
      return parentSpId;
    }
    // Check nearest living species
    let bestId = null, bestD = Infinity;
    for (const sp of this.species.values()) {
      const d = gdist(genome, sp.genome);
      if (d < bestD) { bestD = d; bestId = sp.id; }
    }
    if (bestId !== null && bestD < SPECIATION_DIST) return bestId;
    // Brand new species evolved!
    const created = this._registerSpecies(genome, Math.random, true);
    return created.id;
  }

  spawnCreature(genome, spId, gen = 1, posOverride = null, fromPortal = false) {
    if (this.creatures.length >= MAX_CREATURES) return null;
    const id = this.nextCreatureId++;
    const rig = buildCreature3D(genome, id);
    const traits = rig.traits;

    // Choose initial position in portal-local space (meters)
    const pos = new THREE.Vector3();
    if (posOverride) {
      pos.copy(posOverride);
    } else if (fromPortal) {
      const a = Math.random() * Math.PI * 2;
      const r = 0.18 + Math.random() * 0.62;
      const yMin = traits.habitat === "floor" ? 0.08 : traits.habitat === "surface" ? 0.62 : 0.24;
      const yMax = traits.habitat === "floor" ? 0.24 : traits.habitat === "surface" ? 1.15 : 0.85;
      pos.set(Math.cos(a) * r, yMin + Math.random() * (yMax - yMin), Math.sin(a) * r);
    } else {
      // Emerge directly out of the glowing portal center!
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * 0.16;
      pos.set(Math.cos(a) * r, 0.05, Math.sin(a) * r);
    }

    const vel = new THREE.Vector3(
      (Math.random() - 0.5) * 0.18,
      fromPortal ? (Math.random() - 0.5) * 0.05 : 0.18,
      (Math.random() - 0.5) * 0.18
    );

    rig.root.position.copy(pos);
    this.creaturesGroup.add(rig.root);

    const sp = this.species.get(spId);
    const creature = {
      id,
      spId,
      nickname: "",
      genome: cloneG(genome),
      traits,
      rig,
      pos,
      vel,
      energy: 65 + Math.random() * 30,
      age: 0,
      gen,
      feedingTimer: 0,
      wanderPhase: Math.random() * 100,
      emergeScale: fromPortal ? 1 : 0.08,
      caught: false,
    };
    this.creatures.push(creature);
    this.totalBirths++;
    if (gen > this.generationMax) this.generationMax = gen;
    if (sp) {
      sp.count++;
      if (sp.count > sp.peak) sp.peak = sp.count;
      sp.extinct = false;
    }
    return creature;
  }

  dropFood(localPos, count = 5) {
    for (let i = 0; i < count; i++) {
      if (this.foods.length > 48) {
        const old = this.foods.shift();
        this.foodGroup.remove(old.mesh.group);
      }
      const p = localPos.clone().add(new THREE.Vector3(
        (Math.random() - 0.5) * 0.18,
        0.04 + Math.random() * 0.14,
        (Math.random() - 0.5) * 0.18
      ));
      p.y = clamp(p.y, 0.06, 1.15);
      const mesh = createFoodMesh(p);
      this.foodGroup.add(mesh.group);
      this.foods.push({ pos: p, mesh, life: 24 + Math.random() * 8, phase: Math.random() * 6.28 });
    }
    if (this.audio) this.audio.playFeedDrop(localPos);
    if (navigator.vibrate) {
      try { navigator.vibrate(12); } catch {}
    }
  }

  getCreatureById(id) {
    return this.creatures.find((c) => c.id === id) || null;
  }

  selectCreature(id) {
    this.selectedId = id;
    for (const c of this.creatures) {
      c.rig.selRing.visible = c.id === id;
    }
    return this.getCreatureById(id);
  }

  feedCreature(id) {
    const c = this.getCreatureById(id);
    if (!c) return null;
    c.energy = Math.min(140, c.energy + 36);
    c.feedingTimer = 1.4;
    this.dropFood(c.pos.clone().add(new THREE.Vector3(0, 0.05, 0)), 3);
    return c;
  }

  catchCreature(id) {
    const c = this.getCreatureById(id);
    if (!c) return null;
    c.caught = true;
    const sp = this.species.get(c.spId);
    if (sp) sp.caught = (sp.caught || 0) + 1;
    if (this.audio) this.audio.playDiscovery();
    if (navigator.vibrate) {
      try { navigator.vibrate([18, 30, 18]); } catch {}
    }
    this.save();
    return { creature: c, species: sp };
  }

  renameCreature(id, name) {
    const c = this.getCreatureById(id);
    if (!c) return;
    c.nickname = String(name || "").trim().slice(0, 22);
    this.save();
  }

  getHitMeshes() {
    return this.creatures.map((c) => c.rig.hitMesh);
  }

  /**
   * Simulate +N hours of evolution quickly ("Fast-Forward" or "While You Were Away").
   */
  simulateAwayHours(hours) {
    const cappedHours = clamp(hours, 0.05, 720);
    const steps = Math.min(260, Math.max(8, Math.round(cappedHours * 6)));
    const rng = mulberry32((Date.now() & 0xffffffff) ^ steps);
    let births = 0;
    let newSpecies = [];
    let extinctNames = [];

    for (let s = 0; s < steps; s++) {
      // Pick a random living creature to reproduce with mutation
      if (this.creatures.length === 0) break;
      const parent = this.creatures[Math.floor(rng() * this.creatures.length)];
      const macro = rng() < 0.14;
      const mate = this.creatures[Math.floor(rng() * this.creatures.length)];
      const childG = mate && mate !== parent && rng() < 0.45
        ? crossover(parent.genome, mate.genome, rng)
        : mutate(parent.genome, rng, macro);

      const oldCount = this.species.size;
      const spId = this._classifyOrSpeciateSilent(childG, parent.spId, rng);
      if (this.species.size > oldCount) {
        newSpecies.push(this.species.get(spId).name);
      }

      if (this.creatures.length >= MAX_CREATURES) {
        // Retire oldest low-energy creature
        let idx = 0, oldest = -1;
        for (let i = 0; i < this.creatures.length; i++) {
          if (this.creatures[i].age > oldest && this.creatures[i].id !== this.selectedId) {
            oldest = this.creatures[i].age;
            idx = i;
          }
        }
        const dead = this.creatures.splice(idx, 1)[0];
        this.creaturesGroup.remove(dead.rig.root);
        dead.rig.dispose();
      }

      const spawned = this.spawnCreature(childG, spId, parent.gen + 1, null, true);
      if (spawned) {
        spawned.age = rng() * 60;
        births++;
      }
      for (const c of this.creatures) c.age += 12;
    }

    // Recompute species counts & mark extinctions
    for (const sp of this.species.values()) sp.count = 0;
    for (const c of this.creatures) {
      const sp = this.species.get(c.spId);
      if (sp) sp.count++;
    }
    for (const sp of this.species.values()) {
      if (sp.count === 0 && !sp.extinct) {
        sp.extinct = true;
        extinctNames.push(sp.name);
      }
    }

    this.simTime += cappedHours * 3600;
    this.save();
    return {
      hours: cappedHours,
      births,
      newSpecies: [...new Set(newSpecies)],
      extinctNames: [...new Set(extinctNames)],
      livingCount: this.creatures.length,
      speciesCount: [...this.species.values()].filter((s) => s.count > 0).length,
    };
  }

  _classifyOrSpeciateSilent(genome, parentSpId, rng) {
    const parent = this.species.get(parentSpId);
    if (parent && gdist(genome, parent.genome) < SPECIATION_DIST) return parentSpId;
    let bestId = null, bestD = Infinity;
    for (const sp of this.species.values()) {
      const d = gdist(genome, sp.genome);
      if (d < bestD) { bestD = d; bestId = sp.id; }
    }
    if (bestId !== null && bestD < SPECIATION_DIST) return bestId;
    return this._registerSpecies(genome, rng, false).id;
  }

  /**
   * Main 60 FPS update step.
   * @param dt seconds
   * @param cameraWorldPos THREE.Vector3 of user's phone camera in world space
   */
  update(dt, cameraWorldPos) {
    const d = Math.min(dt, 0.05);
    this.simTime += d;

    // Convert user camera position into portal-local coordinates for user-awareness behaviors
    const camLocal = this._tmpV.copy(cameraWorldPos);
    this.portalRoot.worldToLocal(camLocal);
    this._camSpeed = camLocal.distanceTo(this._prevCamLocal) / Math.max(0.001, d);
    this._prevCamLocal.copy(camLocal);

    // Gentle auto-plankton replenishment so ecosystem thrives autonomously
    this._autoFoodTimer += d;
    if (this._autoFoodTimer > 4.2 && this.foods.length < 10) {
      this._autoFoodTimer = 0;
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * 0.72;
      this.dropFood(new THREE.Vector3(Math.cos(a) * r, 0.12 + Math.random() * 0.7, Math.sin(a) * r), 1);
    }

    // Update food pellets (gentle buoyant drift + glow pulse)
    for (let i = this.foods.length - 1; i >= 0; i--) {
      const f = this.foods[i];
      f.life -= d;
      f.pos.y += Math.sin(this.simTime * 2.2 + f.phase) * 0.015 * d + 0.006 * d;
      if (f.pos.y > 1.25) f.pos.y = 1.25;
      f.mesh.group.position.copy(f.pos);
      const pulse = 0.085 + 0.025 * Math.sin(this.simTime * 5 + f.phase);
      f.mesh.halo.scale.setScalar(pulse);
      if (f.life <= 0) {
        this.foodGroup.remove(f.mesh.group);
        this.foods.splice(i, 1);
      }
    }

    // Spatial ambient creature chirps
    this._chirpTimer -= d;
    if (this._chirpTimer <= 0 && this.creatures.length > 0) {
      this._chirpTimer = 1.8 + Math.random() * 3.2;
      const ch = this.creatures[Math.floor(Math.random() * this.creatures.length)];
      this._tmpWorld.copy(ch.pos);
      this.portalRoot.localToWorld(this._tmpWorld);
      if (this.audio) this.audio.playCreatureChirp(this._tmpWorld, ch.genome.hue, ch.traits.sizeMeters);
    }

    // Update every living creature
    const toSpawn = [];
    for (let i = this.creatures.length - 1; i >= 0; i--) {
      const c = this.creatures[i];
      const tr = c.traits;
      c.age += d;
      c.energy -= tr.metabRate * d * 0.55;
      if (c.feedingTimer > 0) c.feedingTimer -= d;
      if (c.emergeScale < 1) {
        c.emergeScale = Math.min(1, c.emergeScale + d * 1.4);
        c.rig.root.scale.setScalar(c.emergeScale);
      }

      const steer = this._tmpV2.set(0, 0, 0);

      // 1) Habitat height preference
      const targetY = tr.habitat === "floor" ? 0.14 : tr.habitat === "surface" ? 0.92 : 0.48 + Math.sin(this.simTime * 0.4 + c.wanderPhase) * 0.24;
      steer.y += (targetY - c.pos.y) * 0.65;

      // 2) Keep comfortably within the 1.25m AR room sanctuary radius around the portal
      const horizR = Math.hypot(c.pos.x, c.pos.z);
      if (horizR > 1.05) {
        steer.x -= (c.pos.x / horizR) * (horizR - 1.05) * 1.8;
        steer.z -= (c.pos.z / horizR) * (horizR - 1.05) * 1.8;
      }

      // 3) Organic 3D wander swirl
      const wAng = this.simTime * 0.55 + c.wanderPhase;
      steer.x += Math.cos(wAng) * 0.16;
      steer.z += Math.sin(wAng * 0.87) * 0.16;

      // 4) User phone camera awareness!
      const camDx = camLocal.x - c.pos.x;
      const camDy = camLocal.y - c.pos.y;
      const camDz = camLocal.z - c.pos.z;
      const camDist = Math.hypot(camDx, camDy, camDz);
      if (camDist > 0.05 && camDist < 1.35) {
        if (camDist < 0.36 || (this._camSpeed > 0.65 && camDist < 0.7 && tr.diet < 0.5)) {
          // Skittish flee away from fast/close phone
          steer.x -= (camDx / camDist) * 0.95;
          steer.y -= (camDy / camDist) * 0.5;
          steer.z -= (camDz / camDist) * 0.95;
        } else if (tr.curiosity > 0.45 && camDist > 0.45 && camDist < 1.15) {
          // Curious approach to inspect the user!
          steer.x += (camDx / camDist) * 0.32 * tr.curiosity;
          steer.y += (camDy / camDist) * 0.18 * tr.curiosity;
          steer.z += (camDz / camDist) * 0.32 * tr.curiosity;
        }
      }

      // 5) Seek nearest glowing food pellet
      let nearFood = null, nearFoodIdx = -1, nearFoodD = tr.senseM;
      for (let fi = 0; fi < this.foods.length; fi++) {
        const fd = c.pos.distanceTo(this.foods[fi].pos);
        if (fd < nearFoodD) { nearFoodD = fd; nearFood = this.foods[fi]; nearFoodIdx = fi; }
      }
      if (nearFood) {
        const pull = tr.diet > 0.65 ? 0.55 : 1.35;
        steer.x += ((nearFood.pos.x - c.pos.x) / Math.max(0.01, nearFoodD)) * pull;
        steer.y += ((nearFood.pos.y - c.pos.y) / Math.max(0.01, nearFoodD)) * pull;
        steer.z += ((nearFood.pos.z - c.pos.z) / Math.max(0.01, nearFoodD)) * pull;
        if (nearFoodD < Math.max(0.075, tr.sizeMeters * 0.6)) {
          c.energy = Math.min(150, c.energy + 34);
          c.feedingTimer = 0.85;
          this.foodGroup.remove(nearFood.mesh.group);
          this.foods.splice(nearFoodIdx, 1);
        }
      }

      // 6) Lightweight boid separation & same-species schooling + predation
      for (let j = 0; j < this.creatures.length; j++) {
        if (i === j) continue;
        const o = this.creatures[j];
        const dx = o.pos.x - c.pos.x;
        const dy = o.pos.y - c.pos.y;
        const dz = o.pos.z - c.pos.z;
        const distSq = dx * dx + dy * dy + dz * dz;
        if (distSq < 0.0001 || distSq > 0.45) continue;
        const dist = Math.sqrt(distSq);

        // Soft personal-space separation
        const minSep = Math.max(0.24, (tr.sizeMeters + o.traits.sizeMeters) * 1.15);
        if (dist < minSep) {
          const push = (minSep - dist) / minSep;
          steer.x -= (dx / dist) * push * 1.15;
          steer.y -= (dy / dist) * push * 0.8;
          steer.z -= (dz / dist) * push * 1.15;
        } else if (o.spId === c.spId && dist < 0.55) {
          // Gentle same-species schooling cohesion
          steer.x += (dx / dist) * 0.14;
          steer.y += (dy / dist) * 0.1;
          steer.z += (dz / dist) * 0.14;
        } else if (tr.diet > 0.6 && o.spId !== c.spId && o.traits.sizeMeters < tr.sizeMeters * 1.05 && c.energy < 95) {
          // Predator stalks smaller non-kin prey
          steer.x += (dx / dist) * 0.55;
          steer.y += (dy / dist) * 0.45;
          steer.z += (dz / dist) * 0.55;
          if (dist < (tr.sizeMeters + o.traits.sizeMeters) * 0.48) {
            c.feedingTimer = 0.7;
            const dmg = 18 * (1 - o.traits.defence * 0.55);
            o.energy -= dmg;
            c.energy = Math.min(150, c.energy + dmg * 0.9);
          }
        }
      }

      // Integrate velocity smoothly
      c.vel.addScaledVector(steer, d);
      const maxSpd = tr.speedMps * (c.feedingTimer > 0 ? 1.25 : 1.0);
      const spd = c.vel.length();
      if (spd > maxSpd) c.vel.multiplyScalar(maxSpd / spd);
      else if (spd < maxSpd * 0.25) c.vel.multiplyScalar(1 + d * 0.8);

      c.pos.addScaledVector(c.vel, d);
      c.pos.y = clamp(c.pos.y, 0.055, 1.38);

      // Update 3D transform & smooth heading orientation
      c.rig.root.position.copy(c.pos);
      if (spd > 0.015) {
        const targetPos = this._tmpWorld.copy(c.pos).add(c.vel);
        this._tmpLook.lookAt(targetPos, c.pos, this._up);
        this._tmpQuat.setFromRotationMatrix(this._tmpLook);
        c.rig.root.quaternion.slerp(this._tmpQuat, Math.min(1, d * 4.5));
      }

      // Keep selection ring facing camera
      if (c.rig.selRing.visible) {
        c.rig.selRing.lookAt(camLocal);
      }

      animateCreature3D(c.rig, this.simTime + c.wanderPhase, spd / Math.max(0.1, maxSpd), c.feedingTimer);

      // Reproduction when well-fed
      if (c.energy > tr.reproCost + 42 && this.creatures.length + toSpawn.length < MAX_CREATURES) {
        c.energy *= 0.54;
        const childG = mutate(c.genome, Math.random, Math.random() < 0.09);
        const childSp = this._classifyOrSpeciate(childG, c.spId);
        toSpawn.push({ genome: childG, spId: childSp, gen: c.gen + 1, pos: c.pos.clone() });
      }

      // Natural death if starved or very old (keep minimum population alive)
      if ((c.energy <= 0 || c.age > 420) && this.creatures.length > MIN_CREATURES && c.id !== this.selectedId) {
        const sp = this.species.get(c.spId);
        if (sp) {
          sp.count = Math.max(0, sp.count - 1);
          if (sp.count === 0) sp.extinct = true;
        }
        this.creaturesGroup.remove(c.rig.root);
        c.rig.dispose();
        this.creatures.splice(i, 1);
      }
    }

    // Spawn newborns
    for (const s of toSpawn) {
      this.spawnCreature(s.genome, s.spId, s.gen, s.pos, false);
    }

    // Periodic save every 12 seconds
    this._saveTimer += d;
    if (this._saveTimer > 12) {
      this._saveTimer = 0;
      this.save();
    }

    if (this.cb.onStats) {
      let aliveSp = 0;
      for (const sp of this.species.values()) if (sp.count > 0) aliveSp++;
      this.cb.onStats({
        creatures: this.creatures.length,
        speciesAlive: aliveSp,
        speciesTotal: this.species.size,
        generation: this.generationMax,
      });
    }
  }

  save() {
    try {
      const data = {
        v: 1,
        savedAt: Date.now(),
        simTime: this.simTime,
        totalBirths: this.totalBirths,
        generationMax: this.generationMax,
        nextSpeciesId: this.nextSpeciesId,
        species: [...this.species.values()],
        creatures: this.creatures.map((c) => ({
          spId: c.spId,
          nickname: c.nickname,
          genome: c.genome,
          energy: Math.round(c.energy),
          age: Math.round(c.age),
          gen: c.gen,
          caught: c.caught,
        })),
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      this.lastSavedAt = data.savedAt;
    } catch {
      // Ignore quota / private browsing errors
    }
  }

  load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (!data || !Array.isArray(data.creatures) || data.creatures.length === 0) return null;

      this.clearAll();
      this.simTime = data.simTime || 0;
      this.totalBirths = data.totalBirths || 0;
      this.generationMax = data.generationMax || 1;
      this.nextSpeciesId = data.nextSpeciesId || 1;

      for (const sp of data.species || []) {
        this.species.set(sp.id, { ...sp, count: 0 });
        this.usedNames.add(sp.name);
        if (sp.id >= this.nextSpeciesId) this.nextSpeciesId = sp.id + 1;
      }
      for (const c of data.creatures) {
        const spawned = this.spawnCreature(c.genome, c.spId, c.gen || 1, null, true);
        if (spawned) {
          spawned.nickname = c.nickname || "";
          spawned.energy = c.energy || 75;
          spawned.age = c.age || 0;
          spawned.caught = !!c.caught;
        }
      }

      const elapsedMs = Date.now() - (data.savedAt || Date.now());
      const elapsedHours = elapsedMs / 3600000;
      if (elapsedHours >= 0.035) { // >= ~2 minutes away
        return this.simulateAwayHours(elapsedHours);
      }
      return null;
    } catch {
      return null;
    }
  }
}
