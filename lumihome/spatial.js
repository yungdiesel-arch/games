// LumiHome v1.4.0 — WebXR Spatial Recognition (Planes, Walls, Doorways, Surface Raycasting, Object Clustering & Hop Geometry)
import * as THREE from "./lib/three.module.min.js";
import { addJournal } from "./pet.js";

const _mat4 = new THREE.Matrix4();
const _v3 = new THREE.Vector3();
const _v3b = new THREE.Vector3();
const _plane = new THREE.Plane();
const _hit = new THREE.Vector3();

export const OBJECT_ICONS = {
  floor: "⬜", wall: "🧱", doorway: "🚪", couch: "🛋️", table: "🪵",
  chair: "🪑", bed: "🛏️", tv: "📺", counter: "🍽️", stairs: "🪜",
  rug: "🧶", plant: "🪴", custom: "🏷️",
};

export function iconForType(type) {
  return OBJECT_ICONS[String(type || "custom").toLowerCase()] || "🏷️";
}

export function polygonArea(pts) {
  if (!pts || pts.length < 3) return 0;
  let a = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    a += (pts[j].x + pts[i].x) * (pts[j].z - pts[i].z);
  }
  return Math.abs(a) * 0.5;
}

export function pointInPolygon(x, z, pts, margin = 0) {
  if (!pts || pts.length < 3) return false;
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i].x, zi = pts[i].z;
    const xj = pts[j].x, zj = pts[j].z;
    const intersect = ((zi > z) !== (zj > z)) && (x < ((xj - xi) * (z - zi)) / ((zj - zi) || 1e-9) + xi);
    if (intersect) inside = !inside;
  }
  if (inside || margin <= 0) return inside;
  return distToPolygonEdge(x, z, pts).dist <= margin;
}

export function distToPolygonEdge(x, z, pts) {
  let bestD2 = Infinity;
  let bestX = pts[0]?.x || 0, bestZ = pts[0]?.z || 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const ax = pts[j].x, az = pts[j].z;
    const bx = pts[i].x, bz = pts[i].z;
    const abx = bx - ax, abz = bz - az;
    const len2 = abx * abx + abz * abz || 1e-9;
    const t = Math.max(0, Math.min(1, ((x - ax) * abx + (z - az) * abz) / len2));
    const px = ax + abx * t, pz = az + abz * t;
    const dx = x - px, dz = z - pz;
    const d2 = dx * dx + dz * dz;
    if (d2 < bestD2) { bestD2 = d2; bestX = px; bestZ = pz; }
  }
  return { dist: Math.sqrt(bestD2), x: bestX, z: bestZ };
}

export function polygonCenter(pts) {
  if (!pts || !pts.length) return { x: 0, z: 0 };
  let sx = 0, sz = 0;
  for (const p of pts) { sx += p.x; sz += p.z; }
  return { x: sx / pts.length, z: sz / pts.length };
}

export function clampInsidePolygon(x, z, pts, inset = 0.08) {
  if (!pts || pts.length < 3) return { x, z };
  const c = polygonCenter(pts);
  if (pointInPolygon(x, z, pts, 0)) {
    const edge = distToPolygonEdge(x, z, pts);
    if (edge.dist >= inset) return { x, z };
    const dx = c.x - x, dz = c.z - z;
    const len = Math.hypot(dx, dz) || 1;
    const pull = Math.min(len * 0.5, inset - edge.dist);
    return { x: x + (dx / len) * pull, z: z + (dz / len) * pull };
  }
  const edge = distToPolygonEdge(x, z, pts);
  const dx = c.x - edge.x, dz = c.z - edge.z;
  const len = Math.hypot(dx, dz) || 1;
  const pull = Math.min(len * 0.5, inset);
  return { x: edge.x + (dx / len) * pull, z: edge.z + (dz / len) * pull };
}

export function classifyHeight(h) {
  if (h >= 0.65 && h <= 1.35) return { type: "table", label: "Table" };
  if (h >= 0.28 && h < 0.65) return { type: "couch", label: "Couch" };
  if (h >= 0.14 && h < 0.28) return { type: "step", label: "Low Perch" };
  return { type: "floor", label: "Floor" };
}

/** Distance from point (x,z) to segment (x1,z1)-(x2,z2) */
function distToSegment(x, z, x1, z1, x2, z2) {
  const dx = x2 - x1, dz = z2 - z1;
  const l2 = dx * dx + dz * dz || 1e-9;
  const t = Math.max(0, Math.min(1, ((x - x1) * dx + (z - z1) * dz) / l2));
  const px = x1 + t * dx, pz = z1 + t * dz;
  return { dist: Math.hypot(x - px, z - pz), px, pz };
}

