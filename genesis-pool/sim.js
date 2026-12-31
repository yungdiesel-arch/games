/* Genesis Pool v2 — Modular body-plan ecosystem simulation. */
"use strict";

const POP_CAP = 220;
const FOOD_CAP = 500;
const CELL = 48;
const SPEC_T = 0.28; // structural body-plan speciation threshold

function mulberry32(a) {
  let s = a >>> 0;
  const f = () => {
    s = (s + 1831565813) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.getState = () => s >>> 0;
  f.setState = (v) => { s = v >>> 0; };
  return f;
}

function gauss(r) { return (r() + r() + r() - 1.5) * 1.2; }
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
function hueColor(h, l, a) {
  return "hsla(" + Math.round(((h % 360) + 360) % 360) + ", 90%, " + l + "%, " + a + ")";
}

const ON = ["v", "q", "th", "m", "s", "k", "z", "dr", "n", "l", "br", "x", "ph", "t", "gl", "r", "sh", "kr", "vyr", "ny"];
const VO = ["a", "e", "i", "o", "u", "ae", "ia", "y", "ei", "ou"];
const CO = ["r", "l", "n", "m", "s", "th", "ll", "rn", "x", "nd", ""];
const END = ["id", "maw", "el", "is", "yx", "ora", "une", "ax", "eth", "ion", "ara", "us", "een", ""];

function makeName(r, used) {
  for (let tries = 0; tries < 40; tries++) {
    const n = 2 + (r() < 0.45 ? 1 : 0);
    let s = "";
    for (let i = 0; i < n; i++) {
      s += ON[Math.floor(r() * ON.length)] + VO[Math.floor(r() * VO.length)];
      if (i < n - 1 && r() < 0.5) s += CO[Math.floor(r() * CO.length)];
    }
    s += END[Math.floor(r() * END.length)];
    s = s.charAt(0).toUpperCase() + s.slice(1);
    if (s.length >= 5 && s.length <= 11 && !used.has(s)) {
      used.add(s);
      return s;
    }
  }
  const fallback = "Line" + used.size;
  used.add(fallback);
  return fallback;
}

// Seafloor terrain contour (above the 54px chart bar)
function seafloorY(w, x) {
  const base = w.H - 72;
  return base - Math.sin(x * 0.013 + 1.3) * 14 - Math.sin(x * 0.031) * 7;
}

// 0 = surface phyto-plankton, 1 = midwater zoo-plankton, 2 = seafloor detritus
function foodKindAt(w, y) {
  const u = y / Math.max(1, w.H);
  if (u < 0.34) return 0;
  if (u < 0.76) return 1;
  return 2;
}

function newWorld(seed, W, H) {
  const rng = mulberry32(seed);
  const w = {
    seed, rng, W, H, time: 0, step: 0,
    creatures: [], food: [], species: [],
    nextId: 1, nextSp: 1, maxGen: 1, extinctions: 0,
    history: [], ripples: [], particles: [],
    grid: new Map(), fgrid: new Map(),
    cur: { x: 0, y: 0, t: 0, on: false },
    births: 0, names: new Set(),
    founderG: null,
  };
  crossRng = rng;
  initExtras(w);

  for (let i = 0; i < 70; i++) {
    w.particles.push({ x: rng() * W, y: rng() * H, z: 0.2 + rng() * 0.8, r: 0.4 + rng() * 1.6, ph: rng() * 6.28 });
  }

  // Start with one simple ancestral body plan so days 0 -> 30 show dramatic radiation
  const base = founderGenome(rng);
  w.founderG = roundG(base);
  const founders = 56;
  for (let i = 0; i < founders; i++) {
    const g = mutate(base, rng, false);
    spawn(w, rng() * W, rng() * (H - 90) + 10, g, 1, 60 + rng() * 20);
  }
  for (let i = 0; i < 200; i++) {
    const kind = i % 3;
    const fy = kind === 0 ? rng() * H * 0.33 : kind === 1 ? H * (0.33 + rng() * 0.42) : seafloorY(w, rng() * W) - rng() * 18;
    addFood(w, rng() * W, fy, kind);
  }
  classify(w, false);
  return w;
}

function spawn(w, x, y, g, gen, e) {
  const tr = getTraits(g);
  const c = {
    id: w.nextId++,
    x: clamp(x, 2, w.W - 2),
    y: clamp(y, 6, seafloorY(w, x) - 2),
    vx: 0, vy: 0,
    a: w.rng() * Math.PI * 2,
    e, age: 0,
    life: tr.life * (0.8 + w.rng() * 0.4),
    gen, g, sp: 0, psp: 0,
    ph: w.rng() * 6.28,
    cool: 2 + w.rng() * 3, biteCool: 0,
    tx: x, ty: y,
    alive: true, flash: 0,
    kids: 0, nick: "", fav: false,
  };
  w.creatures.push(c);
  if (gen > w.maxGen) w.maxGen = gen;
  return c;
}

function addFood(w, x, y, forceKind) {
  const kind = forceKind !== undefined ? forceKind : foodKindAt(w, y);
  const fy = kind === 2 ? Math.min(y, seafloorY(w, x) - 2) : clamp(y, 6, seafloorY(w, x) - 8);
  const item = { x: (x + w.W) % w.W, y: fy, ph: w.rng() * 6.28, v: 0.65 + w.rng() * 0.65, alive: true, kind };
  if (w.food.length >= FOOD_CAP) {
    const dead = w.food.findIndex((f) => !f.alive);
    if (dead < 0) return;
    w.food[dead] = item;
    return;
  }
  w.food.push(item);
}

function key(cx, cy) { return cx * 100003 + cy; }

function rebuild(w) {
  // Reuse dense grid cells instead of allocating arrays every simulation step.
  for (const which of [0, 1]) {
    const old = which === 0 ? w.grid : w.fgrid;
    let m = old;
    if (!m.dense) {
      m = new Map();
      m.dense = true;
    }
    const gw = Math.ceil(Math.max(1, w.W) / CELL) + 2;
    const gh = Math.ceil(Math.max(1, w.H) / CELL) + 4;
    if (!m.cells || m.gw !== gw || m.gh !== gh) {
      m.gw = gw; m.gh = gh;
      m.cells = Array.from({ length: gw * gh }, () => []);
    } else {
      for (const arr of m.cells) arr.length = 0;
    }
    m.clear();
    const list = which === 0 ? w.creatures : w.food;
    for (let i = 0; i < list.length; i++) {
      const o = list[i];
      if (!o.alive) continue;
      const cx = Math.floor(o.x / CELL), cy = Math.floor(o.y / CELL);
      if (cx >= 0 && cy >= 0 && cx < gw && cy < gh) {
        m.cells[cx * gh + cy].push(i);
      } else {
        const k = key(cx, cy);
        const arr = m.get(k);
        if (arr) arr.push(i); else m.set(k, [i]);
      }
    }
    if (which === 0) w.grid = m; else w.fgrid = m;
  }
}

function nearby(map, x, y, rad, out) {
  let n = 0;
  let x0 = Math.floor((x - rad) / CELL), x1 = Math.floor((x + rad) / CELL);
  let y0 = Math.floor((y - rad) / CELL), y1 = Math.floor((y + rad) / CELL);
  if (map.dense) {
    const gw = map.gw, gh = map.gh, cells = map.cells;
    const ax = x0 < 0 ? 0 : x0, bx = x1 >= gw ? gw - 1 : x1;
    const ay = y0 < 0 ? 0 : y0, by = y1 >= gh ? gh - 1 : y1;
    for (let cx = ax; cx <= bx; cx++) {
      const base = cx * gh;
      for (let cy = ay; cy <= by; cy++) {
        const arr = cells[base + cy];
        for (let j = 0; j < arr.length; j++) out[n++] = arr[j];
      }
    }
    if (map.size) {
      // Unusual positions outside the world retain the original grid order.
      out.length = 0;
      return nearbyOutside(map, x0, x1, y0, y1, out);
    }
  } else {
    for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) {
      const arr = map.get(key(cx, cy));
      if (arr) for (let j = 0; j < arr.length; j++) out[n++] = arr[j];
    }
  }
  out.length = n;
  return out;
}

