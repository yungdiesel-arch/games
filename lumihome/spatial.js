// LumiHome v1.3.0 — WebXR Spatial Recognition (Plane Detection, Floor Calibration, Surface Raycasting & Hop Geometry)
import * as THREE from "./lib/three.module.min.js";

const _mat4 = new THREE.Matrix4();
const _v3 = new THREE.Vector3();
const _v3b = new THREE.Vector3();
const _plane = new THREE.Plane();
const _hit = new THREE.Vector3();

/** Shoelace area of a 2D polygon [{x, z}, ...] */
export function polygonArea(pts) {
  if (!pts || pts.length < 3) return 0;
  let a = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    a += (pts[j].x + pts[i].x) * (pts[j].z - pts[i].z);
  }
  return Math.abs(a) * 0.5;
}

/** 2D point-in-polygon with optional radial margin (meters) */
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

/** Closest point on a polygon's perimeter to (x, z) */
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

/** Polygon centroid */
export function polygonCenter(pts) {
  if (!pts || !pts.length) return { x: 0, z: 0 };
  let sx = 0, sz = 0;
  for (const p of pts) { sx += p.x; sz += p.z; }
  return { x: sx / pts.length, z: sz / pts.length };
}

/** Clamp a point inside a polygon (pulls toward centroid if outside) */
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

/** Classify height above floorY into surface type & friendly label */
export function classifyHeight(h) {
  if (h >= 0.65 && h <= 1.35) return { type: "table", label: "Table" };
  if (h >= 0.28 && h < 0.65) return { type: "couch", label: "Couch" };
  if (h >= 0.14 && h < 0.28) return { type: "step", label: "Low Perch" };
  return { type: "floor", label: "Floor" };
}

export class SpatialWorld {
  constructor() {
    this.reset();
  }