export class SpatialWorld {
  constructor() {
    this.reset();
  }

  reset(refType = "local") {
    this.refType = refType;
    this.hasLocalFloor = refType === "local-floor";
    this.floorY = 0;
    this.floorSource = this.hasLocalFloor ? "local-floor" : "guess";
    this.floorConfirmed = false;
    this.planes = [];   // horizontal planes
    this.walls = [];    // vertical planes [{ id, x1, z1, x2, z2, nx, nz, bottomY, topY, width, height }]
    this.doorways = []; // geometry-detected doorway candidates [{ id, x, z, width, yaw }]
    this.scanProgress = this.hasLocalFloor ? 0.35 : 0.1;
    this._hitSamples = [];
    this._planeIds = new WeakMap();
    this._nextId = 1;
  }

  _idFor(xrPlane) {
    let id = this._planeIds.get(xrPlane);
    if (!id) { id = "p_" + (this._nextId++); this._planeIds.set(xrPlane, id); }
    return id;
  }

  /**
   * Process WebXR frame.detectedPlanes (horizontal floor/furniture + vertical walls + doorway gaps).
   */
  updateFromPlanes(frame, refSpace) {
    const detected = frame && frame.detectedPlanes;
    if (!detected || !refSpace) {
      return { recalibrated: false, floorY: this.floorY, planeCount: this.planes.length + this.walls.length };
    }

    const rawHoriz = [];
    const rawWalls = [];

    for (const plane of detected) {
      let pose = null;
      try { pose = frame.getPose(plane.planeSpace, refSpace); } catch { continue; }
      if (!pose) continue;

      _mat4.fromArray(pose.transform.matrix);
      const ny = _mat4.elements[5]; // local +Y normal in world space
      const isVertical = plane.orientation === "vertical" || Math.abs(ny) < 0.35;
      const srcPoly = plane.polygon || [];
      if (srcPoly.length < 3) continue;

      if (isVertical) {
        // Extract horizontal wall span along the plane's local X/Z in world coordinates
        const worldPts = [];
        let minY = Infinity, maxY = -Infinity;
        for (let i = 0; i < srcPoly.length; i++) {
          const pt = srcPoly[i];
          _v3.set(pt.x, pt.y || 0, pt.z).applyMatrix4(_mat4);
          worldPts.push({ x: _v3.x, y: _v3.y, z: _v3.z });
          if (_v3.y < minY) minY = _v3.y;
          if (_v3.y > maxY) maxY = _v3.y;
        }
        // Wall normal in XZ (from plane's local +Y axis)
        let nx = _mat4.elements[4], nz = _mat4.elements[6];
        const nLen = Math.hypot(nx, nz) || 1;
        nx /= nLen; nz /= nLen;
        // Tangent along wall in XZ
        const tx = -nz, tz = nx;
        const cx = _mat4.elements[12], cz = _mat4.elements[14];
        let minT = Infinity, maxT = -Infinity;
        for (const wp of worldPts) {
          const proj = (wp.x - cx) * tx + (wp.z - cz) * tz;
          if (proj < minT) minT = proj;
          if (proj > maxT) maxT = proj;
        }
        const width = maxT - minT;
        const height = maxY - minY;
        if (width >= 0.3 && height >= 0.5) {
          rawWalls.push({
            id: this._idFor(plane),
            x1: cx + tx * minT, z1: cz + tz * minT,
            x2: cx + tx * maxT, z2: cz + tz * maxT,
            nx, nz, tx, tz,
            cx, cz,
            bottomY: minY, topY: maxY,
            width, height,
          });
        }
        continue;
      }

      if (Math.abs(ny) < 0.78) continue;
      const py = _mat4.elements[13];
      const poly = [];
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (let i = 0; i < srcPoly.length; i++) {
        const pt = srcPoly[i];
        _v3.set(pt.x, pt.y || 0, pt.z).applyMatrix4(_mat4);
        poly.push({ x: _v3.x, z: _v3.z });
        if (_v3.x < minX) minX = _v3.x;
        if (_v3.x > maxX) maxX = _v3.x;
        if (_v3.z < minZ) minZ = _v3.z;
        if (_v3.z > maxZ) maxZ = _v3.z;
      }
      const area = polygonArea(poly);
      if (area < 0.04) continue;
      rawHoriz.push({
        id: this._idFor(plane),
        y: py,
        area,
        worldPoly: poly,
        centerWorld: polygonCenter(poly),
        minX, maxX, minZ, maxZ,
      });
    }

    let recalibrated = false;
    if (rawHoriz.length > 0) {
      const large = rawHoriz.filter((p) => p.area >= 0.25);
      const pool = large.length ? large : rawHoriz;
      pool.sort((a, b) => a.y - b.y);
      const floorCandidate = pool[0];
      const prevY = this.floorY;
      const prevConfirmed = this.floorConfirmed;

      if (!this.floorConfirmed || Math.abs(floorCandidate.y - prevY) > 0.06 || this.floorSource !== "plane") {
        this.floorY = floorCandidate.y;
        this.floorSource = "plane";
        this.floorConfirmed = true;
        this.scanProgress = 1;
        recalibrated = !prevConfirmed || Math.abs(this.floorY - prevY) > 0.06;
      }

      this.planes = rawHoriz.map((p) => {
        const h = p.y - this.floorY;
        const cls = classifyHeight(h);
        return { ...p, height: Math.max(0, h), type: cls.type, label: cls.label };
      });
    }

    this.walls = rawWalls;
    this.doorways = this._detectDoorwaysFromWalls(rawWalls);

    return { recalibrated, floorY: this.floorY, planeCount: this.planes.length + this.walls.length };
  }