function nearbyOutside(map, x0, x1, y0, y1, out) {
  for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) {
    const arr = cx >= 0 && cy >= 0 && cx < map.gw && cy < map.gh
      ? map.cells[cx * map.gh + cy] : map.get(key(cx, cy));
    if (arr) for (let j = 0; j < arr.length; j++) out.push(arr[j]);
  }
  return out;
}

// ---------------------------------------------------------------- structural speciation
function classify(w, announce) {
  const born = [];
  const live = w.species.filter((s) => !s.extinct);
  const byId = new Map(w.species.map((s) => [s.id, s]));

  for (const c of w.creatures) {
    if (!c.alive) continue;
    let best = null;
    let bd = Infinity;
    const cur = byId.get(c.sp);
    if (cur && !cur.extinct) {
      const d = gdist(c.g, cur.c);
      if (d < SPEC_T * 1.12) { best = cur; bd = d; }
    }
    if (!best) {
      for (const s of live) {
        const d = gdist(c.g, s.c);
        if (d < bd) { bd = d; best = s; }
      }
      if (best && bd >= SPEC_T) best = null;
    }
    if (!best) {
      for (const s of w.species) {
        if (s.extinct || live.includes(s)) continue;
        const d = gdist(c.g, s.c);
        if (d < SPEC_T && d < bd) { bd = d; best = s; }
      }
    }
    if (!best) {
      const s = {
        id: w.nextSp++,
        name: makeName(w.rng, w.names),
        c: cloneG(c.g),
        founder: roundG(c.g),
        color: hueColor(c.g.hue, 64, 1),
        count: 0,
        born: w.time,
        extinct: false,
        peak: 0,
        parent: c.sp || c.psp || 0,
        bornReal: realOf(w),
        died: null,
        diedReal: null,
        nick: "",
      };
      w.species.push(s);
      byId.set(s.id, s);
      best = s;
      if (announce) born.push(s.name);
    }
    c.sp = best.id;
  }

  for (const s of w.species) {
    if (s.extinct) continue;
    let n = 0;
    let rep = null, bestD = Infinity;
    for (const c of w.creatures) {
      if (!c.alive || c.sp !== s.id) continue;
      n++;
      // Pick the member closest to the species' current medoid as representative
      const d = gdist(c.g, s.c);
      if (d < bestD) { bestD = d; rep = c; }
    }
    if (n === 0) {
      if (w.time - s.born > 4) {
        s.extinct = true;
        s.died = w.time;
        s.diedReal = realOf(w);
        if (s.announced || s.peak >= 3) {
          w.extinctions++;
          if (w.timeline && s.announced) logEvent(w, "extinct", { name: speciesName(s), sp: s.id });
        }
      }
      s.count = 0;
      continue;
    }
    // Slowly drift representative genome so the species portrait tracks its live population
    if (rep && w.step % 60 === 0) s.c = cloneG(rep.g);
    s.count = n;
    s.color = hueColor(s.c.hue, 64, 1);
    if (n > s.peak) s.peak = n;
  }
  if (w.species.length > 90) {
    w.species = w.species.filter((s) => !s.extinct || s.announced || s.peak >= 3 || s.nick || (w.time - (s.died || 0) < 20));
  }
  return born;
}

