// LumiHome — House Learning Map, Favorite/Hiding Spots, 3D Cozy Diorama, Minimap & Hide-and-Seek
import * as THREE from "./lib/three.module.min.js";
import { addJournal } from "./pet.js";
import { iconForType } from "./spatial.js";

export const CELL_SIZE = 0.4; // 40cm x 40cm floor tiles in Home-Base-local coordinates

export function cellKey(x, z) {
  return `${Math.round(x / CELL_SIZE)},${Math.round(z / CELL_SIZE)}`;
}

export function keyToWorld(key) {
  const [gx, gz] = key.split(",").map(Number);
  return { x: gx * CELL_SIZE, z: gz * CELL_SIZE };
}

/**
 * Record a visited floor tile as the user & pet walk around the house.
 */
export function recordExplorationStep(state, x, z, { isCover = false, isObstacle = false, scoreBoost = 0 } = {}) {
  const key = cellKey(x, z);
  const cells = state.house.cells;
  const isNew = !cells[key];
  if (!cells[key]) {
    cells[key] = { visits: 0, score: 0, obstacle: false, cover: false };
  }
  const c = cells[key];
  c.visits += 1;
  c.score += 1 + scoreBoost;
  if (isCover) c.cover = true;
  if (isObstacle) c.obstacle = true;

  // Append to walk trail if moved >= 0.25m from last trail point
  const trail = state.house.trail;
  const last = trail[trail.length - 1];
  if (!last || Math.hypot(x - last.x, z - last.z) >= 0.25) {
    trail.push({ x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100 });
    if (trail.length > 350) trail.shift();
  }

  if (isNew) {
    state.pet.stats.stepsExplored += 1;
    state.pet.traits.curious += 0.35;
    state.pet.traits.brave += 0.15;
    const total = Object.keys(cells).length;
    if (total === 8) {
      addJournal(state, "🗺️", `${state.pet.name} mapped its first corner of the house (${(total * 0.16).toFixed(1)} m²)!`);
    } else if (total === 25) {
      addJournal(state, "🧭", `${state.pet.name} now knows ${(total * 0.16).toFixed(1)} m² of your home!`);
    }
  }
  return { isNew, key, totalCells: Object.keys(cells).length };
}

/**
 * Tag a named Room/Zone or Hiding Spot at (x, z) in Home-Base-local space.
 */
export function tagHouseZone(state, name, x, z, kind = "room", y = 0, surfaceId = null) {
  const clean = String(name || "").trim().slice(0, 24);
  if (!clean) return null;
  const zone = {
    id: "z_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
    name: clean,
    x: Math.round(x * 100) / 100,
    y: Math.round((y || 0) * 100) / 100,
    z: Math.round(z * 100) / 100,
    surfaceId: surfaceId || null,
    kind, // "base" | "room" | "hiding"
    visits: 1,
    score: kind === "hiding" ? 6 : 4,
    createdAt: Date.now(),
  };
  state.house.zones.push(zone);
  recordExplorationStep(state, x, z, { isCover: kind === "hiding", scoreBoost: 4 });
  if (kind === "hiding") {
    state.pet.traits.playful += 1.2;
    addJournal(state, "🙈", `Found a new hiding spot: "${clean}"!`);
  } else {
    state.pet.traits.curious += 1.0;
    addJournal(state, "📍", `${state.pet.name} learned a new room spot: "${clean}".`);
  }
  return zone;
}

/**
 * Boost affinity for the nearest tagged zone when feeding/petting/playing.
 */
export function boostNearestZone(state, x, z, amount = 3, reason = "played") {
  let best = null, bestD = 1.2;
  for (const zItem of state.house.zones) {
    const d = Math.hypot(zItem.x - x, zItem.z - z);
    if (d < bestD) { bestD = d; best = zItem; }
  }
  if (best) {
    const prevTop = getFavoriteZone(state)?.id;
    best.score = (best.score || 0) + amount;
    best.visits = (best.visits || 0) + 1;
    const nextTop = getFavoriteZone(state);
    if (nextTop && nextTop.id !== prevTop && nextTop.id !== "home-base") {
      addJournal(state, "⭐", `"${nextTop.name}" became ${state.pet.name}'s new favorite spot!`);
    }
  }
  recordExplorationStep(state, x, z, { scoreBoost: amount });
}

export function getFavoriteZone(state) {
  const nonBase = state.house.zones.filter((z) => z.kind !== "base");
  if (nonBase.length === 0) return state.house.zones[0] || null;
  return nonBase.slice().sort((a, b) => (b.score || 0) - (a.score || 0))[0];
}

