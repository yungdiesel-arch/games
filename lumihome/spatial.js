// LumiHome v1.5.0 — Spatial Recognition (Hit-Test Surface Mapping + Convex Hulls + Optional Plane-Detection Bonus)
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
  rug: "🧶", plant: "🪴", photo: "🖼️", window: "🪟", lamp: "💡",
  shelf: "📚", cabinet: "🗄️", mirror: "🪞", clock: "🕒", book: "📖",
  kitchen: "🍳", bath: "🛁", laptop: "💻", pillow: "🛋️", fireplace: "🔥",
  person: "👤", pet: "🐾", custom: "🏷️",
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

/** 2D Convex Hull (Andrew's monotone chain) over [{x, z}, ...] */
export function convexHull2D(points) {
  if (!points || points.length < 3) return points ? points.slice() : [];
  const pts = points.slice().sort((a, b) => (a.x - b.x) || (a.z - b.z));
  const cross = (o, a, b) => (a.x - o.x) * (b.z - o.z) - (a.z - o.z) * (b.x - o.x);
  const lower = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  upper.pop();
  lower.pop();
  const hull = lower.concat(upper);
  return hull.length >= 3 ? hull : points.slice(0, 3);
}

/** Fallback small padded rectangle around a cluster centroid when < 3 spread points */
function paddedBoxPoly(cx, cz, half = 0.22) {
  return [
    { x: cx - half, z: cz - half },
    { x: cx + half, z: cz - half },
    { x: cx + half, z: cz + half },
    { x: cx - half, z: cz + half },
  ];
}

export function pointInPolygon(x, z, pts, margin = 0) {
  if (!pts || pts.length < 3) return false;
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i].x, zi = pts[i].z;
    const xj = pts[j].x, zj = pts[j].z;
    const intersect = ((zi > z) !== (zj > z)) && (x < ((xj - xi) * (z - zi)) / ((zj - zi)) + xi);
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

