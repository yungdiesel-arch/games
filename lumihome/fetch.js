// LumiHome v2.1.0 — Fetch game: glowing ball physics (gravity, bounces off floor / learned surfaces / walls, rolling friction, house clamp)
// Coordinates are Home-Base-local metres; local y = 0 is the recalibrated floor (homeRoot.position.y == spatial.floorY in House AR).

export const BALL_R = 0.045;
const GRAVITY = 6.2;
const FLOOR_RESTITUTION = 0.52;
const SURFACE_RESTITUTION = 0.42;
const WALL_RESTITUTION = 0.55;
const BOUNCE_MIN_VY = 0.55;
const ROLL_FRICTION = 1.9;      // m/s^2 deceleration while rolling
const AIR_DRAG = 0.12;
const STOP_SPEED = 0.06;

function segClosest(px, pz, x1, z1, x2, z2) {
  const dx = x2 - x1, dz = z2 - z1;
  const L2 = dx * dx + dz * dz || 1e-9;
  let t = ((px - x1) * dx + (pz - z1) * dz) / L2;
  t = Math.max(0, Math.min(1, t));
  return { x: x1 + dx * t, z: z1 + dz * t };
}

function pip(x, z, pts, margin = 0) {
  if (!pts || pts.length < 3) return false;
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i].x, zi = pts[i].z, xj = pts[j].x, zj = pts[j].z;
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  if (inside || margin <= 0) return inside;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const c = segClosest(x, z, pts[j].x, pts[j].z, pts[i].x, pts[i].z);
    if (Math.hypot(c.x - x, c.z - z) <= margin) return true;
  }
  return false;
}

/** Learned house bounds from explored cells, surfaces and walls (min half-extent 1.6 m around Home Base). */
export function houseBounds(state) {
  let minX = -1.6, maxX = 1.6, minZ = -1.6, maxZ = 1.6;
  const cells = (state.house && state.house.cells) || {};
  for (const k of Object.keys(cells)) {
    const [gx, gz] = k.split(",").map(Number);
    if (!Number.isFinite(gx) || !Number.isFinite(gz)) continue;
    const x = gx * 0.4, z = gz * 0.4;
    minX = Math.min(minX, x - 0.4); maxX = Math.max(maxX, x + 0.4);
    minZ = Math.min(minZ, z - 0.4); maxZ = Math.max(maxZ, z + 0.4);
  }
  for (const s of (state.house && state.house.surfaces) || []) {
    for (const p of s.polygon || []) {
      minX = Math.min(minX, p.x - 0.3); maxX = Math.max(maxX, p.x + 0.3);
      minZ = Math.min(minZ, p.z - 0.3); maxZ = Math.max(maxZ, p.z + 0.3);
    }
  }
  for (const w of (state.house && state.house.walls) || []) {
    minX = Math.min(minX, w.x1, w.x2); maxX = Math.max(maxX, w.x1, w.x2);
    minZ = Math.min(minZ, w.z1, w.z2); maxZ = Math.max(maxZ, w.z1, w.z2);
  }
  const lim = 4.5;
  return { minX: Math.max(-lim, minX), maxX: Math.min(lim, maxX), minZ: Math.max(-lim, minZ), maxZ: Math.min(lim, maxZ) };
}

export class FetchBall {
  constructor() {
    this.active = false;
    this.pos = { x: 0, y: BALL_R, z: 0 };
    this.vel = { x: 0, y: 0, z: 0 };
    this.rolling = false;
    this.resting = false;
    this.supportY = 0;       // height of the surface the ball rests/rolls on
    this.support = null;     // raised surface or null for floor
    this.bounces = 0;
    this.wallBounces = 0;
    this.held = false;       // in Lumi's mouth
    this.thrownAt = 0;
    this.maxY = 0;
    this.events = [];        // "bounce" | "wall" | "land" | "stop"
  }

  throwFrom(origin, velocity, now = 0) {
    this.active = true;
    this.held = false;
    this.pos = { x: origin.x, y: Math.max(BALL_R, origin.y), z: origin.z };
    this.vel = { x: velocity.x, y: velocity.y, z: velocity.z };
    this.rolling = false;
    this.resting = false;
    this.supportY = 0;
    this.support = null;
    this.bounces = 0;
    this.wallBounces = 0;
    this.thrownAt = now;
    this.maxY = this.pos.y;
    this.events = [];
  }

  hide() { this.active = false; this.held = false; }

  raisedAt(state, x, z) {
    let best = null;
    for (const s of (state.house && state.house.surfaces) || []) {
      if (s.type === "floor" || (s.height || 0) < 0.14) continue;
      if (!pip(x, z, s.polygon, 0)) continue;
      if (!best || s.height > best.height) best = s;
    }
    return best;
  }