  /**
   * Doorway geometry heuristic: find 0.65m - 1.20m gaps between roughly colinear floor-level wall segments.
   */
  _detectDoorwaysFromWalls(walls) {
    const doors = [];
    for (let i = 0; i < walls.length; i++) {
      const a = walls[i];
      if (a.bottomY > this.floorY + 0.45) continue;
      for (let j = i + 1; j < walls.length; j++) {
        const b = walls[j];
        if (b.bottomY > this.floorY + 0.45) continue;
        // Must have nearly parallel normals
        const dotN = Math.abs(a.nx * b.nx + a.nz * b.nz);
        if (dotN < 0.85) continue;
        // Must lie on nearly the same line (perpendicular distance < 0.35m)
        const perp = Math.abs((b.cx - a.cx) * a.nx + (b.cz - a.cz) * a.nz);
        if (perp > 0.35) continue;

        // Check closest pair of endpoints between wall a and wall b
        const endsA = [{ x: a.x1, z: a.z1 }, { x: a.x2, z: a.z2 }];
        const endsB = [{ x: b.x1, z: b.z1 }, { x: b.x2, z: b.z2 }];
        let bestD = Infinity, pA = endsA[0], pB = endsB[0];
        for (const ea of endsA) {
          for (const eb of endsB) {
            const d = Math.hypot(ea.x - eb.x, ea.z - eb.z);
            if (d < bestD) { bestD = d; pA = ea; pB = eb; }
          }
        }
        if (bestD >= 0.65 && bestD <= 1.22) {
          const mx = (pA.x + pB.x) * 0.5;
          const mz = (pA.z + pB.z) * 0.5;
          const yaw = Math.atan2(pB.x - pA.x, pB.z - pA.z);
          doors.push({
            id: "door_" + a.id + "_" + b.id,
            x: mx, z: mz,
            width: Math.round(bestD * 100) / 100,
            yaw,
          });
        }
      }
    }
    return doors;
  }

  observeHit(poseMatrixArray, camWorldY) {
    const hy = poseMatrixArray[13];
    if (typeof camWorldY === "number" && hy > camWorldY - 0.15) {
      return { recalibrated: false, floorY: this.floorY, hitType: "table", hitLabel: "Surface" };
    }
    let recalibrated = false;
    if (this.floorSource !== "plane") {
      this._hitSamples.push(hy);
      if (this._hitSamples.length > 16) this._hitSamples.shift();
      const sorted = this._hitSamples.slice().sort((a, b) => a - b);
      const lowY = sorted[Math.floor(sorted.length * 0.2)];
      this.scanProgress = Math.min(0.95, Math.max(this.scanProgress, 0.35 + this._hitSamples.length * 0.12));

      if (this._hitSamples.length >= 2) {
        const prevY = this.floorY;
        const prevConfirmed = this.floorConfirmed;
        if (!prevConfirmed || lowY < prevY - 0.08 || (this.floorSource === "guess" && Math.abs(lowY - prevY) > 0.08)) {
          this.floorY = lowY;
          this.floorSource = "hit";
          this.floorConfirmed = true;
          this.scanProgress = 1;
          recalibrated = !prevConfirmed || Math.abs(this.floorY - prevY) > 0.06;
        }
      }
    }
    const cls = classifyHeight(hy - this.floorY);
    return { recalibrated, floorY: this.floorY, hitType: cls.type, hitLabel: cls.label };
  }