export function getHouseStats(state) {
  const cells = Object.keys(state.house.cells).length;
  const sqM = (cells * CELL_SIZE * CELL_SIZE).toFixed(1);
  const rooms = state.house.zones.filter((z) => z.kind === "room").length;
  const hiding = state.house.zones.filter((z) => z.kind === "hiding").length;
  const fav = getFavoriteZone(state);
  return { cells, sqM, rooms, hiding, favName: fav?.name || "Home Base" };
}

/**
 * Pick a hiding spot for Hide-and-Seek from learned hiding spots, cover cells, or room zones.
 */
export function pickHidingSpot(state) {
  const hidingZones = state.house.zones.filter((z) => z.kind === "hiding");
  if (hidingZones.length > 0) {
    const z = hidingZones[Math.floor(Math.random() * hidingZones.length)];
    return { x: z.x, z: z.z, label: z.name, fromLearned: true };
  }
  // Check depth-detected cover cells
  const coverKeys = Object.entries(state.house.cells)
    .filter(([k, v]) => v.cover && k !== "0,0")
    .map(([k]) => k);
  if (coverKeys.length > 0) {
    const pt = keyToWorld(coverKeys[Math.floor(Math.random() * coverKeys.length)]);
    return { x: pt.x, z: pt.z, label: "a sheltered nook", fromLearned: true };
  }
  // Check learned room objects (under table / behind couch!)
  const hideObjs = (state.house.objects || []).filter((o) => o.type === "table" || o.type === "couch" || o.type === "bed");
  if (hideObjs.length > 0 && Math.random() < 0.6) {
    const o = hideObjs[Math.floor(Math.random() * hideObjs.length)];
    const prep = o.type === "table" ? "under the " : "behind the ";
    return { x: o.x, y: 0, z: o.z, label: prep + o.label, fromLearned: true, objectId: o.id };
  }
  // Check learned raised furniture surfaces (couch/table) for playful hiding/perching
  const raised = (state.house.surfaces || []).filter((s) => s.type !== "floor" && (s.height || 0) >= 0.25);
  if (raised.length > 0 && Math.random() < 0.55) {
    const s = raised[Math.floor(Math.random() * raised.length)];
    return { x: s.cx, y: s.height, z: s.cz, label: "the " + (s.label || s.type).toLowerCase(), fromLearned: true, surfaceId: s.id };
  }
  // Check any tagged room away from Home Base
  const rooms = state.house.zones.filter((z) => z.kind === "room");
  if (rooms.length > 0) {
    const z = rooms[Math.floor(Math.random() * rooms.length)];
    return { x: z.x + (Math.random() - 0.5) * 0.3, z: z.z + (Math.random() - 0.5) * 0.3, label: z.name, fromLearned: true };
  }
  // Fallback: sneaky spot on the edge of the home rug
  const ang = Math.random() * Math.PI * 2;
  const r = 0.85 + Math.random() * 0.35;
  return { x: Math.cos(ang) * r, z: Math.sin(ang) * r, label: "a sneaky corner", fromLearned: false };
}

/**
 * Cozy 3D House Diorama rendered on the Phone Home Screen (when not in AR).
 * Dynamically reflects the user's real learned floor tiles, zones, favorites & hiding spots!
 */