  reset(refType = "local") {
    this.refType = refType;
    this.hasLocalFloor = refType === "local-floor";
    // When local-floor is granted, ARCore estimates floor at y = 0. Never guess camera.y - const!
    this.floorY = 0;
    this.floorSource = this.hasLocalFloor ? "local-floor" : "guess";
    this.floorConfirmed = false; // true once a real floor plane or floor hit arrives
    this.planes = []; // [{ id, y, height, type, label, area, worldPoly, centerWorld, minX, maxX, minZ, maxZ }]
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
   * Process WebXR frame.detectedPlanes (horizontal planes).
   * Returns { recalibrated: boolean, floorY: number, planeCount: number }.
   */
  updateFromPlanes(frame, refSpace) {
    const detected = frame && frame.detectedPlanes;
    if (!detected || !refSpace) return { recalibrated: false, floorY: this.floorY, planeCount: this.planes.length };

    const raw = [];
    for (const plane of detected) {
      if (plane.orientation && plane.orientation !== "horizontal") continue;
      let pose = null;
      try { pose = frame.getPose(plane.planeSpace, refSpace); } catch { continue; }
      if (!pose) continue;

      _mat4.fromArray(pose.transform.matrix);
      // Verify horizontal normal (local +Y in world space)
      const ny = _mat4.elements[5];
      if (Math.abs(ny) < 0.78) continue;

      const py = _mat4.elements[13];
      const poly = [];
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      const srcPoly = plane.polygon || [];
      for (let i = 0; i < srcPoly.length; i++) {
        const pt = srcPoly[i];
        _v3.set(pt.x, pt.y || 0, pt.z).applyMatrix4(_mat4);
        poly.push({ x: _v3.x, z: _v3.z });
        if (_v3.x < minX) minX = _v3.x;
        if (_v3.x > maxX) maxX = _v3.x;
        if (_v3.z < minZ) minZ = _v3.z;
        if (_v3.z > maxZ) maxZ = _v3.z;
      }
      if (poly.length < 3) continue;
      const area = polygonArea(poly);
      if (area < 0.04) continue;
      raw.push({
        id: this._idFor(plane),
        y: py,
        area,
        worldPoly: poly,
        centerWorld: polygonCenter(poly),
        minX, maxX, minZ, maxZ,
      });
    }

    if (raw.length === 0) return { recalibrated: false, floorY: this.floorY, planeCount: 0 };

    // Lowest large horizontal plane (>= 0.25 m²) is the floor; fall back to lowest plane
    const large = raw.filter((p) => p.area >= 0.25);
    const pool = large.length ? large : raw;
    pool.sort((a, b) => a.y - b.y);
    const floorCandidate = pool[0];

    const prevY = this.floorY;
    const prevConfirmed = this.floorConfirmed;
    let recalibrated = false;

    if (!this.floorConfirmed || Math.abs(floorCandidate.y - prevY) > 0.06 || this.floorSource !== "plane") {
      this.floorY = floorCandidate.y;
      this.floorSource = "plane";
      this.floorConfirmed = true;
      this.scanProgress = 1;
      recalibrated = !prevConfirmed || Math.abs(this.floorY - prevY) > 0.06;
    }

    this.planes = raw.map((p) => {
      const h = p.y - this.floorY;
      const cls = classifyHeight(h);
      return { ...p, height: Math.max(0, h), type: cls.type, label: cls.label };
    });

    return { recalibrated, floorY: this.floorY, planeCount: this.planes.length };
  }

  /**
   * Feed a hit-test pose matrix into floor calibration when plane-detection hasn't confirmed the floor yet.
   * Returns { recalibrated: boolean, floorY: number, hitType: string, hitLabel: string }.
   */
  observeHit(poseMatrixArray, camWorldY) {
    const hy = poseMatrixArray[13];
    // Ignore ceiling or hits above waist-high camera
    if (typeof camWorldY === "number" && hy > camWorldY - 0.15) {
      return { recalibrated: false, floorY: this.floorY, hitType: "table", hitLabel: "Surface" };
    }

    let recalibrated = false;
    if (this.floorSource !== "plane") {
      this._hitSamples.push(hy);
      if (this._hitSamples.length > 16) this._hitSamples.shift();
      // Take the lowest cluster (20th percentile) as floor estimate so couch hits don't pull floor up
      const sorted = this._hitSamples.slice().sort((a, b) => a - b);
      const lowY = sorted[Math.floor(sorted.length * 0.2)];
      this.scanProgress = Math.min(0.95, Math.max(this.scanProgress, 0.35 + this._hitSamples.length * 0.12));

      if (this._hitSamples.length >= 2) {
        const prevY = this.floorY;
        const prevConfirmed = this.floorConfirmed;
        // Accept lower floor or initial hit confirmation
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
   * Raycast a world-space THREE.Ray against all detected horizontal planes (nearest first),
   * falling back to the calibrated floorY plane.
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

    if (best) return best;

    // Fallback: intersect calibrated floor plane (homeRoot.position.y or this.floorY)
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
   * Persist learned surfaces into state.house.surfaces in Home-Base-local coordinates.
   */
  syncToHouseMemory(state, homeRoot) {
    if (!homeRoot || !this.planes.length) return;
    if (!Array.isArray(state.house.surfaces)) state.house.surfaces = [];

    for (const p of this.planes) {
      const localPoly = p.worldPoly.map((pt) => {
        _v3b.set(pt.x, p.y, pt.z);
        homeRoot.worldToLocal(_v3b);
        return { x: Math.round(_v3b.x * 100) / 100, z: Math.round(_v3b.z * 100) / 100 };
      });
      const c = polygonCenter(localPoly);
      const height = p.type === "floor" ? 0 : Math.round(p.height * 100) / 100;

      // Merge with existing surface of same type within 0.45m and 0.14m height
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
          id: p.id,
          type: p.type,
          label: p.label,
          height,
          cx: Math.round(c.x * 100) / 100,
          cz: Math.round(c.z * 100) / 100,
          area: Math.round(p.area * 100) / 100,
          polygon: localPoly,
        });
        if (state.house.surfaces.length > 24) state.house.surfaces.shift();
      }
    }
  }

  /** Find a raised surface in state.house.surfaces containing local (x, z) or matching height */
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

  /** Compute an approach point on the floor just outside a raised surface's edge, nearest to (fromX, fromZ) */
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