  /**
   * Raycast world ray against horizontal planes AND vertical walls (nearest first), falling back to floorY.
   */
  raycastWorld(ray, homeRoot) {
    let best = null;
    let bestT = Infinity;

    for (const p of this.planes) {
      _plane.set(new THREE.Vector3(0, 1, 0), -p.y);
      if (!ray.intersectPlane(_plane, _hit)) continue;
      const dist = ray.origin.distanceTo(_hit);
      if (dist < 0.08 || dist > 8.0 || dist >= bestT) continue;
      if (!pointInPolygon(_hit.x, _hit.z, p.worldPoly, 0.05)) continue;
      bestT = dist;
      const localPoint = homeRoot ? homeRoot.worldToLocal(_hit.clone()) : _hit.clone();
      best = {
        worldPoint: _hit.clone(),
        localPoint,
        surfaceId: p.id,
        type: p.type,
        label: p.label,
        height: p.type === "floor" ? 0 : p.height,
        fromPlane: true,
      };
    }

    for (const w of this.walls) {
      const n = new THREE.Vector3(w.nx, 0, w.nz);
      _plane.setFromNormalAndCoplanarPoint(n, new THREE.Vector3(w.cx, this.floorY, w.cz));
      if (!ray.intersectPlane(_plane, _hit)) continue;
      const dist = ray.origin.distanceTo(_hit);
      if (dist < 0.08 || dist > 8.0 || dist >= bestT) continue;
      if (_hit.y < w.bottomY - 0.1 || _hit.y > w.topY + 0.1) continue;
      const seg = distToSegment(_hit.x, _hit.z, w.x1, w.z1, w.x2, w.z2);
      if (seg.dist > 0.18) continue;
      bestT = dist;
      const localPoint = homeRoot ? homeRoot.worldToLocal(_hit.clone()) : _hit.clone();
      best = {
        worldPoint: _hit.clone(),
        localPoint,
        surfaceId: w.id,
        type: "wall",
        label: "Wall",
        height: Math.max(0, _hit.y - this.floorY),
        fromPlane: true,
      };
    }

    if (best) return best;

    const fy = homeRoot ? homeRoot.position.y : this.floorY;
    _plane.set(new THREE.Vector3(0, 1, 0), -fy);
    if (!ray.intersectPlane(_plane, _hit)) return null;
    const dist = ray.origin.distanceTo(_hit);
    if (dist < 0.08 || dist > 8.0) return null;
    const localPoint = homeRoot ? homeRoot.worldToLocal(_hit.clone()) : _hit.clone();
    localPoint.y = 0;
    return {
      worldPoint: _hit.clone(),
      localPoint,
      surfaceId: null,
      type: "floor",
      label: "Floor",
      height: 0,
      fromPlane: false,
    };
  }