export class HouseDiorama3D {
  constructor(parentGroup) {
    this.group = new THREE.Group();
    parentGroup.add(this.group);
    this.tileGroup = new THREE.Group();
    this.zoneGroup = new THREE.Group();
    this.furnitureGroup = new THREE.Group();
    this.group.add(this.tileGroup, this.zoneGroup, this.furnitureGroup);

    // Warm cozy ambient floor rug under Home Base so even day-0 looks inviting
    const rug = new THREE.Mesh(
      new THREE.CylinderGeometry(1.18, 1.24, 0.018, 40),
      new THREE.MeshStandardMaterial({
        color: 0x182548,
        emissive: 0x182f68,
        emissiveIntensity: 0.35,
        roughness: 0.85,
      })
    );
    rug.position.y = -0.012;
    this.group.add(rug);

    // Subtle glowing grid ring around the diorama
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.2, 1.24, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0x62f5ff,
        transparent: true,
        opacity: 0.35,
        side: THREE.DoubleSide,
      })
    );
    ring.position.y = 0.002;
    this.group.add(ring);

    this._tileGeo = new THREE.BoxGeometry(CELL_SIZE * 0.9, 0.022, CELL_SIZE * 0.9);
    this._coverGeo = new THREE.BoxGeometry(CELL_SIZE * 0.72, 0.18, CELL_SIZE * 0.72);
    this._pillarGeo = new THREE.CylinderGeometry(0.03, 0.05, 0.16, 12);
    this._lastSig = "";
  }

  setVisible(v) {
    this.group.visible = !!v;
  }

  sync(state) {
    const objs = state.house.objects || [];
    const walls = state.house.walls || [];
    const sig = Object.keys(state.house.cells).length + ":" + state.house.zones.length + ":" + objs.length + ":" + walls.length + ":" + (getFavoriteZone(state)?.id || "");
    if (sig === this._lastSig) return;
    this._lastSig = sig;

    while (this.tileGroup.children.length) this.tileGroup.remove(this.tileGroup.children[0]);
    while (this.zoneGroup.children.length) this.zoneGroup.remove(this.zoneGroup.children[0]);
    while (this.furnitureGroup.children.length) this.furnitureGroup.remove(this.furnitureGroup.children[0]);

    // Render explored floor tiles
    for (const [k, cell] of Object.entries(state.house.cells)) {
      const { x, z } = keyToWorld(k);
      const heat = Math.min(1, (cell.score || 1) / 14);
      const mat = new THREE.MeshStandardMaterial({
        color: cell.cover ? 0x3b2663 : 0x1e3866,
        emissive: cell.cover ? 0x9b5cff : 0x36d8ff,
        emissiveIntensity: 0.16 + heat * 0.32,
        roughness: 0.65,
      });
      const m = new THREE.Mesh(this._tileGeo, mat);
      m.position.set(x, -0.008, z);
      this.tileGroup.add(m);

      // Cozy translucent cover block for hiding/obstacle spots
      if (cell.cover || cell.obstacle) {
        const cov = new THREE.Mesh(
          this._coverGeo,
          new THREE.MeshStandardMaterial({
            color: 0x453075,
            emissive: 0xb77cff,
            emissiveIntensity: 0.25,
            transparent: true,
            opacity: 0.55,
            roughness: 0.5,
          })
        );
        cov.position.set(x, 0.09, z);
        this.tileGroup.add(cov);
      }
    }

    // Render tagged room & hiding zone lanterns
    const favId = getFavoriteZone(state)?.id;
    for (const zn of state.house.zones) {
      if (zn.kind === "base") continue;
      const isFav = zn.id === favId;
      const col = zn.kind === "hiding" ? 0xc58aff : isFav ? 0xffd978 : 0x5cf2ff;
      const lantern = new THREE.Mesh(
        this._pillarGeo,
        new THREE.MeshStandardMaterial({
          color: col,
          emissive: col,
          emissiveIntensity: 0.72,
          roughness: 0.25,
        })
      );
      lantern.position.set(zn.x, 0.08, zn.z);
      this.zoneGroup.add(lantern);
    }

    // Render learned walls as translucent glowing partitions
    for (const w of walls) {
      const len = Math.hypot(w.x2 - w.x1, w.z2 - w.z1);
      if (len < 0.25) continue;
      const wh = Math.min(0.65, (w.height || 1.6) * 0.28);
      const wallMesh = new THREE.Mesh(
        new THREE.BoxGeometry(len, wh, 0.03),
        new THREE.MeshStandardMaterial({ color: 0x2b4b7c, emissive: 0x4ad8ff, emissiveIntensity: 0.2, transparent: true, opacity: 0.45 })
      );
      wallMesh.position.set((w.x1 + w.x2) * 0.5, wh * 0.5, (w.z1 + w.z2) * 0.5);
      wallMesh.rotation.y = -Math.atan2(w.z2 - w.z1, w.x2 - w.x1);
      this.furnitureGroup.add(wallMesh);
    }

    // Rebuild cozy miniature 3D furniture models for learned room objects
    for (const o of objs) {
      const g = buildMiniFurniture(o);
      g.position.set(o.x, 0, o.z);
      g.rotation.y = o.yaw || 0;
      this.furnitureGroup.add(g);
    }
  }
}