function sample(w) {
  const counts = w.species.map((s) => s.count);
  w.history.push({ t: w.time, counts });
  if (w.history.length > 160) w.history.shift();
}

function reproCost(g) { return getTraits(g).reproCost; }

// Negative frequency dependence by habitat so multiple body plans coexist in each zone
function habitatCrowd(w, c, tr) {
  let mine = 0, inHab = 0;
  for (const s of w.species) {
    if (s.extinct || s.count <= 0) continue;
    if (s.id === c.sp) mine = s.count;
    if (getTraits(s.c).habitat === tr.habitat) inHab += s.count;
  }
  if (inHab <= 8) return 1;
  const share = mine / inHab;
  return 1 + 0.85 * Math.max(0, share - 0.32);
}

// ---------------------------------------------------------------- simulation step
const scratch = [];
const scratch2 = [];
let fastCatchUp = false;
const perceptionCache = new WeakMap();

function simulate(w, dt) {
  w.time += dt;
  w.step++;
  const { W, H } = w;
  const env = w.env || DEFAULT_ENV;
  rebuild(w);

  // Food drifts by type: surface plankton floats high, midwater drifts, detritus sinks to seafloor
  let aliveFood = 0;
  const fCnt = [0, 0, 0];
  const curStr = env.current || 1;
  for (const f of w.food) {
    if (!f.alive) continue;
    aliveFood++;
    const fk = f.kind || 0;
    fCnt[fk]++;
    f.ph += dt * 1.2;
    const floor = seafloorY(w, f.x);
    if (fk === 0) {
      // Surface phyto-plankton
      f.x += (Math.sin(f.ph * 0.7 + w.time * 0.2) * 5 + 4 * curStr) * dt;
      f.y += Math.cos(f.ph * 0.5) * 3 * dt;
      if (f.y > H * 0.38) f.y -= 8 * dt;
      if (f.y < 10) f.y = 10;
    } else if (fk === 1) {
      // Midwater zoo-plankton
      f.x += (Math.sin(f.ph * 0.6 + w.time * 0.15) * 6 - 2 * curStr) * dt;
      f.y += Math.cos(f.ph * 0.6) * 4 * dt;
      if (f.y < H * 0.25) f.y += 5 * dt;
      if (f.y > floor - 24) f.y -= 6 * dt;
    } else {
      // Seafloor detritus sinks and settles on the substrate
      f.x += Math.sin(f.ph * 0.4) * 1.5 * dt;
      if (f.y < floor - 4) f.y += 14 * dt;
      else f.y = floor - 3 - Math.abs(Math.sin(f.ph)) * 3;
    }
    if (w.cur.on) {
      const dx = f.x - w.cur.x, dy = f.y - w.cur.y;
      const d = Math.hypot(dx, dy) + 1;
      if (d < 170) {
        const k = (1 - d / 170) * 65 * dt;
        f.x += (-dy / d) * k + (dx / d) * k * 0.5;
        f.y += (dx / d) * k + (dy / d) * k * 0.5;
      }
    }
    f.x = (f.x + W) % W;
    f.y = clamp(f.y, 6, floor - 2);
  }

  // Spawn food across all 3 niches (modulated by era & season)
  const growBase = 50 * env.food * dt * (1 - aliveFood / FOOD_CAP);
  const rolls = Math.floor(growBase) + (w.rng() < (growBase % 1) ? 1 : 0);
  const mix = env.foodMix || [0.36, 0.32, 0.32];
  for (let r = 0; r < rolls; r++) {
    // Keep all 3 depth zones fertile (surface plankton, midwater, seafloor detritus)
    const u = w.rng();
    let kind = u < mix[0] ? 0 : u < mix[0] + mix[1] ? 1 : 2;
    if (fCnt[2] < 55 && w.rng() < 0.65) kind = 2;
    else if (fCnt[0] < 55 && w.rng() < 0.65) kind = 0;
    else if (fCnt[1] < 55 && w.rng() < 0.65) kind = 1;
    const fx = w.rng() * W;
    const fy = kind === 0 ? 12 + w.rng() * H * 0.3 : kind === 1 ? H * (0.3 + w.rng() * 0.42) : seafloorY(w, fx) - 20 - w.rng() * 40;
    addFood(w, fx, fy, kind);
  }

  const newborns = [];
  let pop = 0;
  const spCounts = new Map();
  const habCounts = { floor: 0, midwater: 0, surface: 0 };
  for (const c of w.creatures) if (c.alive) { pop++; spCounts.set(c.sp, (spCounts.get(c.sp) || 0) + 1); habCounts[getTraits(c.g).habitat]++; }

  for (let i = 0; i < w.creatures.length; i++) {
    const c = w.creatures[i];
    if (!c.alive) continue;
    const g = c.g;
    const tr = getTraits(g);
    c.age += dt;
    c.cool -= dt;
    if (c.biteCool > 0) c.biteCool -= dt;
    c.flash = Math.max(0, c.flash - dt * 3);

    const floor = seafloorY(w, c.x);
    const onFloor = c.y >= floor - 58;
    const maxSp = onFloor && tr.walk > 0.3 ? tr.maxWalk : tr.maxSwim;
    const sense = tr.senseRange;

    let sx = 0, sy = 0;
    let bestFood = null, bfd = Infinity;

    let prey = null, pd = Infinity;
    let threat = null, mate = null;
    let crowd = 0;
    let memory = fastCatchUp ? perceptionCache.get(c) : null;
    if (memory && w.time < memory.until &&
        (!memory.food || memory.food.alive) &&
        (!memory.prey || memory.prey.alive) &&
        (!memory.threat || memory.threat.alive)) {
      sx = memory.sx; sy = memory.sy;
      bestFood = memory.food; prey = memory.prey; threat = memory.threat;
      if (prey && c.biteCool > 0) prey = null;
      mate = memory.mate && memory.mate.alive ? memory.mate : null;
      crowd = memory.crowd;
    } else {
      // Seek food matching habitat & diet
      if (tr.diet < 0.78) {
        const fids = nearby(w.fgrid, c.x, c.y, sense, scratch);
        for (const j of fids) {
          const f = w.food[j];
          if (!f.alive) continue;
          const dx = f.x - c.x, dy = f.y - c.y;
          let d = dx * dx + dy * dy;
          // Walkers strongly prefer seafloor detritus; sails prefer surface plankton
          if (tr.habitat === "floor" && f.kind !== 2) d *= 3.5;
          else if (tr.habitat === "surface" && f.kind !== 0) d *= 3.2;
          else if (tr.habitat === "midwater" && f.kind === 2) d *= 2.4;
          if (d < bfd) { bfd = d; bestFood = f; }
        }
      }


      const cids = nearby(w.grid, c.x, c.y, sense, scratch2);
      for (const j of cids) {
        const o = w.creatures[j];
        if (!o.alive || o === c) continue;
        const dx = o.x - c.x, dy = o.y - c.y;
        const d = Math.hypot(dx, dy);
        if (d > sense) continue;
        const otr = getTraits(o.g);

        if (o.sp === c.sp && d < 44) crowd++;

        // Bioluminescent lure attraction: small grazers are drawn to glowing lures!
        if (otr.lure > 0.5 && tr.diet < 0.45 && o.sp !== c.sp && d < sense * 0.9) {
          const pull = otr.lure * 0.85 * (1 - d / sense);
          sx += (dx / (d + 0.01)) * pull;
          sy += (dy / (d + 0.01)) * pull;
        }

        // Flee from dangerous predators (unless heavily armoured or bigger)
        if (otr.diet > 0.5 && otr.diet > tr.diet + 0.14 && otr.rad > tr.rad * 0.7 && tr.defence < 0.65) {
          const k = (1 - d / sense) * 2.2;
          sx -= (dx / (d + 0.01)) * k;
          sy -= (dy / (d + 0.01)) * k;
          threat = o;
        }

        // Hunt prey
        if (tr.diet > 0.56 && tr.bite > 0.5 && !(c.biteCool > 0) && c.e < tr.reproCost * 1.35 && o.age > 8 && o.e > 5 && otr.rad < tr.rad * 1.25 && o.sp !== c.sp && (spCounts.get(o.sp) || 0) > 6) {
          const dd = d * d * (1 + otr.thornPow * 1.6 + otr.defence * 0.8);
          if (dd < pd) { pd = dd; prey = o; }
        }

        if (!mate && o.sp === c.sp && o.cool <= 0 && o.e > otr.reproCost * 0.85 && d < 44) mate = o;

        if (d < tr.rad * 1.35 && d > 0.01) {
          sx -= (dx / d) * 0.8;
          sy -= (dy / d) * 0.8;
        }
      }

      if (fastCatchUp) {
        if (!memory) { memory = {}; perceptionCache.set(c, memory); }
        memory.until = w.time + 1.2 + ((c.id % 3) * 0.2);
        memory.sx = sx; memory.sy = sy;
        memory.food = bestFood; memory.prey = prey; memory.threat = threat;
        memory.mate = mate; memory.crowd = crowd;
      }
    }

    const hunger = clamp(1 - c.e / 85, 0.15, 1);
    let want = maxSp * (0.42 + 0.45 * hunger);

    if (prey && tr.diet > 0.56 && tr.bite > 0.5) {
      const dx = prey.x - c.x, dy = prey.y - c.y;
      const d = Math.hypot(dx, dy) + 0.01;
      const k = 1.65 * tr.diet * (0.65 + tr.aggr);
      sx += (dx / d) * k; sy += (dy / d) * k;
      want = maxSp * (0.82 + 0.2 * tr.aggr);
    } else if (bestFood) {
      const dx = bestFood.x - c.x, dy = bestFood.y - c.y;
      const d = Math.hypot(dx, dy) + 0.01;
      const k = 1.45 * (1 - tr.diet * 0.55);
      sx += (dx / d) * k; sy += (dy / d) * k;
    } else {
      c.ph += dt * 0.85;
      sx += Math.cos(c.a + Math.sin(c.ph) * 0.75) * 0.65;
      sy += Math.sin(c.a + Math.sin(c.ph) * 0.75) * 0.65;
    }

    // Habitat depth preference (buoyancy / seafloor gravity)
    if (tr.habitat === "floor" && !onFloor) sy += 1.1;
    else if (tr.habitat === "surface" && c.y > H * 0.36) sy -= 0.95;
    else if (tr.buoy !== 0) sy -= clamp(tr.buoy * 0.18, -0.45, 0.45);

    if (threat) want = maxSp;

    // Jet bell rhythmic propulsion surge
    if (tr.pulse > 0.4) {
      const surge = 0.55 + 0.7 * Math.max(0, Math.sin(w.time * 3.6 + c.ph));
      want *= surge;
    }

    if (w.cur.on) {
      const dx = c.x - w.cur.x, dy = c.y - w.cur.y;
      const d = Math.hypot(dx, dy) + 1;
      if (d < 185) {
        const k = (1 - d / 185) * 3.2;
        sx += (-dy / d) * k + (dx / d) * k * 0.5;
        sy += (dx / d) * k + (dy / d) * k * 0.5;
      }
    }

    if (sx !== 0 || sy !== 0) {
      const wantA = Math.atan2(sy, sx);
      const turn = tr.turnRate * dt;
      c.a += clamp(wrapAngle(wantA - c.a), -turn, turn);
    }

    // Ocean current: sails ride currents effortlessly!
    const flow = Math.sin(c.y * 0.01 + w.time * 0.15) * 4 * curStr * (1 + tr.sail * 0.75);
    const sp = Math.hypot(c.vx, c.vy);
    const acc = 62;
    let blend = Math.min(1, (acc * dt) / Math.max(1, sp + 10)) * 2;
    if (fastCatchUp) blend = Math.min(1, blend);
    c.vx += (Math.cos(c.a) * want - c.vx) * blend;
    c.vy += (Math.sin(c.a) * want - c.vy) * blend;
    c.x += (c.vx + flow) * dt;
    c.y += c.vy * dt;

    if (c.x < 0) c.x += W; if (c.x >= W) c.x -= W;
    const newFloor = seafloorY(w, c.x);
    if (c.y < 8) { c.y = 8; c.vy = Math.abs(c.vy) * 0.5; }
    if (c.y > newFloor - 3) { c.y = newFloor - 3; c.vy = -Math.abs(c.vy) * 0.3; }

    // Passive filter-feeding (fans & cilia harvest micro-plankton in wider reach; no double-dip with active eating)
    const reach = tr.reach;
    let ateFood = false;
    if (tr.filter > 0.5 && tr.diet < 0.75) {
      const fids = nearby(w.fgrid, c.x, c.y, reach + 8, scratch);
      for (const j of fids) {
        const f = w.food[j];
        if (!f.alive) continue;
        if (Math.hypot(f.x - c.x, f.y - c.y) < reach + 6) {
          f.alive = false;
          ateFood = true;
          const nicheBonus = (tr.habitat === "surface" && f.kind === 0) ? 2.1 : (tr.habitat === "midwater" && f.kind === 1 ? 1.85 : (f.kind === 2 ? 0.2 : 0.65));
          c.e += 21 * f.v * Math.pow(1 - tr.diet, 1.15) * nicheBonus;
          c.flash = 0.5;
          break;
        }
      }
    }

    // Active eating (grazers, walkers eating detritus, omnivores)
    if (!ateFood && tr.diet < 0.82) {
      const fids = nearby(w.fgrid, c.x, c.y, reach + 4, scratch);
      for (const j of fids) {
        const f = w.food[j];
        if (!f.alive) continue;
        if (Math.hypot(f.x - c.x, f.y - c.y) < reach) {
          f.alive = false;
          let bonus = 0.65;
          if (tr.habitat === "floor" && f.kind === 2) bonus = 2.4;
          else if (tr.habitat === "surface" && f.kind === 0) bonus = 2.1;
          else if (tr.habitat === "midwater" && f.kind === 1) bonus = 1.95;
          else if (tr.habitat !== "floor" && f.kind === 2) bonus = 0.18;
          else if (tr.habitat === "floor" && f.kind === 0) bonus = 0.18;
          if (tr.diet > 0.56) bonus *= 0.25;
          c.e += 26 * f.v * Math.pow(1 - tr.diet, 1.1) * bonus;
          c.flash = 0.6;
          break;
        }
      }
    }

    // Predation (jaws, tentacles, bite vs prey armour & spikes!)
    if (prey && tr.diet > 0.56 && tr.bite > 0.5) {
      const otr = getTraits(prey.g);
      const d = Math.hypot(prey.x - c.x, prey.y - c.y);
      if (d < reach + otr.rad * 0.55) {
        const atk = 0.32 + tr.bite * 0.25 + (tr.rad - otr.rad) * 0.025;
        const chance = clamp(atk * (1 - otr.defence * 0.82) * (1 - otr.thornPow * 0.45), 0.04, 0.88);
        if (w.rng() < chance) {
          prey.alive = false;
          c.biteCool = 5.5;
          c.e = Math.min(tr.reproCost * 1.85, c.e + (32 + prey.e * 0.55 + otr.mass * 4.5) * (0.55 + tr.diet * 0.45));
          c.flash = 1;
          // Spiked prey still wounds the attacker!
          if (otr.thornPow > 0.1) c.e -= otr.thornPow * 18;
          w.ripples.push({ x: prey.x, y: prey.y, t: 0, kind: 2 });
        } else {
          // Bounced off armour or stung by spikes
          if (otr.thornPow > 0.1) c.e -= otr.thornPow * 14;
          prey.vx += (prey.x - c.x) * 2.5;
          prey.vy += (prey.y - c.y) * 2.5;
        }
      }
    }

    // Metabolism (form drives cost; walkers on floor & sails in currents save energy; species crowding preserves diversity)
    const v = Math.hypot(c.vx, c.vy);
    let moveCost = (v / Math.max(1, maxSp)) * (0.16 + Math.sqrt(Math.max(0.5, tr.mass)) * 0.11) * (1 - clamp(tr.sail * 0.18, 0, 0.48));
    if (onFloor && tr.walk > 0.6) moveCost *= 0.55;
    const spCnt = spCounts.get(c.sp) || 1;
    const habCnt = habCounts[tr.habitat] || 1;
    // Absolute soft niche caps: each species thrives up to ~28 individuals, each habitat up to ~60
    const spCrowd = spCnt > 20 ? 1 + (spCnt - 20) * 0.065 : (spCnt < 10 ? 0.72 : 0.90);
    const habCrowd = habCnt > 52 ? 1 + (habCnt - 52) * 0.028 : 0.92;
    const cost = (tr.metabRate + moveCost) * (1 + 0.018 * Math.min(crowd, 10)) * habCrowd * spCrowd;
    c.e -= cost * dt * 0.60 * env.metab;

    // Reproduction with open-ended body-plan mutations
    const rc = tr.reproCost * (spCnt > 22 ? 1 + (spCnt - 22) * 0.09 : (spCnt < 10 ? 0.76 : 0.95));
    if (c.e > tr.reproCost * 1.9) c.e = tr.reproCost * 1.9;
    if (c.e > rc && c.cool <= 0 && c.age > 6 && spCnt < 32 && pop + newborns.length < POP_CAP) {
      let child = cloneG(g);
      let gen = c.gen + 1;
      if (mate && w.rng() < 0.25) {
        child = cross(g, mate.g);
        gen = Math.max(c.gen, mate.gen) + 1;
        mate.e -= rc * 0.14;
        mate.cool = 4;
      }
      const macro = w.rng() < (env.mutBoost ? 0.08 : 0.015);
      child = mutate(child, w.rng, macro);
      const share = c.e * 0.44;
      c.e -= share + 4;
      c.cool = 5 + w.rng() * 4;
      const ang = w.rng() * Math.PI * 2;
      newborns.push({ psp: c.sp || c.psp || 0, x: c.x + Math.cos(ang) * 9, y: c.y + Math.sin(ang) * 9, g: child, gen, e: share });
      c.kids = (c.kids || 0) + 1;
      if (mate && gen === Math.max(c.gen, mate.gen) + 1) mate.kids = (mate.kids || 0) + 1;
      noteOffspring(w, c);
      w.births++;
    }

    if (c.e <= 0 || c.age > c.life) {
      c.alive = false;
      // Dead creatures sink as rich seafloor detritus!
      if (c.e > -30) addFood(w, c.x, c.y, 2);
    }
  }

  for (const n of newborns) {
    const ch = spawn(w, (n.x + W) % W, n.y, n.g, n.gen, n.e);
    ch.psp = n.psp || 0;
    ch.cool = 6;
  }

  if (w.cur.on) w.cur.t += dt;
  for (const r of w.ripples) r.t += dt;
  w.ripples = w.ripples.filter((r) => r.t < 1.6);

  if (w.step % 120 === 0) {
    w.creatures = w.creatures.filter((c) => c.alive);
    w.food = w.food.filter((f) => f.alive);
  }

  let born = [];
  w.clsAcc = (w.clsAcc || 0) + dt;
  w.smpAcc = (w.smpAcc || 0) + dt;
  if (w.clsAcc >= 2.0 - 1e-9) { w.clsAcc = 0; born = classify(w, true); afterClassify(w, born); }
  if (w.smpAcc >= 3.0 - 1e-9) { w.smpAcc = 0; sample(w); }

  w.reseedAcc = (w.reseedAcc || 0) + dt;
  if (w.reseedAcc >= 2 - 1e-9) {
    w.reseedAcc = 0;
    lifeSupport(w);
  }
  return born;
}

