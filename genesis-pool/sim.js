const GENES = ["seg", "girth", "tail", "flag", "eyes", "hue", "glow", "size", "speed", "sense", "diet", "aggr", "mut", "fins", "shape"];
const RANGE = {
  seg: [2, 7],
  girth: [0, 1],
  tail: [0, 1],
  flag: [0, 3],
  eyes: [0, 3],
  hue: [0, 360],
  glow: [0, 1],
  size: [0, 1],
  speed: [0, 1],
  sense: [0, 1],
  diet: [0, 1],
  aggr: [0, 1],
  mut: [0, 1],
  fins: [0, 1],
  shape: [0, 1]
};
const POP_CAP = 260;
const FOOD_CAP = 420;
const CELL = 48;
function mulberry32(a) {
  let s = a >>> 0;
  const f = () => {
    s = s + 1831565813 >>> 0;
    let t = s;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
  f.getState = () => s >>> 0;
  f.setState = (v) => { s = v >>> 0; };
  return f;
}
function gauss(r) {
  return (r() + r() + r() - 1.5) * 1.2;
}
function clamp(v, a, b) {
  return v < a ? a : v > b ? b : v;
}
function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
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
function norm(g, k) {
  const [a, b] = RANGE[k];
  return (g[k] - a) / (b - a);
}
function gdist(a, b) {
  let s = 0;
  for (const k of GENES) {
    let d = Math.abs(norm(a, k) - norm(b, k));
    if (k === "hue") d = Math.min(d, 1 - d) * 2;
    const w = k === "diet" ? 2.2 : k === "seg" || k === "size" || k === "hue" ? 1.3 : 1;
    s += d * d * w;
  }
  return Math.sqrt(s / GENES.length);
}
function cloneG(g) {
  return { ...g };
}
function mutate(g, r) {
  const out = cloneG(g);
  const rate = 0.25 + g.mut * 0.75;
  for (const k of GENES) {
    if (r() < 0.35 * rate + 0.05) {
      const [a, b] = RANGE[k];
      const span = b - a;
      let v = out[k] + gauss(r) * span * 0.08 * (0.6 + rate);
      if (k === "diet") v += gauss(r) * 0.1 * rate;
      if (k === "diet" && r() < 0.05) v += (r() - 0.35) * 0.6;
      if (k === "hue") v = (v % 360 + 360) % 360;
      else v = clamp(v, a, b);
      if (k === "seg" || k === "flag" || k === "eyes") v = Math.round(v);
      out[k] = v;
    }
  }
  return out;
}
let crossRng = null;
function cross(a, b) {
  const out = cloneG(a);
  const rr = crossRng || Math.random;
  for (const k of GENES) if (rr() < 0.5) out[k] = b[k];
  return out;
}
function bodyLen(g) {
  return (5 + g.size * 9) * (0.7 + g.seg * 0.12);
}
function dietLabel(d) {
  return d < 0.38 ? "Plant-eater" : d < 0.62 ? "Omnivore" : "Predator";
}
function hueColor(h, l, a) {
  return "hsla(" + Math.round(h) + ", 90%, " + l + "%, " + a + ")";
}
function newWorld(seed, W, H) {
  const rng = mulberry32(seed);
  const w = {
    seed,
    rng,
    W,
    H,
    time: 0,
    step: 0,
    creatures: [],
    food: [],
    species: [],
    nextId: 1,
    nextSp: 1,
    maxGen: 1,
    extinctions: 0,
    history: [],
    ripples: [],
    particles: [],
    grid: /* @__PURE__ */ new Map(),
    fgrid: /* @__PURE__ */ new Map(),
    cur: { x: 0, y: 0, t: 0, on: false },
    births: 0,
    names: /* @__PURE__ */ new Set()
  };
  crossRng = rng;
  initExtras(w);
  for (let i = 0; i < 70; i++) {
    w.particles.push({ x: rng() * W, y: rng() * H, z: 0.2 + rng() * 0.8, r: 0.4 + rng() * 1.6, ph: rng() * 6.28 });
  }
  const base = {
    seg: 3 + Math.floor(rng() * 3),
    girth: 0.3 + rng() * 0.4,
    tail: 0.2 + rng() * 0.5,
    flag: Math.floor(rng() * 2),
    eyes: 1 + Math.floor(rng() * 2),
    hue: rng() * 360,
    glow: 0.4 + rng() * 0.5,
    size: 0.3 + rng() * 0.3,
    speed: 0.3 + rng() * 0.4,
    sense: 0.3 + rng() * 0.4,
    diet: 0.05 + rng() * 0.12,
    aggr: 0.2 + rng() * 0.3,
    mut: 0.3 + rng() * 0.4,
    fins: rng(),
    shape: rng()
  };
  const founders = 46;
  for (let i = 0; i < founders; i++) {
    const g = mutate(mutate(base, rng), rng);
    g.diet = clamp(base.diet + (rng() - 0.5) * 0.08, 0, 1);
    spawn(w, rng() * W, rng() * H, g, 1, 55 + rng() * 20);
  }
  for (let i = 0; i < 150; i++) addFood(w, rng() * W, rng() * H);
  classify(w, false);
  return w;
}
function spawn(w, x, y, g, gen, e) {
  const c = {
    id: w.nextId++,
    x,
    y,
    vx: 0,
    vy: 0,
    a: w.rng() * Math.PI * 2,
    e,
    age: 0,
    life: 70 + w.rng() * 50 + g.size * 30,
    gen,
    g,
    sp: 0,
    ph: w.rng() * 6.28,
    cool: 2 + w.rng() * 3,
    tx: x,
    ty: y,
    alive: true,
    flash: 0
  };
  w.creatures.push(c);
  if (gen > w.maxGen) w.maxGen = gen;
  return c;
}
function foodKindAt(w, y) {
  const band = Math.floor(clamp(y / w.H, 0, 0.999) * 3);
  return w.rng() < 0.8 ? band : Math.floor(w.rng() * 3);
}
function nicheOf(g) {
  return Math.floor((((g.hue % 360) + 360) % 360) / 120) % 3;
}
function addFood(w, x, y) {
  const kind = foodKindAt(w, y);
  if (w.food.length >= FOOD_CAP) {
    const dead = w.food.findIndex((f) => !f.alive);
    if (dead < 0) return;
    w.food[dead] = { x, y, ph: w.rng() * 6.28, v: 0.6 + w.rng() * 0.6, alive: true, kind };
    return;
  }
  w.food.push({ x, y, ph: w.rng() * 6.28, v: 0.6 + w.rng() * 0.6, alive: true, kind });
}
function key(cx, cy) {
  return cx * 100003 + cy;
}
function rebuild(w) {
  w.grid.clear();
  w.fgrid.clear();
  for (let i = 0; i < w.creatures.length; i++) {
    const c = w.creatures[i];
    if (!c.alive) continue;
    const k = key(Math.floor(c.x / CELL), Math.floor(c.y / CELL));
    const arr = w.grid.get(k);
    if (arr) arr.push(i);
    else w.grid.set(k, [i]);
  }
  for (let i = 0; i < w.food.length; i++) {
    const f = w.food[i];
    if (!f.alive) continue;
    const k = key(Math.floor(f.x / CELL), Math.floor(f.y / CELL));
    const arr = w.fgrid.get(k);
    if (arr) arr.push(i);
    else w.fgrid.set(k, [i]);
  }
}
function nearby(map, x, y, rad, out) {
  out.length = 0;
  const x0 = Math.floor((x - rad) / CELL), x1 = Math.floor((x + rad) / CELL);
  const y0 = Math.floor((y - rad) / CELL), y1 = Math.floor((y + rad) / CELL);
  for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) {
    const arr = map.get(key(cx, cy));
    if (arr) for (const i of arr) out.push(i);
  }
  return out;
}
const SPEC_T = 0.15;
function classify(w, announce) {
  const born = [];
  const live = w.species.filter((s) => !s.extinct);
  for (const c of w.creatures) {
    if (!c.alive) continue;
    let best = null;
    let bd = Infinity;
    const cur = w.species.find((s) => s.id === c.sp && !s.extinct);
    if (cur) {
      const d = gdist(c.g, cur.c);
      if (d < SPEC_T * 1.25) {
        best = cur;
        bd = d;
      }
    }
    if (!best) {
      for (const s of live) {
        const d = gdist(c.g, s.c);
        if (d < bd) {
          bd = d;
          best = s;
        }
      }
      if (best && bd >= SPEC_T) best = null;
    }
    if (!best) {
      for (const s of w.species) {
        if (s.extinct || live.includes(s)) continue;
        const d = gdist(c.g, s.c);
        if (d < SPEC_T && d < bd) {
          bd = d;
          best = s;
        }
      }
    }
    if (!best) {
      const s = {
        id: w.nextSp++,
        name: makeName(w.rng, w.names),
        c: cloneG(c.g),
        color: hueColor(c.g.hue, 62, 1),
        count: 0,
        born: w.time,
        extinct: false,
        peak: 0,
        parent: c.sp || c.psp || 0,
        bornReal: realOf(w),
        died: null,
        diedReal: null,
        nick: "",
        bornPop: 0
      };
      w.species.push(s);
      best = s;
      if (announce) born.push(s.name);
    }
    c.sp = best.id;
  }
  for (const s of w.species) {
    if (s.extinct) continue;
    let n = 0;
    const sum = { seg: 0, girth: 0, tail: 0, flag: 0, eyes: 0, hue: 0, glow: 0, size: 0, speed: 0, sense: 0, diet: 0, aggr: 0, mut: 0, fins: 0, shape: 0 };
    let hx = 0, hy = 0;
    for (const c of w.creatures) {
      if (!c.alive || c.sp !== s.id) continue;
      n++;
      for (const k of GENES) {
        if (k === "hue") continue;
        sum[k] += c.g[k];
      }
      const hr = c.g.hue * Math.PI / 180;
      hx += Math.cos(hr);
      hy += Math.sin(hr);
    }
    if (n === 0) {
      if (w.time - s.born > 4) {
        s.extinct = true;
        s.died = w.time;
        s.diedReal = realOf(w);
        w.extinctions++;
        if (w.log) logEvent(w, "extinct", s);
      }
      s.count = 0;
      continue;
    }
    for (const k of GENES) if (k !== "hue") s.c[k] = sum[k] / n;
    s.c.hue = (Math.atan2(hy, hx) * 180 / Math.PI + 360) % 360;
    s.count = n;
    s.color = hueColor(s.c.hue, 62, 1);
    if (n > s.peak) s.peak = n;
  }
  return born;
}
function sample(w) {
  const counts = w.species.map((s) => s.count);
  w.history.push({ t: w.time, counts });
  if (w.history.length > 160) w.history.shift();
}
const scratch = [];
function simulate(w, dt) {
  w.time += dt;
  w.step++;
  const { W, H } = w;
  rebuild(w);
  let aliveFood = 0;
  for (const f of w.food) {
    if (!f.alive) continue;
    aliveFood++;
    f.ph += dt * 1.3;
    f.x += Math.sin(f.ph * 0.7 + w.time * 0.2) * 4 * dt;
    f.y += Math.cos(f.ph * 0.5) * 3 * dt - 1.5 * dt;
    if (w.cur.on) {
      const dx = f.x - w.cur.x, dy = f.y - w.cur.y;
      const d = Math.hypot(dx, dy) + 1;
      if (d < 160) {
        const k = (1 - d / 160) * 60 * dt;
        f.x += -dy / d * k + dx / d * k * 0.6;
        f.y += dx / d * k + dy / d * k * 0.6;
      }
    }
    f.x = (f.x + W) % W;
    f.y = (f.y + H) % H;
  }
  const env = w.env || DEFAULT_ENV;
  const grow = 16 * env.food * dt * (1 - aliveFood / FOOD_CAP);
  if (w.rng() < grow) addFood(w, w.rng() * W, w.rng() * H);
  const newborns = [];
  const pop = w.creatures.reduce((n, c) => n + (c.alive ? 1 : 0), 0);
  for (let i = 0; i < w.creatures.length; i++) {
    const c = w.creatures[i];
    if (!c.alive) continue;
    const g = c.g;
    c.crowd = 0;
    c.age += dt;
    c.cool -= dt;
    c.flash = Math.max(0, c.flash - dt * 3);
    const sizeF = 0.6 + g.size * 0.8;
    const maxSp = (22 + g.speed * 46) / Math.sqrt(sizeF);
    const sense = 40 + g.sense * 110;
    let sx = 0, sy = 0;
    let bestFood = null;
    let bfd = Infinity;
    if (g.diet < 0.75) {
      const ids2 = nearby(w.fgrid, c.x, c.y, sense, scratch);
      for (const j of ids2) {
        const f = w.food[j];
        if (!f.alive) continue;
        const dx = f.x - c.x, dy = f.y - c.y;
        let d = dx * dx + dy * dy;
        if (g.diet < 0.62 && (f.kind || 0) !== nicheOf(g)) d *= 6;
        if (d < bfd) {
          bfd = d;
          bestFood = f;
        }
      }
    }
    let prey = null;
    let pd = Infinity;
    let threat = null;
    let mate = null;
    const ids = nearby(w.grid, c.x, c.y, sense, scratch.slice());
    for (const j of ids) {
      const o = w.creatures[j];
      if (!o.alive || o === c) continue;
      const dx = o.x - c.x, dy = o.y - c.y;
      const d = Math.hypot(dx, dy);
      if (d > sense) continue;
      if (o.g.diet > 0.5 && o.g.diet > g.diet + 0.15 && bodyLen(o.g) > bodyLen(g) * 0.75 && g.diet < 0.7) {
        const k = (1 - d / sense) * 2.2;
        sx -= dx / (d + 0.01) * k;
        sy -= dy / (d + 0.01) * k;
        threat = o;
      }
      if (g.diet > 0.36 && o.e > 5 && bodyLen(o.g) < bodyLen(g) * 1.25 && o.sp !== c.sp ? true : g.diet > 0.36 && o.sp === c.sp && g.aggr > 0.7 && bodyLen(o.g) < bodyLen(g)) {
        const dd = d * d;
        if (dd < pd) {
          pd = dd;
          prey = o;
        }
      }
      if (!mate && o.sp === c.sp && o.cool <= 0 && o.e > reproCost(o.g) && d < 40) mate = o;
      if (o.sp === c.sp && d < 46) c.crowd = (c.crowd || 0) + 1;
      // separation
      if (d < 14 * sizeF && d > 0.01) {
        sx -= dx / d * 0.8;
        sy -= dy / d * 0.8;
      }
    }
    const hunger = clamp(1 - c.e / 80, 0.15, 1);
    let want = maxSp * (0.45 + 0.4 * hunger);
    if (prey && g.diet > 0.36 && (g.diet > 0.62 || !bestFood || c.e < 60)) {
      const dx = prey.x - c.x, dy = prey.y - c.y;
      const d = Math.hypot(dx, dy) + 0.01;
      const k = 1.6 * g.diet * (0.6 + g.aggr);
      sx += dx / d * k;
      sy += dy / d * k;
      want = maxSp * (0.8 + 0.2 * g.aggr);
    } else if (bestFood) {
      const dx = bestFood.x - c.x, dy = bestFood.y - c.y;
      const d = Math.hypot(dx, dy) + 0.01;
      const k = 1.4 * (1 - g.diet * 0.6);
      sx += dx / d * k;
      sy += dy / d * k;
    } else {
      c.ph += dt * 0.9;
      sx += Math.cos(c.a + Math.sin(c.ph) * 0.8) * 0.6;
      sy += Math.sin(c.a + Math.sin(c.ph) * 0.8) * 0.6;
    }
    if (threat) want = maxSp;
    if (w.cur.on) {
      const dx = c.x - w.cur.x, dy = c.y - w.cur.y;
      const d = Math.hypot(dx, dy) + 1;
      if (d < 180) {
        const k = (1 - d / 180) * 3;
        sx += -dy / d * k + dx / d * k * 0.5;
        sy += dx / d * k + dy / d * k * 0.5;
      }
    }
    if (sx !== 0 || sy !== 0) {
      const wantA = Math.atan2(sy, sx);
      const turn = 3.2 * dt;
      const diff = wrapAngle(wantA - c.a);
      c.a += clamp(diff, -turn, turn);
    }
    const flow = Math.sin(c.y * 0.01 + w.time * 0.15) * 3;
    const sp = Math.hypot(c.vx, c.vy);
    const acc = 60;
    c.vx += (Math.cos(c.a) * want - c.vx) * Math.min(1, acc * dt / Math.max(1, sp + 10)) * 2;
    c.vy += (Math.sin(c.a) * want - c.vy) * Math.min(1, acc * dt / Math.max(1, sp + 10)) * 2;
    c.x += (c.vx + flow) * dt;
    c.y += c.vy * dt;
    if (c.x < 0) c.x += W;
    if (c.x >= W) c.x -= W;
    if (c.y < 0) c.y += H;
    if (c.y >= H) c.y -= H;
    const reach = bodyLen(g) * 0.45 + 4;
    if (g.diet < 0.8) {
      const fids = nearby(w.fgrid, c.x, c.y, reach + 6, scratch);
      for (const j of fids) {
        const f = w.food[j];
        if (!f.alive) continue;
        if (Math.hypot(f.x - c.x, f.y - c.y) < reach) {
          f.alive = false;
          c.e += 26 * f.v * Math.pow(1 - g.diet, 1.2) * 1.08 * (g.diet < 0.62 && (f.kind || 0) !== nicheOf(g) ? 0.12 : 1);
          c.flash = 0.6;
          break;
        }
      }
    }
    if (prey && g.diet > 0.36) {
      const d = Math.hypot(prey.x - c.x, prey.y - c.y);
      if (d < reach + bodyLen(prey.g) * 0.4) {
        const chance = clamp(0.35 + g.aggr * 0.5 + (bodyLen(g) - bodyLen(prey.g)) * 0.03, 0.1, 0.95);
        if (w.rng() < chance) {
          prey.alive = false;
          c.e += (26 + prey.e * 0.7 + bodyLen(prey.g) * 1.6) * (0.5 + g.diet * 0.5);
          c.flash = 1;
          w.ripples.push({ x: prey.x, y: prey.y, t: 0, kind: 2 });
        } else {
          prey.vx += (prey.x - c.x) * 3;
          prey.vy += (prey.y - c.y) * 3;
        }
      }
    }
    const v = Math.hypot(c.vx, c.vy);
    const cost = 0.55 + g.size * 0.9 + g.seg * 0.05 + v / Math.max(1, maxSp) * (0.5 + g.speed * 0.9) * sizeF + g.sense * 0.15;
    c.e -= cost * dt * 1.15 * env.metab * (1 + 0.05 * Math.min(c.crowd || 0, 10)) * nicheCrowd(w, c);
    const rc = reproCost(g);
    if (c.e > rc && c.cool <= 0 && c.age > 6 && pop + newborns.length < POP_CAP) {
      let child = cloneG(g);
      let gen = c.gen + 1;
      if (mate && w.rng() < 0.22) {
        child = cross(g, mate.g);
        gen = Math.max(c.gen, mate.gen) + 1;
        mate.e -= rc * 0.15;
        mate.cool = 4;
      }
      child = mutate(child, w.rng);
      const share = c.e * 0.42;
      c.e -= share + 4;
      c.cool = 5 + w.rng() * 4;
      const ang = w.rng() * Math.PI * 2;
      newborns.push({ psp: c.sp || c.psp || 0, x: c.x + Math.cos(ang) * 8, y: c.y + Math.sin(ang) * 8, g: child, gen, e: share });
      c.kids = (c.kids || 0) + 1;
      if (mate && gen === Math.max(c.gen, mate.gen) + 1) mate.kids = (mate.kids || 0) + 1;
      noteOffspring(w, c);
      w.births++;
    }
    if (c.e <= 0 || c.age > c.life) {
      c.alive = false;
      if (c.e > -30) addFood(w, c.x, c.y);
    }
  }
  for (const n of newborns) {
    const ch = spawn(w, (n.x + W) % W, (n.y + H) % H, n.g, n.gen, n.e);
    ch.psp = n.psp || 0;
    ch.cool = 6;
  }
  if (w.cur.on) {
    w.cur.t += dt;
  }
  for (const r of w.ripples) r.t += dt;
  w.ripples = w.ripples.filter((r) => r.t < 1.6);
  if (w.step % 120 === 0) {
    w.creatures = w.creatures.filter((c) => c.alive);
    w.food = w.food.filter((f) => f.alive);
  }
  let born = [];
  w.clsAcc = (w.clsAcc || 0) + dt;
  w.smpAcc = (w.smpAcc || 0) + dt;
  if (w.clsAcc >= 20 / 30 - 1e-9) { w.clsAcc = 0; born = classify(w, true); afterClassify(w, born); }
  if (w.smpAcc >= 1 - 1e-9) { w.smpAcc = 0; sample(w); }
  w.reseedAcc = (w.reseedAcc || 0) + dt;
  if (w.reseedAcc >= 2 - 1e-9) {
    w.reseedAcc = 0;
    lifeSupport(w);
    const alive = w.creatures.some((c) => c.alive);
    if (!alive) {
      const g = { seg: 3, girth: 0.5, tail: 0.4, flag: 1, eyes: 1, hue: w.rng() * 360, glow: 0.7, size: 0.4, speed: 0.5, sense: 0.5, diet: 0.1, aggr: 0.3, mut: 0.5, fins: 0.5, shape: 0.5 };
      for (let i = 0; i < 12; i++) spawn(w, w.rng() * W, w.rng() * H, mutate(g, w.rng), 1, 60);
    }
  }
  return born;
}
function reproCost(g) {
  return 78 + g.size * 40 + g.seg * 2;
}
function drawCreature(ctx, c, t, scale) {
  const g = c.g;
  const L = bodyLen(g) * scale;
  const n = Math.max(2, Math.round(g.seg));
  const spd = Math.hypot(c.vx, c.vy);
  const wag = 0.35 + Math.min(1, spd / 40) * 0.55;
  const freq = 5 + g.speed * 5;
  const ph = t * freq + c.ph;
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.rotate(c.a);
  const col = hueColor(g.hue, 64, 1);
  const glowA = 0.25 + g.glow * 0.55 + c.flash * 0.3;
  const halo = ctx.createRadialGradient(0, 0, 0, -L * 0.3, 0, L * 1.1);
  halo.addColorStop(0, hueColor(g.hue, 60, glowA * 0.55));
  halo.addColorStop(1, hueColor(g.hue, 60, 0));
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(-L * 0.3, 0, L * 1.1, 0, Math.PI * 2);
  ctx.fill();
  const pts = [];
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1);
    const x = -u * L;
    const y = Math.sin(ph - u * 3.2) * L * 0.16 * wag * u;
    const taper = 1 - u * (0.35 + g.shape * 0.5);
    const bulge = 0.75 + 0.35 * Math.sin(u * Math.PI);
    const r = L * (0.13 + g.girth * 0.13) * taper * bulge * (i === 0 ? 1.15 : 1);
    pts.push({ x, y, r });
  }
  if (g.tail > 0.05) {
    const last = pts[n - 1];
    const tl = L * (0.3 + g.tail * 1.1);
    ctx.strokeStyle = hueColor(g.hue, 70, 0.55 + g.glow * 0.3);
    ctx.lineWidth = Math.max(0.8, L * 0.05);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(last.x, last.y);
    const segs = 6;
    for (let k = 1; k <= segs; k++) {
      const u = k / segs;
      ctx.lineTo(last.x - u * tl, last.y + Math.sin(ph - 3.2 - u * 2.4) * tl * 0.35 * wag * u);
    }
    ctx.stroke();
    if (g.tail > 0.6) {
      const ex = last.x - tl;
      const ey = last.y + Math.sin(ph - 3.2 - 2.4) * tl * 0.35 * wag;
      ctx.fillStyle = hueColor((g.hue + 30) % 360, 72, 0.5);
      ctx.beginPath();
      ctx.moveTo(ex, ey);
      ctx.lineTo(ex - tl * 0.25, ey - tl * 0.22);
      ctx.lineTo(ex - tl * 0.25, ey + tl * 0.22);
      ctx.closePath();
      ctx.fill();
    }
  }
  const fc = Math.round(g.flag);
  for (let f = 0; f < fc; f++) {
    const side = f % 2 === 0 ? 1 : -1;
    const idx = Math.min(n - 1, 1 + Math.floor(f / 2));
    const p = pts[idx];
    ctx.strokeStyle = hueColor((g.hue + 50) % 360, 75, 0.45);
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y + side * p.r * 0.6);
    for (let k = 1; k <= 5; k++) {
      const u = k / 5;
      ctx.lineTo(p.x - u * L * 0.5 - u * L * 0.1, p.y + side * (p.r + u * L * 0.35) + Math.sin(ph * 1.3 + k + f) * L * 0.06 * u);
    }
    ctx.stroke();
  }
  if (g.fins > 0.35) {
    const p = pts[Math.min(n - 1, 1)];
    const fl = L * 0.25 * g.fins;
    const flap = Math.sin(ph * 1.1) * 0.4;
    ctx.fillStyle = hueColor((g.hue + 20) % 360, 70, 0.35);
    for (const side of [1, -1]) {
      ctx.beginPath();
      ctx.moveTo(p.x + fl * 0.3, p.y + side * p.r * 0.5);
      ctx.quadraticCurveTo(p.x - fl * 0.4, p.y + side * (p.r + fl) * (1 + flap * side * 0.3), p.x - fl * 1.1, p.y + side * p.r * 0.8);
      ctx.closePath();
      ctx.fill();
    }
  }
  for (let i = n - 1; i >= 0; i--) {
    const p = pts[i];
    const grd = ctx.createRadialGradient(p.x - p.r * 0.3, p.y - p.r * 0.3, p.r * 0.1, p.x, p.y, p.r * 1.05);
    grd.addColorStop(0, hueColor(g.hue, 82, 0.95));
    grd.addColorStop(0.6, col.replace(", 1)", ", 0.85)"));
    grd.addColorStop(1, hueColor(g.hue, 40, 0.55));
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, p.r * 1.15, p.r, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = hueColor((g.hue + 180) % 360, 85, 0.35 + g.glow * 0.4);
  for (let i = 1; i < n; i++) {
    const p = pts[i];
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(0.6, p.r * 0.22), 0, Math.PI * 2);
    ctx.fill();
  }
  const ec = Math.round(g.eyes);
  const head = pts[0];
  for (let e = 0; e < ec; e++) {
    const side = ec === 1 ? 0 : e % 2 === 0 ? 1 : -1;
    const back = Math.floor(e / 2) * head.r * 0.7;
    const ex = head.x + head.r * 0.35 - back;
    const ey = head.y + side * head.r * (ec === 1 ? 0 : 0.55);
    const er = Math.max(1, head.r * 0.32);
    ctx.fillStyle = "rgba(240, 250, 255, 0.95)";
    ctx.beginPath();
    ctx.arc(ex, ey, er, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = g.diet > 0.6 ? "rgba(255, 90, 70, 0.95)" : "rgba(10, 20, 40, 0.95)";
    ctx.beginPath();
    ctx.arc(ex + er * 0.3, ey, er * 0.5, 0, Math.PI * 2);
    ctx.fill();
  }
  if (g.diet > 0.62) {
    ctx.strokeStyle = "rgba(255, 220, 200, 0.7)";
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(head.x + head.r * 1.1, head.y - head.r * 0.25);
    ctx.lineTo(head.x + head.r * 0.6, head.y);
    ctx.lineTo(head.x + head.r * 1.1, head.y + head.r * 0.25);
    ctx.stroke();
  }
  ctx.restore();
}
function drawWorld(ctx, w, t, dpr, chartH, topPad, selected) {
  const W = w.W, H = w.H;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#04101f");
  bg.addColorStop(0.45, "#020a16");
  bg.addColorStop(1, "#01040a");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < 3; i++) {
    const x = (i * 0.37 + 0.15) * W + Math.sin(t * 0.05 + i) * 30;
    const sh = ctx.createLinearGradient(x, 0, x + 60, H * 0.8);
    sh.addColorStop(0, "rgba(60, 140, 200, 0.07)");
    sh.addColorStop(1, "rgba(60, 140, 200, 0)");
    ctx.fillStyle = sh;
    ctx.beginPath();
    ctx.moveTo(x - 20, 0);
    ctx.lineTo(x + 50, 0);
    ctx.lineTo(x + 140, H * 0.85);
    ctx.lineTo(x - 10, H * 0.85);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  for (const p of w.particles) {
    const px = (p.x + Math.sin(t * 0.1 + p.ph) * 8 * p.z + W) % W;
    const py = (p.y + t * 4 * p.z) % H;
    ctx.fillStyle = "rgba(170, 210, 240, " + (0.06 + p.z * 0.16) + ")";
    ctx.beginPath();
    ctx.arc(px, py, p.r * p.z, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "rgba(3, 10, 22, 0.9)";
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let x = 0; x <= W; x += 12) {
    const y = H - chartH - 18 - Math.sin(x * 0.013 + 1.3) * 14 - Math.sin(x * 0.031) * 7;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fill();
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (const f of w.food) {
    if (!f.alive) continue;
    const pulse = 0.7 + 0.3 * Math.sin(f.ph * 2 + t);
    const r = 5.5 * f.v * pulse;
    const grd = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, r);
    grd.addColorStop(0, "rgba(210, 255, 190, 0.95)");
    grd.addColorStop(0.35, "rgba(120, 240, 170, 0.45)");
    grd.addColorStop(1, "rgba(80, 220, 160, 0)");
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.arc(f.x, f.y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  const scale = clamp(W / 420, 0.8, 1.25) * 1.55;
  for (const c of w.creatures) {
    if (!c.alive) continue;
    drawCreature(ctx, c, t, scale);
    if (c.id === selected) {
      ctx.strokeStyle = "rgba(255, 255, 255, 0.75)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(c.x - bodyLen(c.g) * scale * 0.35, c.y, bodyLen(c.g) * scale * 0.9 + 6, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  for (const r of w.ripples) {
    const k = r.t / 1.6;
    ctx.strokeStyle = r.kind === 2 ? "rgba(255, 170, 140, " + (1 - k) * 0.5 + ")" : "rgba(150, 220, 255, " + (1 - k) * 0.6 + ")";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(r.x, r.y, 4 + k * (r.kind === 1 ? 90 : 26), 0, Math.PI * 2);
    ctx.stroke();
  }
  if (w.cur.on) {
    const k = w.cur.t * 1.5 % 1;
    ctx.strokeStyle = "rgba(140, 200, 255, " + (1 - k) * 0.35 + ")";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(w.cur.x, w.cur.y, 20 + k * 120, 0, Math.PI * 2);
    ctx.stroke();
  }
  const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
  vg.addColorStop(0, "rgba(0,0,0,0)");
  vg.addColorStop(1, "rgba(0,0,0,0.55)");
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);
  drawChart(ctx, w, chartH, topPad);
}
function drawChart(ctx, w, chartH, _topPad) {
  const W = w.W, H = w.H;
  const top = H - chartH;
  ctx.fillStyle = "rgba(1, 4, 10, 0.72)";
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
    for (const s of hist) if ((s.counts[si] ?? 0) > 0) {
      any = true;
      break;
    }
    if (!any) continue;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const x = i / (n - 1) * W;
      const v = hist[i].counts[si] ?? 0;
      const y = H - (base[i] + v) / maxTot * (chartH - 6);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    for (let i = n - 1; i >= 0; i--) {
      const x = i / (n - 1) * W;
      const y = H - base[i] / maxTot * (chartH - 6);
      ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = sp.color.replace(", 1)", ", 0.75)");
    ctx.fill();
    for (let i = 0; i < n; i++) base[i] += hist[i].counts[si] ?? 0;
  }
}

// Negative frequency dependence: a species that dominates its plankton strain pays more,
// so rarer species in the same strain, and species in other strains, get room to persist.
function nicheCrowd(w, c) {
  let sp = null;
  for (const s of w.species) if (s.id === c.sp) { sp = s; break; }
  if (!sp) return 1;
  const niche = nicheOf(sp.c);
  let inNiche = 0, mine = 0;
  for (const s of w.species) {
    if (s.extinct || s.count <= 0) continue;
    if (s.id === sp.id) mine = s.count;
    if (nicheOf(s.c) === niche || s.c.diet > 0.62) inNiche += s.count;
  }
  if (inNiche <= 0) return 1;
  const share = mine / inNiche;
  return 1 + 0.9 * Math.max(0, share - 0.34);
}