function buildMiniFurniture(o) {
  const g = new THREE.Group();
  const s = 0.42; // cozy diorama scale
  const t = o.type || "custom";
  if (t === "couch" || t === "bed") {
    const col = t === "couch" ? 0x6b4c9a : 0x4f6ca8;
    const mat = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.25, roughness: 0.7 });
    const w = (o.width || 1.2) * s, d = (o.depth || 0.65) * s, h = (o.height || 0.42) * s;
    const base = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.7, d), mat);
    base.position.y = h * 0.35;
    const back = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.8, d * 0.24), mat);
    back.position.set(0, h * 0.72, -d * 0.38);
    g.add(base, back);
  } else if (t === "table" || t === "counter") {
    const mat = new THREE.MeshStandardMaterial({ color: 0x9c6e4b, emissive: 0x5c3c20, emissiveIntensity: 0.22, roughness: 0.6 });
    const w = (o.width || 0.9) * s, d = (o.depth || 0.55) * s, h = (o.height || 0.7) * s;
    const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.03, d), mat);
    top.position.y = h;
    g.add(top);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.024, h, 0.024), mat);
      leg.position.set(sx * (w * 0.42), h * 0.5, sz * (d * 0.42));
      g.add(leg);
    }
  } else if (t === "chair") {
    const mat = new THREE.MeshStandardMaterial({ color: 0x4a7ea8, emissive: 0x264d73, emissiveIntensity: 0.25 });
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.03, 0.2), mat); seat.position.y = 0.16;
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.03), mat); back.position.set(0, 0.26, -0.09);
    g.add(seat, back);
  } else if (t === "tv") {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.22, 0.025), new THREE.MeshStandardMaterial({ color: 0x111828, emissive: 0x45c8ff, emissiveIntensity: 0.55 }));
    frame.position.y = 0.24;
    const stand = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.06), new THREE.MeshStandardMaterial({ color: 0x25324a }));
    stand.position.y = 0.06;
    g.add(frame, stand);
  } else if (t === "doorway") {
    const mat = new THREE.MeshStandardMaterial({ color: 0x6bffc8, emissive: 0x6bffc8, emissiveIntensity: 0.55, transparent: true, opacity: 0.8 });
    const dw = Math.max(0.28, (o.width || 0.85) * s);
    const left = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.52, 0.04), mat); left.position.set(-dw * 0.5, 0.26, 0);
    const right = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.52, 0.04), mat); right.position.set(dw * 0.5, 0.26, 0);
    const top = new THREE.Mesh(new THREE.BoxGeometry(dw + 0.06, 0.035, 0.04), mat); top.position.set(0, 0.52, 0);
    g.add(left, right, top);
  } else if (t === "plant") {
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.05, 0.11, 10), new THREE.MeshStandardMaterial({ color: 0xb56345 }));
    pot.position.y = 0.055;
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), new THREE.MeshStandardMaterial({ color: 0x3ec986, emissive: 0x1a7549, emissiveIntensity: 0.35 }));
    leaf.position.y = 0.18;
    g.add(pot, leaf);
  } else if (t === "rug") {
    const rug = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.01, 0.32), new THREE.MeshStandardMaterial({ color: 0xd178a7, emissive: 0x702854, emissiveIntensity: 0.25 }));
    rug.position.y = 0.005;
    g.add(rug);
  } else {
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.18), new THREE.MeshStandardMaterial({ color: 0x67f3ff, emissive: 0x3a9db5, emissiveIntensity: 0.35 }));
    box.position.y = 0.08;
    g.add(box);
  }
  return g;
}

/**
 * Draw the live 2D House Exploration Minimap onto a canvas element.
 */