// ---------------------------------------------------------------- stacked species chart
function drawChart(ctx, w, chartH, _topPad) {
  const W = w.W, H = w.H;
  const top = H - chartH;
  ctx.fillStyle = "rgba(1, 4, 10, 0.78)";
  ctx.fillRect(0, top, W, chartH);
  ctx.fillStyle = "rgba(160, 200, 230, 0.18)";
  ctx.fillRect(0, top, W, 1);
  const hist = w.history;
  if (hist.length < 2) return;
  const n = hist.length;
  let maxTot = 1;
  for (const s of hist) {
    let tot = 0;
    for (const v of s.counts) tot += v;
    if (tot > maxTot) maxTot = tot;
  }
  const ids = w.species.length;
  const base = new Array(n).fill(0);
  for (let si = 0; si < ids; si++) {
    const sp = w.species[si];
    let any = false;
    for (const s of hist) if ((s.counts[si] || 0) > 0) { any = true; break; }
    if (!any) continue;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * W;
      const v = hist[i].counts[si] || 0;
      const y = H - ((base[i] + v) / maxTot) * (chartH - 6);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    for (let i = n - 1; i >= 0; i--) {
      const x = (i / (n - 1)) * W;
      const y = H - (base[i] / maxTot) * (chartH - 6);
      ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = sp.color.replace(", 1)", ", 0.75)");
    ctx.fill();
    for (let i = 0; i < n; i++) base[i] += hist[i].counts[si] || 0;
  }
}