/** Classify height above floorY (+ optional footprint area to distinguish Chair from Couch) */
export function classifyHeight(h, area = 0.6) {
  if (h >= 0.65 && h <= 1.35) return { type: "table", label: "Table" };
  if (h >= 0.28 && h < 0.65) {
    if (h >= 0.38 && h <= 0.56 && area > 0 && area < 0.38) return { type: "chair", label: "Chair" };
    return { type: "couch", label: "Couch" };
  }
  if (h >= 0.14 && h < 0.28) return { type: "step", label: "Low Perch" };
  return { type: "floor", label: "Floor" };
}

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
    this.planesSupported = null; // null = unknown yet, true/false once XR frame seen
    this.planes = [];        // combined horizontal surfaces (plane-detection + hit-test clusters)
    this._xrPlanes = [];     // bonus surfaces from plane-detection when available
    this._hitClusters = [];  // hit-test clustered surfaces [{ id, y, pts, worldPoly, area, type, label, announced, cx, cz }]
    this._wallClusters = []; // vertical hit-test wall clusters
    this.hitPointCount = 0;
    this.walls = [];
    this.doorways = [];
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
   * Primary v1.5.0 surface builder: works WITHOUT plane-detection!
   * Accumulates WebXR hit-test poses (with normals), clusters horizontal hits into
   * Floor / Couch / Chair / Table convex-hull footprints, and vertical hits into Walls.
   * Returns { recalibrated, floorY, hitType, hitLabel, discovered }.
   */
  addHitPoint(poseMatrixArray, camWorldY) {
    const hx = poseMatrixArray[12];
    const hy = poseMatrixArray[13];
    const hz = poseMatrixArray[14];
    const nx = poseMatrixArray[4];
    const ny = poseMatrixArray[5];
    const nz = poseMatrixArray[6];

    // Ignore ceiling / above-camera hits
    if (typeof camWorldY === "number" && hy > camWorldY + 0.15) {
      return { recalibrated: false, floorY: this.floorY, hitType: "wall", hitLabel: "Surface", discovered: null };
    }

    this.hitPointCount++;
    const isVertical = Math.abs(ny) < 0.38;
    if (isVertical) {
      this._addVerticalHit(hx, hy, hz, nx, nz);
      return { recalibrated: false, floorY: this.floorY, hitType: "wall", hitLabel: "Wall", discovered: null };
    }

    // Horizontal hit: calibrate floorY from lowest cluster if plane-detection hasn't confirmed floor
    let recalibrated = false;
    if (this.floorSource !== "plane") {
      this._hitSamples.push(hy);
      if (this._hitSamples.length > 24) this._hitSamples.shift();
      const sorted = this._hitSamples.slice().sort((a, b) => a - b);
      const lowY = sorted[Math.floor(sorted.length * 0.15)];
      this.scanProgress = Math.min(0.95, Math.max(this.scanProgress, 0.35 + this._hitSamples.length * 0.08));

      if (this._hitSamples.length >= 2) {
        const prevY = this.floorY;
        const prevConfirmed = this.floorConfirmed;
        if (!prevConfirmed || lowY < prevY - 0.07 || (this.floorSource === "guess" && Math.abs(lowY - prevY) > 0.07)) {
          this.floorY = lowY;
          this.floorSource = "hit";
          this.floorConfirmed = true;
          this.scanProgress = 1;
          recalibrated = !prevConfirmed || Math.abs(this.floorY - prevY) > 0.06;
        }
      }
    }

    // Cluster horizontal hit point by height band (<= 0.14m) and XZ proximity (<= 0.58m)
    let cluster = null;
    let bestD = Infinity;
    for (const c of this._hitClusters) {
      if (Math.abs(c.y - hy) > 0.14) continue;
      // Check distance to cluster centroid or any point
      const d = Math.hypot(c.cx - hx, c.cz - hz);
      if (d <= 0.95 && d < bestD) { bestD = d; cluster = c; }
      else if (c.pts.some((p) => Math.hypot(p.x - hx, p.z - hz) <= 0.85)) {
        if (d < bestD) { bestD = d; cluster = c; }
      }
    }

    if (!cluster) {
      cluster = {
        id: "hc_" + (this._nextId++),
        y: hy,
        pts: [{ x: hx, z: hz }],
        cx: hx, cz: hz,
        worldPoly: paddedBoxPoly(hx, hz, 0.22),
        area: 0.19,
        height: Math.max(0, hy - this.floorY),
        type: "floor",
        label: "Floor",
        announced: false,
      };
      this._hitClusters.push(cluster);
      if (this._hitClusters.length > 28) this._hitClusters.shift();
    } else {
      // Avoid duplicate dense points (< 4cm apart)
      if (!cluster.pts.some((p) => Math.hypot(p.x - hx, p.z - hz) < 0.04)) {
        cluster.pts.push({ x: hx, z: hz });
        if (cluster.pts.length > 60) cluster.pts.shift();
      }
      const n = cluster.pts.length;
      cluster.y = cluster.y * 0.85 + hy * 0.15;
      let sx = 0, sz = 0;
      for (const p of cluster.pts) { sx += p.x; sz += p.z; }
      cluster.cx = sx / n;
      cluster.cz = sz / n;
      if (n >= 3) {
        const hull = convexHull2D(cluster.pts);
        const area = polygonArea(hull);
        if (area >= 0.04) {
          cluster.worldPoly = hull;
          cluster.area = area;
        } else {
          cluster.worldPoly = paddedBoxPoly(cluster.cx, cluster.cz, 0.24);
          cluster.area = 0.23;
        }
      }
    }

    // Reclassify all hit clusters relative to current floorY
    let discovered = null;
    for (const c of this._hitClusters) {
      const h = Math.max(0, c.y - this.floorY);
      const cls = classifyHeight(h, c.area);
      c.height = h;
      c.type = cls.type;
      c.label = cls.label;
      if (!c.announced && c.type !== "floor" && c.pts.length >= 3) {
        c.announced = true;
        discovered = { id: c.id, type: c.type, label: c.label, height: Math.round(c.height * 100) / 100, cx: c.cx, cz: c.cz, area: c.area };
      }
    }

    this._rebuildCombinedPlanes();
    const cls = classifyHeight(hy - this.floorY, cluster.area);
    return { recalibrated, floorY: this.floorY, hitType: cls.type, hitLabel: cls.label, discovered };
  }

  _addVerticalHit(hx, hy, hz, nx, nz) {
    const nLen = Math.hypot(nx, nz) || 1;
    nx /= nLen; nz /= nLen;
    let wc = this._wallClusters.find((w) => Math.abs(w.nx * nx + w.nz * nz) > 0.85 && Math.hypot(w.cx - hx, w.cz - hz) < 1.1);
    if (!wc) {
      const tx = -nz, tz = nx;
      wc = {
        id: "hw_" + (this._nextId++),
        nx, nz, tx, tz, cx: hx, cz: hz,
        pts: [{ x: hx, y: hy, z: hz }],
        x1: hx - tx * 0.25, z1: hz - tz * 0.25,
        x2: hx + tx * 0.25, z2: hz + tz * 0.25,
        bottomY: hy - 0.4, topY: hy + 0.6, width: 0.5, height: 1.0,
      };
      this._wallClusters.push(wc);
      if (this._wallClusters.length > 16) this._wallClusters.shift();
    } else {
      wc.pts.push({ x: hx, y: hy, z: hz });
      if (wc.pts.length > 30) wc.pts.shift();
      let minT = Infinity, maxT = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const p of wc.pts) {
        const proj = (p.x - wc.cx) * wc.tx + (p.z - wc.cz) * wc.tz;
        if (proj < minT) minT = proj;
        if (proj > maxT) maxT = proj;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
      wc.x1 = wc.cx + wc.tx * minT; wc.z1 = wc.cz + wc.tz * minT;
      wc.x2 = wc.cx + wc.tx * maxT; wc.z2 = wc.cz + wc.tz * maxT;
      wc.width = Math.max(0.4, maxT - minT);
      wc.bottomY = Math.min(this.floorY, minY);
      wc.topY = Math.max(minY + 1.0, maxY);
      wc.height = wc.topY - wc.bottomY;
    }
    this._rebuildWalls();
  }

  _rebuildCombinedPlanes() {
    // Prefer XR plane-detection surfaces when present, plus any hit-test clusters not covered by an XR plane
    const combined = this._xrPlanes.slice();
    for (const c of this._hitClusters) {
      if (c.pts.length < 2 && c.type !== "floor") continue;
      const covered = combined.some((p) => Math.abs(p.y - c.y) < 0.14 && pointInPolygon(c.cx, c.cz, p.worldPoly, 0.15));
      if (!covered) {
        combined.push({
          id: c.id,
          y: c.y,
          height: c.height,
          type: c.type,
          label: c.label,
          area: c.area,
          worldPoly: c.worldPoly,
          centerWorld: { x: c.cx, z: c.cz },
          fromHitCluster: true,
        });
      }
    }
    this.planes = combined;
  }

  _rebuildWalls() {
    const all = (this._xrWalls || []).concat(this._wallClusters.filter((w) => w.pts.length >= 2));
    this.walls = all;
    this.doorways = this._detectDoorwaysFromWalls(all);
  }

  /** Bonus path when WebXR plane-detection IS enabled (e.g. Chrome flag or headset) */
  updateFromPlanes(frame, refSpace) {
    if (!frame || !("detectedPlanes" in frame) || frame.detectedPlanes == null) {
      this.planesSupported = false;
      return { recalibrated: false, floorY: this.floorY, planeCount: 0, supported: false };
    }
    this.planesSupported = true;
    const detected = frame.detectedPlanes;
    if (!refSpace) return { recalibrated: false, floorY: this.floorY, planeCount: this._xrPlanes.length, supported: true };

    const rawHoriz = [];
    const rawWalls = [];

    for (const plane of detected) {
      let pose = null;
      try { pose = frame.getPose(plane.planeSpace, refSpace); } catch { continue; }
      if (!pose) continue;

      _mat4.fromArray(pose.transform.matrix);
      const ny = _mat4.elements[5];
      const isVertical = plane.orientation === "vertical" || Math.abs(ny) < 0.35;
      const srcPoly = plane.polygon || [];
      if (srcPoly.length < 3) continue;

      if (isVertical) {
        const worldPts = [];
        let minY = Infinity, maxY = -Infinity;
        for (let i = 0; i < srcPoly.length; i++) {
          const pt = srcPoly[i];
          _v3.set(pt.x, pt.y || 0, pt.z).applyMatrix4(_mat4);
          worldPts.push({ x: _v3.x, y: _v3.y, z: _v3.z });
          if (_v3.y < minY) minY = _v3.y;
          if (_v3.y > maxY) maxY = _v3.y;
        }
        let nx = _mat4.elements[4], nz = _mat4.elements[6];
        const nLen = Math.hypot(nx, nz) || 1;
        nx /= nLen; nz /= nLen;
        const tx = -nz, tz = nx;
        const cx = _mat4.elements[12], cz = _mat4.elements[14];
        let minT = Infinity, maxT = -Infinity;
        for (const wp of worldPts) {
          const proj = (wp.x - cx) * tx + (wp.z - cz) * tz;
          if (proj < minT) minT = proj;
          if (proj > maxT) maxT = proj;
        }
        const width = maxT - minT, height = maxY - minY;
        if (width >= 0.3 && height >= 0.5) {
          rawWalls.push({
            id: this._idFor(plane),
            x1: cx + tx * minT, z1: cz + tz * minT,
            x2: cx + tx * maxT, z2: cz + tz * maxT,
            nx, nz, tx, tz, cx, cz, bottomY: minY, topY: maxY, width, height,
          });
        }
        continue;
      }

      if (Math.abs(ny) < 0.78) continue;
      const py = _mat4.elements[13];
      const poly = [];
      for (let i = 0; i < srcPoly.length; i++) {
        const pt = srcPoly[i];
        _v3.set(pt.x, pt.y || 0, pt.z).applyMatrix4(_mat4);
        poly.push({ x: _v3.x, z: _v3.z });
      }
      const area = polygonArea(poly);
      if (area < 0.04) continue;
      rawHoriz.push({ id: this._idFor(plane), y: py, area, worldPoly: poly, centerWorld: polygonCenter(poly) });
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
      this._xrPlanes = rawHoriz.map((p) => {
        const h = p.y - this.floorY;
        const cls = classifyHeight(h, p.area);
        return { ...p, height: Math.max(0, h), type: cls.type, label: cls.label };
      });
    }

    this._xrWalls = rawWalls;
    this._rebuildCombinedPlanes();
    this._rebuildWalls();
    return { recalibrated, floorY: this.floorY, planeCount: this._xrPlanes.length + rawWalls.length, supported: true };
  }

  _detectDoorwaysFromWalls(walls) {
    const doors = [];
    for (let i = 0; i < walls.length; i++) {
      const a = walls[i];
      if (a.bottomY > this.floorY + 0.45) continue;
      for (let j = i + 1; j < walls.length; j++) {
        const b = walls[j];
        if (b.bottomY > this.floorY + 0.45) continue;
        const dotN = Math.abs(a.nx * b.nx + a.nz * b.nz);
        if (dotN < 0.85) continue;
        const perp = Math.abs((b.cx - a.cx) * a.nx + (b.cz - a.cz) * a.nz);
        if (perp > 0.35) continue;
        const endsA = [{ x: a.x1, z: a.z1 }, { x: a.x2, z: a.z2 }];
        const endsB = [{ x: b.x1, z: b.z1 }, { x: b.x2, z: b.z2 }];
        let bestD = Infinity, pA = endsA[0], pB = endsB[0];
        for (const ea of endsA) for (const eb of endsB) {
          const d = Math.hypot(ea.x - eb.x, ea.z - eb.z);
          if (d < bestD) { bestD = d; pA = ea; pB = eb; }
        }
        if (bestD >= 0.65 && bestD <= 1.22) {
          doors.push({
            id: "door_" + a.id + "_" + b.id,
            x: (pA.x + pB.x) * 0.5, z: (pA.z + pB.z) * 0.5,
            width: Math.round(bestD * 100) / 100,
            yaw: Math.atan2(pB.x - pA.x, pB.z - pA.z),
          });
        }
      }
    }
    return doors;
  }

  /** Summary counts of discovered surfaces for diagnostics & Scan Room */
  getSurfaceCounts() {
    let floor = 0, couch = 0, table = 0, chair = 0;
    for (const p of this.planes) {
      if (p.type === "floor") floor++;
      else if (p.type === "couch") couch++;
      else if (p.type === "table") table++;
      else if (p.type === "chair") chair++;
    }
    return { floor, couch, table, chair, total: this.planes.length };
  }

  raycastWorld(ray, homeRoot) {
    let best = null;
    let bestT = Infinity;

    for (const p of this.planes) {
      _plane.set(new THREE.Vector3(0, 1, 0), -p.y);
      if (!ray.intersectPlane(_plane, _hit)) continue;
      const dist = ray.origin.distanceTo(_hit);
      if (dist < 0.08 || dist > 8.0 || dist >= bestT) continue;
      if (!pointInPolygon(_hit.x, _hit.z, p.worldPoly, 0.08)) continue;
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
        (s) => s.type === p.type && Math.hypot(s.cx - c.x, s.cz - c.z) < 0.5 && Math.abs((s.height || 0) - height) < 0.16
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

      // Auto-create persistent room object for discovered raised furniture (even without ML!)
      if (p.type === "couch" || p.type === "table" || p.type === "chair") {
        SpatialWorld.upsertObject(state, {
          type: p.type,
          label: p.label,
          source: "auto",
          confidence: 0.78,
          x: c.x, y: 0, z: c.z,
          height,
          width: Math.max(0.45, Math.min(1.8, Math.sqrt(Math.max(0.2, p.area)))),
          depth: Math.max(0.4, Math.min(1.1, Math.sqrt(Math.max(0.16, p.area)))),
        });
      }
    }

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

    for (const d of this.doorways) {
      const lp = homeRoot.worldToLocal(new THREE.Vector3(d.x, this.floorY, d.z));
      SpatialWorld.upsertObject(state, {
        type: "doorway", label: "Doorway", source: "auto", confidence: 0.72,
        x: lp.x, y: 0, z: lp.z, width: d.width, depth: 0.2, height: 2.0,
        yaw: d.yaw - homeRoot.rotation.y,
      });
    }
  }

  static upsertObject(state, det) {
    // Privacy: NEVER store Person as permanent furniture
    if (det.isPerson || det.type === "person") return { obj: null, isNew: false };
    if (!Array.isArray(state.house.objects)) state.house.objects = [];
    const objs = state.house.objects;
    const isManual = det.source === "manual";
    const x = Math.round((det.x || 0) * 100) / 100;
    const y = Math.round((det.y || 0) * 100) / 100;
    const z = Math.round((det.z || 0) * 100) / 100;
    const now = Date.now();
    const room = det.room || SpatialWorld.roomAt(state, x, z) || "";

    // Class-aware 3D dedup radius: larger for couches/beds/tables so same piece isn't double-counted
    const bigTypes = new Set(["couch", "bed", "table", "counter", "cabinet", "stairs"]);
    const dedupR = bigTypes.has(det.type) ? 0.85 : 0.52;

    // If auto, never overwrite a nearby manual object — instead update lastSeen/sightings & keep user's name!
    if (!isManual) {
      const manualNearby = objs.find((o) => o.source === "manual" && Math.hypot(o.x - x, o.z - z) < dedupR);
      if (manualNearby) {
        manualNearby.lastSeen = now;
        manualNearby.sightings = (manualNearby.sightings || 1) + 1;
        return { obj: manualNearby, isNew: false };
      }
    }

    let match = objs.find((o) =>
      (o.type === det.type && Math.hypot(o.x - x, o.z - z) < dedupR) ||
      (o.label && det.label && o.label.toLowerCase() === det.label.toLowerCase() && Math.hypot(o.x - x, o.z - z) < dedupR) ||
      (isManual && o.source === "auto" && Math.hypot(o.x - x, o.z - z) < 0.6) ||
      (!isManual && det.fromML && o.source === "auto" && Math.hypot(o.x - x, o.z - z) < 0.55)
    );

    if (match) {
      if (isManual) {
        Object.assign(match, {
          type: det.type, label: det.label || match.label, source: "manual", manualName: true,
          confidence: 1.0, x, y, z,
          width: det.width || match.width || 0.7,
          depth: det.depth || match.depth || 0.5,
          height: det.height || match.height || 0.5,
          yaw: det.yaw != null ? det.yaw : (match.yaw || 0),
          room: room || match.room || "",
          lastSeen: now,
          sightings: (match.sightings || 1) + 1,
        });
      } else {
        // Multi-viewpoint 3D ray fusion: weighted average across sightings from different camera viewpoints
        const n = (match.sightings || match.hits || 1) + 1;
        const w = Math.min(0.4, 1 / n);
        match.x = Math.round((match.x * (1 - w) + x * w) * 100) / 100;
        match.y = Math.round((match.y * (1 - w) + y * w) * 100) / 100;
        match.z = Math.round((match.z * (1 - w) + z * w) * 100) / 100;
        if (det.width) match.width = Math.round(((match.width || det.width) * (1 - w) + det.width * w) * 100) / 100;
        if (det.fromML && !match.manualName) { match.type = det.type; match.label = det.label; }
        match.confidence = Math.round(Math.max(match.confidence || 0.5, det.confidence || 0.5) * 100) / 100;
        match.hits = (match.hits || 1) + 1;
        match.sightings = n;
        match.lastSeen = now;
        if (room && !match.room) match.room = room;
      }
      SpatialWorld.inferRoomsAndGraph(state);
      return { obj: match, isNew: false };
    }

    const obj = {
      id: "obj_" + now.toString(36) + Math.random().toString(36).slice(2, 5),
      type: det.type || "custom",
      label: det.label || "Object",
      source: isManual ? "manual" : "auto",
      manualName: isManual,
      confidence: isManual ? 1.0 : Math.round((det.confidence || 0.6) * 100) / 100,
      x, y, z,
      width: det.width || (det.type === "couch" || det.type === "bed" ? 1.3 : det.type === "table" ? 1.0 : 0.55),
      depth: det.depth || (det.type === "bed" ? 1.5 : 0.55),
      height: det.height || (det.type === "table" ? 0.72 : det.type === "couch" ? 0.45 : det.type === "chair" ? 0.46 : 0.5),
      yaw: det.yaw || 0,
      room,
      hits: 1,
      sightings: 1,
      firstSeen: now,
      lastSeen: now,
      hasThumb: false,
    };
    objs.push(obj);
    if (objs.length > 60) {
      const autoIdx = objs.findIndex((o) => o.source === "auto");
      if (autoIdx >= 0) objs.splice(autoIdx, 1);
    }

    SpatialWorld.inferRoomsAndGraph(state);
    const finalRoom = obj.room || SpatialWorld.roomAt(state, obj.x, obj.z) || "";
    if (finalRoom) obj.room = finalRoom;
    const where = finalRoom ? " in " + finalRoom : "";
    addJournal(state, iconForType(obj.type), `Discovered ${obj.label}${where}!`);
    return { obj, isNew: true };
  }

  /**
   * Auto-classify room types (Kitchen, Bedroom, Living Room, Bathroom, Office, Hallway)
   * from object semantics + parallel-wall corridor geometry, and connect rooms via Doorways!
   */
  static inferRoomsAndGraph(state) {
    if (!Array.isArray(state.house.rooms)) state.house.rooms = [];
    const objs = state.house.objects || [];
    const walls = state.house.walls || [];

    const rules = [
      { room: "Kitchen", match: (o) => o.type === "kitchen" || /fridge|refrigerator|oven|microwave|sink|dishwasher|stove/i.test(o.label) },
      { room: "Bedroom", match: (o) => o.type === "bed" || /bed|nightstand|wardrobe/i.test(o.label) },
      { room: "Living Room", match: (o) => o.type === "couch" || o.type === "tv" || /couch|sofa|television|fireplace|coffee table/i.test(o.label) },
      { room: "Bathroom", match: (o) => o.type === "bath" || /toilet|bathtub|shower/i.test(o.label) },
      { room: "Office", match: (o) => o.type === "laptop" || /desk|monitor|bookcase/i.test(o.label) },
    ];

    for (const rule of rules) {
      const hits = objs.filter(rule.match);
      if (!hits.length) continue;
      let sx = 0, sz = 0;
      for (const h of hits) { sx += h.x; sz += h.z; }
      const cx = Math.round((sx / hits.length) * 100) / 100;
      const cz = Math.round((sz / hits.length) * 100) / 100;
      let rm = state.house.rooms.find((r) => r.name.toLowerCase() === rule.room.toLowerCase());
      if (!rm) {
        rm = { id: "rm_" + rule.room.toLowerCase().replace(/\s+/g, "_"), name: rule.room, cx, cz, radius: 2.0, auto: true };
        state.house.rooms.push(rm);
      } else if (rm.auto) {
        rm.cx = cx; rm.cz = cz;
      }
      for (const h of hits) { if (!h.room) h.room = rm.name; }
    }

    // Hallway heuristic: two roughly parallel walls 0.8m–1.8m apart and >= 1.6m long
    for (let i = 0; i < walls.length; i++) {
      const a = walls[i];
      const lenA = Math.hypot(a.x2 - a.x1, a.z2 - a.z1);
      if (lenA < 1.5) continue;
      const ax = (a.x2 - a.x1) / lenA, az = (a.z2 - a.z1) / lenA;
      const amx = (a.x1 + a.x2) * 0.5, amz = (a.z1 + a.z2) * 0.5;
      for (let j = i + 1; j < walls.length; j++) {
        const b = walls[j];
        const lenB = Math.hypot(b.x2 - b.x1, b.z2 - b.z1);
        if (lenB < 1.5) continue;
        const bx = (b.x2 - b.x1) / lenB, bz = (b.z2 - b.z1) / lenB;
        if (Math.abs(ax * bx + az * bz) < 0.85) continue; // not parallel
        const bmx = (b.x1 + b.x2) * 0.5, bmz = (b.z1 + b.z2) * 0.5;
        // Perpendicular distance between the two parallel walls
        const perp = Math.abs((bmx - amx) * (-az) + (bmz - amz) * ax);
        if (perp >= 0.75 && perp <= 1.85) {
          const hx = Math.round(((amx + bmx) * 0.5) * 100) / 100;
          const hz = Math.round(((amz + bmz) * 0.5) * 100) / 100;
          if (!state.house.rooms.some((r) => r.name === "Hallway")) {
            state.house.rooms.push({ id: "rm_hallway", name: "Hallway", cx: hx, cz: hz, radius: 1.5, auto: true });
          }
        }
      }
    }

    // Build room graph connected by Doorways
    const doors = objs.filter((o) => o.type === "doorway");
    const graph = [];
    for (const d of doors) {
      const sorted = state.house.rooms
        .map((r) => ({ name: r.name, dist: Math.hypot(r.cx - d.x, r.cz - d.z) }))
        .sort((a, b) => a.dist - b.dist);
      if (sorted.length >= 2) {
        graph.push({ from: sorted[0].name, to: sorted[1].name, doorwayId: d.id, label: d.label });
      }
    }
    state.house.roomGraph = graph;
  }

  static assignRoom(state, name, x, z, radius = 1.6) {
    if (!Array.isArray(state.house.rooms)) state.house.rooms = [];
    const clean = String(name || "").trim().slice(0, 22);
    if (!clean) return null;
    let r = state.house.rooms.find((rm) => rm.name.toLowerCase() === clean.toLowerCase());
    if (r) { r.cx = Math.round(x * 100) / 100; r.cz = Math.round(z * 100) / 100; r.radius = radius; }
    else {
      r = { id: "rm_" + Date.now().toString(36), name: clean, cx: Math.round(x * 100) / 100, cz: Math.round(z * 100) / 100, radius };
      state.house.rooms.push(r);
      addJournal(state, "🏠", `Mapped the ${clean} area!`);
    }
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

  static resolveWallCollision(state, prevX, prevZ, nx, nz) {
    const walls = (state.house && state.house.walls) || [];
    if (!walls.length) return { x: nx, z: nz };
    const doors = (state.house.objects || []).filter((o) => o.type === "doorway");
    for (const d of doors) {
      if (Math.hypot(nx - d.x, nz - d.z) < Math.max(0.55, (d.width || 0.9) * 0.6)) return { x: nx, z: nz };
    }
    for (const w of walls) {
      const seg = distToSegment(nx, nz, w.x1, w.z1, w.x2, w.z2);
      if (seg.dist < 0.16) return { x: prevX, z: prevZ };
    }
    return { x: nx, z: nz };
  }

  static findRaisedSurfaceAt(state, x, z, targetY = null) {
    const surfs = (state.house && state.house.surfaces) || [];
    let best = null;
    for (const s of surfs) {
      if (s.type === "floor" || (s.height || 0) < 0.14) continue;
      if (!pointInPolygon(x, z, s.polygon, 0.08)) continue;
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