export function renderMinimap(canvas, state, userLocalPos, petLocalPos, hidePetDot = false) {
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);

  // Dark translucent radar backdrop
  ctx.fillStyle = "rgba(6, 13, 30, 0.85)";
  ctx.fillRect(0, 0, W, H);

  // Compute bounds to auto-fit the entire explored house
  let maxR = 1.6;
  for (const k of Object.keys(state.house.cells)) {
    const p = keyToWorld(k);
    maxR = Math.max(maxR, Math.abs(p.x) + 0.6, Math.abs(p.z) + 0.6);
  }
  for (const zn of state.house.zones) {
    maxR = Math.max(maxR, Math.abs(zn.x) + 0.6, Math.abs(zn.z) + 0.6);
  }
  const scale = (Math.min(W, H) * 0.44) / maxR;
  const cx = W * 0.5, cy = H * 0.5;
  const toX = (x) => cx + x * scale;
  const toY = (z) => cy + z * scale;

  // Subtle concentric range rings
  ctx.strokeStyle = "rgba(92, 242, 255, 0.12)";
  ctx.lineWidth = 1;
  for (let r = 1; r <= 3; r++) {
    ctx.beginPath();
    ctx.arc(cx, cy, (r * maxR / 3) * scale, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Draw learned spatial surfaces (floor vs raised furniture shading)
  const surfaces = state.house.surfaces || [];
  for (const s of surfaces) {
    if (!s.polygon || s.polygon.length < 3) continue;
    ctx.beginPath();
    ctx.moveTo(toX(s.polygon[0].x), toY(s.polygon[0].z));
    for (let i = 1; i < s.polygon.length; i++) ctx.lineTo(toX(s.polygon[i].x), toY(s.polygon[i].z));
    ctx.closePath();
    if (s.type === "floor") {
      ctx.fillStyle = "rgba(72, 215, 255, 0.14)";
      ctx.strokeStyle = "rgba(103, 243, 255, 0.3)";
    } else if (s.type === "couch") {
      ctx.fillStyle = "rgba(255, 178, 102, 0.34)";
      ctx.strokeStyle = "rgba(255, 200, 120, 0.78)";
    } else {
      ctx.fillStyle = "rgba(197, 140, 255, 0.34)";
      ctx.strokeStyle = "rgba(218, 168, 255, 0.78)";
    }
    ctx.lineWidth = 1.2;
    ctx.fill();
    ctx.stroke();
  }

  // Draw explored floor cells
  const tilePx = Math.max(4, CELL_SIZE * scale * 0.92);
  for (const [k, c] of Object.entries(state.house.cells)) {
    const p = keyToWorld(k);
    const alpha = Math.min(0.75, 0.24 + (c.visits || 1) * 0.08);
    ctx.fillStyle = c.cover ? `rgba(190, 125, 255, ${alpha})` : `rgba(82, 232, 255, ${alpha})`;
    ctx.fillRect(toX(p.x) - tilePx * 0.5, toY(p.z) - tilePx * 0.5, tilePx, tilePx);
  }

  // Walk trail
  const trail = state.house.trail;
  if (trail.length > 1) {
    ctx.strokeStyle = "rgba(130, 255, 220, 0.42)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(toX(trail[0].x), toY(trail[0].z));
    for (let i = 1; i < trail.length; i++) ctx.lineTo(toX(trail[i].x), toY(trail[i].z));
    ctx.stroke();
  }

  // Learned Rooms (subtle labels)
  ctx.font = "700 8px system-ui, sans-serif";
  ctx.textAlign = "center";
  for (const rm of (state.house.rooms || [])) {
    ctx.fillStyle = "rgba(103, 243, 255, 0.45)";
    ctx.fillText(rm.name.toUpperCase().slice(0, 14), toX(rm.cx), toY(rm.cz));
  }

  // Learned Walls
  ctx.strokeStyle = "rgba(190, 238, 255, 0.85)";
  ctx.lineWidth = 2.4;
  for (const w of (state.house.walls || [])) {
    ctx.beginPath();
    ctx.moveTo(toX(w.x1), toY(w.z1));
    ctx.lineTo(toX(w.x2), toY(w.z2));
    ctx.stroke();
  }

  // Labeled Room Objects (icons + doorway gaps)
  ctx.font = "11px system-ui, sans-serif";
  ctx.textAlign = "center";
  for (const o of (state.house.objects || [])) {
    const ox = toX(o.x), oy = toY(o.z);
    if (o.type === "doorway") {
      ctx.strokeStyle = "#6bffc8";
      ctx.lineWidth = 3;
      const hw = Math.max(6, (o.width || 0.85) * scale * 0.5);
      const ca = Math.cos(o.yaw || 0), sa = Math.sin(o.yaw || 0);
      ctx.beginPath();
      ctx.moveTo(ox - sa * hw, oy - ca * hw);
      ctx.lineTo(ox + sa * hw, oy + ca * hw);
      ctx.stroke();
    }
    ctx.fillText(iconForType(o.type), ox, oy + 4);
  }

  // Tagged Zones + Favorite Star
  const favId = getFavoriteZone(state)?.id;
  ctx.font = "600 9px system-ui, sans-serif";
  ctx.textAlign = "center";
  for (const zn of state.house.zones) {
    const px = toX(zn.x), py = toY(zn.z);
    ctx.fillStyle = zn.kind === "base" ? "#62f5ff" : zn.kind === "hiding" ? "#d59bff" : zn.id === favId ? "#ffd978" : "#80ffcb";
    ctx.beginPath();
    ctx.arc(px, py, zn.kind === "base" ? 4.5 : 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(235, 248, 255, 0.9)";
    const lbl = (zn.id === favId && zn.kind !== "base" ? "★ " : zn.kind === "hiding" ? "🙈 " : "") + zn.name;
    ctx.fillText(lbl.slice(0, 12), px, py - 6);
  }

  // User dot
  if (userLocalPos) {
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(toX(userLocalPos.x), toY(userLocalPos.z), 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Pet glowing dot (hidden during Hide-and-Seek!)
  if (!hidePetDot && petLocalPos) {
    const px = toX(petLocalPos.x), py = toY(petLocalPos.z);
    ctx.fillStyle = "rgba(255, 138, 210, 0.95)";
    ctx.beginPath();
    ctx.arc(px, py, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
}