  /**
   * Persist learned surfaces, walls, and doorway candidates into state.house.
   */
  syncToHouseMemory(state, homeRoot) {
    if (!homeRoot) return;
    if (!Array.isArray(state.house.surfaces)) state.house.surfaces = [];
    if (!Array.isArray(state.house.walls)) state.house.walls = [];
    if (!Array.isArray(state.house.objects)) state.house.objects = [];
    if (!Array.isArray(state.house.rooms)) state.house.rooms = [];

    for (const p of this.planes) {
      const localPoly = p.worldPoly.map((pt) => {
        _v3b.set(pt.x, p.y, pt.z);
        homeRoot.worldToLocal(_v3b);
        return { x: Math.round(_v3b.x * 100) / 100, z: Math.round(_v3b.z * 100) / 100 };
      });
      const c = polygonCenter(localPoly);
      const height = p.type === "floor" ? 0 : Math.round(p.height * 100) / 100;
      const existing = state.house.surfaces.find(
        (s) => s.type === p.type && Math.hypot(s.cx - c.x, s.cz - c.z) < 0.45 && Math.abs((s.height || 0) - height) < 0.14
      );
      if (existing) {
        existing.cx = Math.round(c.x * 100) / 100;
        existing.cz = Math.round(c.z * 100) / 100;
        existing.height = height;
        existing.area = Math.round(p.area * 100) / 100;
        existing.polygon = localPoly;
        existing.label = p.label;
      } else {
        state.house.surfaces.push({
          id: p.id, type: p.type, label: p.label, height,
          cx: Math.round(c.x * 100) / 100, cz: Math.round(c.z * 100) / 100,
          area: Math.round(p.area * 100) / 100, polygon: localPoly,
        });
        if (state.house.surfaces.length > 24) state.house.surfaces.shift();
      }
    }

    // Persist walls in Home-Base-local coordinates
    for (const w of this.walls) {
      const p1 = homeRoot.worldToLocal(new THREE.Vector3(w.x1, this.floorY, w.z1));
      const p2 = homeRoot.worldToLocal(new THREE.Vector3(w.x2, this.floorY, w.z2));
      const mx = (p1.x + p2.x) * 0.5, mz = (p1.z + p2.z) * 0.5;
      const ex = state.house.walls.find((ew) => Math.hypot((ew.x1 + ew.x2) * 0.5 - mx, (ew.z1 + ew.z2) * 0.5 - mz) < 0.45);
      const entry = {
        id: w.id,
        x1: Math.round(p1.x * 100) / 100, z1: Math.round(p1.z * 100) / 100,
        x2: Math.round(p2.x * 100) / 100, z2: Math.round(p2.z * 100) / 100,
        height: Math.round(w.height * 100) / 100,
      };
      if (ex) Object.assign(ex, entry);
      else {
        state.house.walls.push(entry);
        if (state.house.walls.length > 24) state.house.walls.shift();
      }
    }

    // Promote geometry doorway candidates into clustered room objects
    for (const d of this.doorways) {
      const lp = homeRoot.worldToLocal(new THREE.Vector3(d.x, this.floorY, d.z));
      SpatialWorld.upsertObject(state, {
        type: "doorway",
        label: "Doorway",
        source: "auto",
        confidence: 0.72,
        x: lp.x, y: 0, z: lp.z,
        width: d.width,
        depth: 0.2,
        height: 2.0,
        yaw: d.yaw - homeRoot.rotation.y,
      });
    }
  }

  /**
   * Cluster & persist a recognized room object (auto or manual).
   * Manual labels ALWAYS override auto ones within 0.65m!
   */
  static upsertObject(state, det) {
    if (!Array.isArray(state.house.objects)) state.house.objects = [];
    const objs = state.house.objects;
    const isManual = det.source === "manual";
    const x = Math.round((det.x || 0) * 100) / 100;
    const y = Math.round((det.y || 0) * 100) / 100;
    const z = Math.round((det.z || 0) * 100) / 100;
    const room = det.room || SpatialWorld.roomAt(state, x, z) || "";

    // If auto, never overwrite a nearby manual object
    if (!isManual) {
      const manualNearby = objs.find((o) => o.source === "manual" && Math.hypot(o.x - x, o.z - z) < 0.65);
      if (manualNearby) return { obj: manualNearby, isNew: false };
    }

    // Find matching cluster (same type within 0.65m, or if manual, replace any auto within 0.55m)
    let match = objs.find((o) =>
      (o.type === det.type && Math.hypot(o.x - x, o.z - z) < 0.65) ||
      (isManual && o.source === "auto" && Math.hypot(o.x - x, o.z - z) < 0.55)
    );

    if (match) {
      if (isManual) {
        Object.assign(match, {
          type: det.type, label: det.label || match.label, source: "manual",
          confidence: 1.0, x, y, z,
          width: det.width || match.width || 0.7,
          depth: det.depth || match.depth || 0.5,
          height: det.height || match.height || 0.5,
          yaw: det.yaw != null ? det.yaw : (match.yaw || 0),
          room: room || match.room || "",
          lastSeen: Date.now(),
        });
      } else {
        const w = Math.min(0.35, 1 / ((match.hits || 1) + 1));
        match.x = Math.round((match.x * (1 - w) + x * w) * 100) / 100;
        match.y = Math.round((match.y * (1 - w) + y * w) * 100) / 100;
        match.z = Math.round((match.z * (1 - w) + z * w) * 100) / 100;
        match.confidence = Math.round(Math.max(match.confidence || 0.5, det.confidence || 0.5) * 100) / 100;
        match.hits = (match.hits || 1) + 1;
        match.lastSeen = Date.now();
        if (room && !match.room) match.room = room;
      }
      return { obj: match, isNew: false };
    }

    const obj = {
      id: "obj_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
      type: det.type || "custom",
      label: det.label || "Object",
      source: isManual ? "manual" : "auto",
      confidence: isManual ? 1.0 : Math.round((det.confidence || 0.6) * 100) / 100,
      x, y, z,
      width: det.width || (det.type === "couch" || det.type === "bed" ? 1.3 : det.type === "table" ? 1.0 : 0.6),
      depth: det.depth || (det.type === "bed" ? 1.5 : 0.6),
      height: det.height || (det.type === "table" ? 0.72 : det.type === "couch" ? 0.45 : det.type === "tv" ? 0.6 : 0.5),
      yaw: det.yaw || 0,
      room,
      hits: 1,
      lastSeen: Date.now(),
    };
    objs.push(obj);
    if (objs.length > 36) {
      const autoIdx = objs.findIndex((o) => o.source === "auto");
      if (autoIdx >= 0) objs.splice(autoIdx, 1);
    }

    const where = room ? " in " + room : "";
    addJournal(state, iconForType(obj.type), `Discovered ${obj.label}${where}!`);
    return { obj, isNew: true };
  }