  /** Advance physics by dt seconds. Returns list of events that happened this step. */
  step(dt, state) {
    const ev = [];
    if (!this.active || this.held || this.resting) return ev;
    dt = Math.min(dt, 0.05);
    const p = this.pos, v = this.vel;
    const prevY = p.y;
    const prevX = p.x, prevZ = p.z;

    if (!this.rolling) {
      v.y -= GRAVITY * dt;
      v.x *= 1 - AIR_DRAG * dt;
      v.z *= 1 - AIR_DRAG * dt;
    } else {
      const sp = Math.hypot(v.x, v.z);
      if (sp > 0) {
        const ns = Math.max(0, sp - ROLL_FRICTION * dt);
        v.x *= ns / sp; v.z *= ns / sp;
      }
      v.y = 0;
    }
    p.x += v.x * dt; p.y += v.y * dt; p.z += v.z * dt;
    this.maxY = Math.max(this.maxY, p.y);

    // Raised learned surfaces (couch / table / chair tops): land when falling past the top
    const surf = this.raisedAt(state, p.x, p.z);
    if (surf) {
      const top = surf.height + BALL_R;
      if (this.rolling && this.support === surf) {
        p.y = top;
      } else if (v.y <= 0 && prevY >= top - 0.01 && p.y <= top) {
        p.y = top;
        this.supportY = surf.height;
        this.support = surf;
        if (-v.y > BOUNCE_MIN_VY) {
          v.y = -v.y * SURFACE_RESTITUTION; v.x *= 0.8; v.z *= 0.8;
          this.bounces++; ev.push("bounce");
          this.rolling = false;
        } else {
          v.y = 0; this.rolling = true; ev.push("land");
        }
      }
    } else if (this.support && this.rolling) {
      // Rolled off the edge of a raised surface -> fall
      this.support = null; this.supportY = 0; this.rolling = false;
    }

    // Side of a raised surface: entered its footprint while below the top -> bounce off the side
    if (!(this.rolling && this.support)) {
      for (const s of (state.house && state.house.surfaces) || []) {
        if (s.type === "floor" || (s.height || 0) < 0.14 || !s.polygon) continue;
        if (this.support === s) continue;
        const top = s.height + BALL_R;
        if (p.y >= top - 0.005) continue;
        if (!pip(p.x, p.z, s.polygon, 0) || pip(prevX, prevZ, s.polygon, 0)) continue;
        // push back to previous outside position and reflect horizontal velocity
        let bx = prevX - p.x, bz = prevZ - p.z;
        const bl = Math.hypot(bx, bz) || 1;
        bx /= bl; bz /= bl;
        const vn = v.x * bx + v.z * bz;
        if (vn < 0) { v.x -= (1 + WALL_RESTITUTION) * vn * bx; v.z -= (1 + WALL_RESTITUTION) * vn * bz; }
        p.x = prevX + bx * 0.01; p.z = prevZ + bz * 0.01;
        this.wallBounces++; ev.push("wall");
        break;
      }
    }

    // Floor (local y = 0 == recalibrated floor)
    if (!surf && p.y <= BALL_R) {
      p.y = BALL_R;
      this.supportY = 0; this.support = null;
      if (!this.rolling && -v.y > BOUNCE_MIN_VY) {
        v.y = -v.y * FLOOR_RESTITUTION; v.x *= 0.82; v.z *= 0.82;
        this.bounces++; ev.push("bounce");
      } else {
        v.y = 0;
        if (!this.rolling) ev.push("land");
        this.rolling = true;
      }
    }

    // Learned walls: reflect horizontal velocity
    for (const w of (state.house && state.house.walls) || []) {
      if (p.y > (w.height || 2.4)) continue;
      const c = segClosest(p.x, p.z, w.x1, w.z1, w.x2, w.z2);
      let nx = p.x - c.x, nz = p.z - c.z;
      const d = Math.hypot(nx, nz);
      if (d >= BALL_R + 0.02) continue;
      if (d < 1e-5) { nx = -(w.z2 - w.z1); nz = w.x2 - w.x1; }
      const nl = Math.hypot(nx, nz) || 1;
      nx /= nl; nz /= nl;
      const vn = v.x * nx + v.z * nz;
      if (vn < 0) {
        v.x -= (1 + WALL_RESTITUTION) * vn * nx;
        v.z -= (1 + WALL_RESTITUTION) * vn * nz;
        this.wallBounces++; ev.push("wall");
      }
      p.x = c.x + nx * (BALL_R + 0.025);
      p.z = c.z + nz * (BALL_R + 0.025);
    }

    // Clamp inside the learned house area (bounce softly off the boundary)
    const b = houseBounds(state);
    if (p.x < b.minX) { p.x = b.minX; if (v.x < 0) v.x = -v.x * 0.4; }
    if (p.x > b.maxX) { p.x = b.maxX; if (v.x > 0) v.x = -v.x * 0.4; }
    if (p.z < b.minZ) { p.z = b.minZ; if (v.z < 0) v.z = -v.z * 0.4; }
    if (p.z > b.maxZ) { p.z = b.maxZ; if (v.z > 0) v.z = -v.z * 0.4; }

    if (this.rolling && Math.hypot(v.x, v.z) < STOP_SPEED) {
      v.x = 0; v.z = 0;
      this.resting = true;
      ev.push("stop");
    }
    return ev;
  }
}

/** Convert a swipe (px, ms) into a throw velocity in home-local space given camera basis. */
export function swipeToThrow({ dx, dy, dtMs, camFwd, camRight, power = 1 }) {
  const up = Math.max(0, -dy);                 // swipe up distance in px
  const dur = Math.max(40, dtMs);
  const speedPx = Math.hypot(dx, dy) / (dur / 1000);
  const strength = Math.max(0.25, Math.min(1, (speedPx - 250) / 2600 + up / 900));
  const horiz = (1.3 + strength * 2.6) * power;  // m/s forward
  const lift = 1.2 + strength * 2.2;            // m/s upward
  // Horizontal swipe direction steers the throw (screen right = camera right)
  const steer = Math.max(-0.9, Math.min(0.9, dx / Math.max(60, up) * 0.9));
  let fx = camFwd.x + camRight.x * steer;
  let fz = camFwd.z + camRight.z * steer;
  const fl = Math.hypot(fx, fz) || 1;
  fx /= fl; fz /= fl;
  return { x: fx * horiz, y: lift, z: fz * horiz, strength };
}

/** Fetch skill from saved fetch count: 0..1 */
export function fetchSkill(fetches) {
  return Math.max(0, Math.min(1, (fetches || 0) / 20));
}