  /** Assign a named Room area at local (x, z) */
  static assignRoom(state, name, x, z, radius = 1.6) {
    if (!Array.isArray(state.house.rooms)) state.house.rooms = [];
    const clean = String(name || "").trim().slice(0, 22);
    if (!clean) return null;
    let r = state.house.rooms.find((rm) => rm.name.toLowerCase() === clean.toLowerCase());
    if (r) {
      r.cx = Math.round(x * 100) / 100;
      r.cz = Math.round(z * 100) / 100;
      r.radius = radius;
    } else {
      r = { id: "rm_" + Date.now().toString(36), name: clean, cx: Math.round(x * 100) / 100, cz: Math.round(z * 100) / 100, radius };
      state.house.rooms.push(r);
      addJournal(state, "🏠", `Mapped the ${clean} area!`);
    }
    // Tag nearby objects with this room name
    for (const o of (state.house.objects || [])) {
      if (Math.hypot(o.x - r.cx, o.z - r.cz) <= r.radius) o.room = clean;
    }
    return r;
  }

  static roomAt(state, x, z) {
    const rooms = (state.house && state.house.rooms) || [];
    let best = null, bestD = Infinity;
    for (const r of rooms) {
      const d = Math.hypot(r.cx - x, r.cz - z);
      if (d <= (r.radius || 1.6) && d < bestD) { bestD = d; best = r.name; }
    }
    return best;
  }

  /** Prevent pet from walking through walls unless passing through a doorway */
  static resolveWallCollision(state, prevX, prevZ, nx, nz) {
    const walls = (state.house && state.house.walls) || [];
    if (!walls.length) return { x: nx, z: nz };
    const doors = (state.house.objects || []).filter((o) => o.type === "doorway");
    for (const d of doors) {
      if (Math.hypot(nx - d.x, nz - d.z) < Math.max(0.55, (d.width || 0.9) * 0.6)) {
        return { x: nx, z: nz }; // walking cleanly through doorway!
      }
    }
    for (const w of walls) {
      const seg = distToSegment(nx, nz, w.x1, w.z1, w.x2, w.z2);
      if (seg.dist < 0.16) {
        return { x: prevX, z: prevZ };
      }
    }
    return { x: nx, z: nz };
  }

  static findRaisedSurfaceAt(state, x, z, targetY = null) {
    const surfs = (state.house && state.house.surfaces) || [];
    let best = null;
    for (const s of surfs) {
      if (s.type === "floor" || (s.height || 0) < 0.14) continue;
      if (!pointInPolygon(x, z, s.polygon, 0.06)) continue;
      if (targetY != null && Math.abs(s.height - targetY) > 0.25) continue;
      if (!best || s.height > best.height) best = s;
    }
    return best;
  }

  static approachPointForSurface(fromX, fromZ, surface, standoff = 0.22) {
    const edge = distToPolygonEdge(fromX, fromZ, surface.polygon);
    const dx = edge.x - surface.cx, dz = edge.z - surface.cz;
    const len = Math.hypot(dx, dz) || 1;
    return {
      floorEdge: { x: edge.x + (dx / len) * standoff, z: edge.z + (dz / len) * standoff },
      topEdge: clampInsidePolygon(edge.x, edge.z, surface.polygon, 0.1),
    };
  }
}
