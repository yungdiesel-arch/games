/* Genesis Pool v2 — Long-term life: eras, seasons, events, records, v1->v2 migration, catch-up. */
"use strict";

const SCHEMA = 2;
const DAY_MS = 86400000;
const DEFAULT_ENV = { food: 1, metab: 1, current: 1, mutBoost: 0, foodMix: [0.36, 0.32, 0.32] };

const SEASON_LEN_DAYS = 7;
const SEASONS = [
  { name: "Bloom", food: 1.22, metab: 1.0, tint: [38, 195, 168], foodCol: [185, 255, 200] },
  { name: "High Sun", food: 1.06, metab: 1.0, tint: [56, 148, 228], foodCol: [210, 255, 190] },
  { name: "Drift", food: 0.94, metab: 1.02, tint: [165, 108, 225], foodCol: [240, 228, 168] },
  { name: "Long Night", food: 0.84, metab: 1.06, tint: [66, 108, 198], foodCol: [168, 218, 255] },
];

// Slowly drifting environmental eras (each lasts ~5 real days, driving body-plan divergence)
const ERA_LEN_DAYS = 5;
const ERAS = [
  { name: "Sunlit Bloom",   food: 1.15, metab: 0.96, current: 0.9, mutBoost: 0, foodMix: [0.50, 0.28, 0.22], tint: [40, 210, 190] },
  { name: "Abyssal Drift",  food: 1.02, metab: 1.00, current: 1.8, mutBoost: 0, foodMix: [0.35, 0.25, 0.40], tint: [60, 120, 230] },
  { name: "Twilight Hunt",  food: 0.98, metab: 1.02, current: 1.1, mutBoost: 0, foodMix: [0.28, 0.44, 0.28], tint: [145, 90, 220] },
  { name: "Thermal Age",    food: 1.12, metab: 1.04, current: 1.2, mutBoost: 0, foodMix: [0.22, 0.28, 0.50], tint: [220, 115, 70] },
  { name: "Iron Tide",      food: 0.92, metab: 1.08, current: 1.5, mutBoost: 0, foodMix: [0.30, 0.35, 0.35], tint: [90, 145, 185] },
  { name: "Radiant Surge",  food: 1.18, metab: 0.98, current: 1.3, mutBoost: 1, foodMix: [0.34, 0.33, 0.33], tint: [120, 230, 160] },
];

const EVENT_INFO = {
  bloom:     { name: "Plankton bloom",       icon: "✿", dur: 150 },
  cold:      { name: "Cold snap",            icon: "❄", dur: 120 },
  vent:      { name: "Volcanic vent",        icon: "▲", dur: 180 },
  meteor:    { name: "Meteor of new genes",  icon: "☄", dur: 0 },
  mutagen:   { name: "Radiant mutation wave",icon: "✧", dur: 140 },
  immigrant: { name: "Drifters arrived",     icon: "≈", dur: 0 },
  reseed:    { name: "Life rekindled",       icon: "✦", dur: 0 },
};

function initExtras(w) {
  w.createdReal = Date.now();
  w.realCursor = w.createdReal;
  w.timeline = [];
  w.records = { oldest: null, largest: null, offspring: null };
  w.active = [];
  w.nextEventReal = w.createdReal + (0.6 + w.rng() * 1.1) * DAY_MS;
  w.vent = null;
  w.env = { ...DEFAULT_ENV };
  w.lowSince = null;
  w.followId = -1;
  w.totalBirths = 0;
  w.lineage = 1;
  w.eventsSeen = 0;
}

function realOf(w) { return w.realCursor || Date.now(); }
function worldAgeDays(w, now) { return Math.max(0, ((now || Date.now()) - w.createdReal) / DAY_MS); }

function seasonAt(w, real) {
  const d = Math.max(0, (real - w.createdReal) / DAY_MS);
  const x = d / SEASON_LEN_DAYS;
  const i = Math.floor(x) % SEASONS.length;
  const f = x - Math.floor(x);
  const j = (i + 1) % SEASONS.length;
  const b = f > 0.8 ? (f - 0.8) / 0.2 * 0.5 : 0;
  const a = SEASONS[i], n = SEASONS[j];
  const mix = (k) => a[k] + (n[k] - a[k]) * b;
  return {
    index: i, name: a.name, frac: f,
    food: mix("food"), metab: mix("metab"),
    tint: a.tint.map((v, k) => v + (n.tint[k] - v) * b),
    foodCol: a.foodCol.map((v, k) => v + (n.foodCol[k] - v) * b),
    day: Math.floor(f * SEASON_LEN_DAYS) + 1,
  };
}

function eraAt(w, real) {
  const d = Math.max(0, (real - w.createdReal) / DAY_MS);
  const idx = Math.floor(d / ERA_LEN_DAYS) % ERAS.length;
  return ERAS[idx];
}

function daylightAt(real) {
  const d = new Date(real);
  const h = d.getHours() + d.getMinutes() / 60;
  const x = Math.cos((h - 13) / 24 * Math.PI * 2);
  return clamp((x + 0.35) / 1.1, 0, 1);
}

function logEvent(w, kind, data) {
  const e = { kind, real: realOf(w), sim: w.time };
  if (data) Object.assign(e, data);
  w.timeline.push(e);
  if (w.timeline.length > 360) {
    const i = w.timeline.findIndex((x) => x.kind === "extinct" || x.kind === "species");
    w.timeline.splice(i >= 0 ? i : 0, 1);
  }
}

function speciesName(s) { return s ? (s.nick || s.name) : "Unknown"; }

function afterClassify(w, born) {
  if (!w.timeline) return;
  for (const s of w.species) {
    if (s.extinct) continue;
    if (!s.announced && s.count >= 3 && w.time - s.born > 3) {
      s.announced = true;
      const p = w.species.find((q) => q.id === s.parent);
      const tr = getTraits(s.c);
      logEvent(w, "species", {
        sp: s.id, name: speciesName(s), from: p ? speciesName(p) : null,
        hue: Math.round(s.c.hue), arch: tr.archetype,
      });
    }
  }
  for (const nm of born) {
    const s = w.species.find((q) => q.name === nm && !q.extinct);
    if (s && w.pendingBorn) w.pendingBorn.push(s.id);
  }
  updateRecords(w);
}

function creatureLabel(w, c) {
  const s = w.species.find((q) => q.id === c.sp);
  return (c.nick ? c.nick + " · " : "") + speciesName(s);
}

function noteOffspring(w, c) {
  w.totalBirths = (w.totalBirths || 0) + 1;
  let pop = 0;
  for (const k of w.creatures) if (k.alive) pop++;
  w.lineage = (w.lineage || 1) + 1 / Math.max(6, pop);
  const r = w.records;
  if (!r) return;
  if (!r.offspring || c.kids > r.offspring.kids) {
    r.offspring = { id: c.id, kids: c.kids, label: creatureLabel(w, c), sp: c.sp, gen: c.gen, g: roundG(c.g), real: realOf(w) };
  }
}

function updateRecords(w) {
  const r = w.records;
  if (!r) return;
  for (const c of w.creatures) {
    if (!c.alive) continue;
    if (!r.oldest || c.age > r.oldest.age) {
      if (!r.oldest || c.id !== r.oldest.id || c.age - r.oldest.age > 2)
        r.oldest = { id: c.id, age: c.age, label: creatureLabel(w, c), sp: c.sp, gen: c.gen, g: roundG(c.g), real: realOf(w) };
    }
    const L = bodyLen(c.g);
    if (!r.largest || L > r.largest.len) {
      r.largest = { id: c.id, len: L, label: creatureLabel(w, c), sp: c.sp, gen: c.gen, g: roundG(c.g), real: realOf(w) };
    }
    if (c.kids && (!r.offspring || c.kids > r.offspring.kids)) {
      r.offspring = { id: c.id, kids: c.kids, label: creatureLabel(w, c), sp: c.sp, gen: c.gen, g: roundG(c.g), real: realOf(w) };
    }
  }
}

function longestSpecies(w) {
  let best = null;
  const now = w.time;
  for (const s of w.species) {
    const end = s.extinct ? (s.died ?? now) : now;
    const span = end - s.born;
    if (!best || span > best.span) best = { s, span };
  }
  return best;
}

// ---------- environment, eras, events, life support ----------
function computeEnv(w) {
  const real = realOf(w);
  const se = seasonAt(w, real);
  const era = eraAt(w, real);
  const light = daylightAt(real);
  let food = se.food * era.food * (0.9 + 0.2 * light);
  let metab = se.metab * era.metab;
  let current = era.current;
  let mutBoost = era.mutBoost;
  w.active = (w.active || []).filter((a) => w.time < a.until);
  for (const a of w.active) {
    if (a.kind === "bloom") food *= 1.85;
    if (a.kind === "cold") { food *= 0.6; metab *= 1.18; }
    if (a.kind === "vent") food *= 1.25;
    if (a.kind === "mutagen") mutBoost = 1;
  }
  w.env = { food, metab, current, mutBoost, foodMix: era.foodMix };
  w.season = se;
  w.era = era;
  w.light = light;
}

const ARCHETYPES = ["jelly", "walker", "hunter", "angler", "drifter", "ceph"];

function startEvent(w, kind) {
  const info = EVENT_INFO[kind];
  if (!info) return;
  w.eventsSeen = (w.eventsSeen || 0) + 1;
  if (info.dur > 0) w.active.push({ kind, until: w.time + info.dur });
  if (kind === "bloom") {
    for (let i = 0; i < 75; i++) addFood(w, w.rng() * w.W, w.rng() * w.H * 0.45, 0);
  } else if (kind === "vent") {
    w.vent = { x: w.W * (0.2 + w.rng() * 0.6), until: w.time + info.dur };
  } else if (kind === "cold") {
    for (const c of w.creatures) if (c.alive && w.rng() < 0.22) c.e -= 7;
  } else if (kind === "meteor") {
    // Rare macro-mutation event: introduces a radical new body-plan archetype!
    const arch = ARCHETYPES[Math.floor(w.rng() * ARCHETYPES.length)];
    const g0 = archetypeGenome(w.rng, arch);
    const n = 7 + Math.floor(w.rng() * 4);
    const x0 = w.W * (0.15 + w.rng() * 0.7);
    const y0 = arch === "walker" ? seafloorY(w, x0) - 25 : w.H * (0.15 + w.rng() * 0.45);
    for (let i = 0; i < n; i++) {
      const g = mutate(g0, w.rng, false);
      spawn(w, x0 + (w.rng() - 0.5) * 60, y0 + (w.rng() - 0.5) * 40, g, 1, 95);
    }
    w.ripples.push({ x: x0, y: y0, t: 0, kind: 1 });
  } else if (kind === "mutagen") {
    // Sparks immediate macro-mutations in several live creatures' next offspring
    const live = w.creatures.filter((c) => c.alive);
    for (let i = 0; i < Math.min(6, live.length); i++) {
      const c = live[Math.floor(w.rng() * live.length)];
      spawn(w, c.x + (w.rng() - 0.5) * 20, c.y + (w.rng() - 0.5) * 20, mutate(c.g, w.rng, true), c.gen + 1, 70);
    }
  }
  logEvent(w, kind, {});
  if (w.onEvent) w.onEvent(kind);
}

function immigrants(w, n, arch, logKind) {
  const g0 = archetypeGenome(w.rng, arch);
  const side = Math.floor(w.rng() * 2);
  for (let i = 0; i < n; i++) {
    const g = mutate(g0, w.rng, false);
    const x = side === 0 ? 12 + w.rng() * 40 : w.W - 12 - w.rng() * 40;
    const y = arch === "walker" ? seafloorY(w, x) - 14 : arch === "drifter" ? 20 + w.rng() * w.H * 0.28 : w.H * (0.25 + w.rng() * 0.45);
    spawn(w, x, y, g, 1, 95);
  }
  for (let i = 0; i < 28; i++) addFood(w, w.rng() * w.W, w.rng() * w.H, arch === "walker" ? 2 : arch === "drifter" ? 0 : 1);
  logEvent(w, logKind, { n, arch });
}

function lifeSupport(w) {
  if (!w.timeline) return;
  computeEnv(w);
  const real = realOf(w);
  if (real >= w.nextEventReal) {
    const kinds = ["bloom", "cold", "vent", "meteor", "mutagen"];
    const k = kinds[Math.floor(w.rng() * kinds.length)];
    startEvent(w, k);
    w.nextEventReal = real + (1.1 + w.rng() * 1.9) * DAY_MS;
  }
  if (w.vent) {
    if (w.time < w.vent.until) {
      for (let i = 0; i < 4; i++) {
        const vx = (w.vent.x + (w.rng() - 0.5) * 90 + w.W) % w.W;
        addFood(w, vx, seafloorY(w, vx) - 10 - w.rng() * 50, 2);
      }
    } else w.vent = null;
  }

  let pop = 0, pred = 0, graz = 0, walkers = 0, drifters = 0;
  for (const c of w.creatures) {
    if (!c.alive) continue;
    pop++;
    const tr = getTraits(c.g);
    if (tr.diet > 0.56) pred++; else graz++;
    if (tr.habitat === "floor") walkers++;
    if (tr.habitat === "surface") drifters++;
  }

  // Crash protection
  if (pop === 0) {
    immigrants(w, 10, "drifter", "reseed");
    immigrants(w, 8, "walker", "reseed");
    w.lowSince = null;
  } else if (pop < 16) {
    if (w.lowSince == null) w.lowSince = w.time;
    if (w.time - w.lowSince > 36) {
      immigrants(w, 9, w.rng() < 0.5 ? "drifter" : "jelly", "immigrant");
      w.lowSince = null;
    }
  } else w.lowSince = null;

  // Keep ecological niches & body-plan diversity alive over weeks
  if (pop >= 16 && pred === 0) {
    w.noPred = (w.noPred || 0) + 2;
    if (w.noPred > 240) { immigrants(w, 5, w.rng() < 0.5 ? "hunter" : "angler", "immigrant"); w.noPred = 0; }
  } else w.noPred = 0;

  if (pop >= 16 && graz < 5) {
    w.noGraz = (w.noGraz || 0) + 2;
    if (w.noGraz > 300) { immigrants(w, 8, w.rng() < 0.5 ? "drifter" : "jelly", "immigrant"); w.noGraz = 0; }
  } else w.noGraz = 0;

  if (pop >= 16 && walkers < 2) {
    w.noWalk = (w.noWalk || 0) + 2;
    if (w.noWalk > 260) { immigrants(w, 6, "walker", "immigrant"); w.noWalk = 0; }
  } else w.noWalk = 0;

  const liveSp = w.species.filter((s) => !s.extinct && s.count >= 2).length;
  if (liveSp < 5) {
    w.mono = (w.mono || 0) + 2;
    if (w.mono > 160) {
      const arch = ARCHETYPES[Math.floor(w.rng() * ARCHETYPES.length)];
      immigrants(w, 7, arch, "immigrant");
      w.mono = 0;
    }
  } else w.mono = 0;
}

// ---------- save / load / v1->v2 migration ----------
const r3 = (v) => Math.round(v * 1000) / 1000;

function serialize(w) {
  // Keep extinct species trimmed if there are hundreds so saves stay under ~1 MB
  const liveIds = new Set(w.species.filter((s) => !s.extinct).map((s) => s.id));
  let spList = w.species;
  if (spList.length > 260) {
    const keep = new Set(liveIds);
    // keep ancestors & notable species
    for (const s of spList) if (s.nick || s.peak >= 10) keep.add(s.id);
    for (const s of spList.slice(-120)) keep.add(s.id);
    spList = spList.filter((s) => keep.has(s.id));
  }
  return {
    schema: SCHEMA,
    app: "genesis-pool",
    savedAt: Date.now(),
    createdReal: w.createdReal,
    realCursor: w.realCursor,
    seed: w.seed,
    rngState: w.rng.getState(),
    W: w.W, H: w.H,
    time: w.time, step: w.step,
    nextId: w.nextId, nextSp: w.nextSp,
    maxGen: w.maxGen, extinctions: w.extinctions, births: w.births,
    totalBirths: w.totalBirths || 0,
    lineage: w.lineage || 1,
    founderG: w.founderG ? roundG(w.founderG) : null,
    creatures: w.creatures.filter((c) => c.alive).map((c) => {
      const o = { id: c.id, x: r3(c.x), y: r3(c.y), vx: r3(c.vx), vy: r3(c.vy), a: r3(c.a), e: r3(c.e), age: r3(c.age), life: r3(c.life), gen: c.gen, sp: c.sp, ph: r3(c.ph), cool: r3(c.cool), g: roundG(c.g) };
      if (c.nick) o.nick = c.nick;
      if (c.psp) o.psp = c.psp;
      if (c.fav) o.fav = 1;
      if (c.kids) o.kids = c.kids;
      return o;
    }),
    food: w.food.filter((f) => f.alive).map((f) => [r3(f.x), r3(f.y), r3(f.ph), r3(f.v), f.kind || 0]),
    species: spList.map((s) => ({
      id: s.id, name: s.name, nick: s.nick || "", c: roundG(s.c),
      founder: s.founder ? roundG(s.founder) : roundG(s.c),
      count: s.count, born: r3(s.born), extinct: s.extinct ? 1 : 0, peak: s.peak,
      parent: s.parent || 0, bornReal: s.bornReal || w.createdReal,
      died: s.died == null ? null : r3(s.died), diedReal: s.diedReal ?? null,
      announced: s.announced ? 1 : 0,
    })),
    history: w.history.map((h) => [Math.round(h.t), h.counts]),
    timeline: w.timeline,
    records: w.records,
    active: w.active,
    nextEventReal: w.nextEventReal,
    vent: w.vent,
    followId: w.followId || -1,
    names: [...w.names].slice(-400),
    clsAcc: w.clsAcc || 0, smpAcc: w.smpAcc || 0, reseedAcc: w.reseedAcc || 0,
    lowSince: w.lowSince ?? null, noPred: w.noPred || 0, noGraz: w.noGraz || 0, noWalk: w.noWalk || 0, mono: w.mono || 0,
    eventsSeen: w.eventsSeen || 0,
    ...(w.pendingCatchUp ? { pendingCatchUp: JSON.parse(JSON.stringify(w.pendingCatchUp)) } : {}),
  };
}

function migrate(data) {
  if (!data || typeof data !== "object") throw new Error("Not a Genesis Pool save");
  let v = data.schema || 0;
  if (v > SCHEMA) throw new Error("This save was made by a newer version of Genesis Pool");
  if (v < 2) {
    // Migrate v1 flat genomes to v2 modular body-plan genomes, preserving names, favorites, history!
    if (Array.isArray(data.creatures)) {
      for (const c of data.creatures) if (c.g) c.g = upgradeV1Genome(c.g);
    }
    if (Array.isArray(data.species)) {
      for (const s of data.species) {
        if (s.c) s.c = upgradeV1Genome(s.c);
        s.founder = s.c ? cloneG(s.c) : null;
      }
    }
    if (!data.founderG) {
      const first = (data.species && data.species[0] && data.species[0].c) || (data.creatures && data.creatures[0] && data.creatures[0].g);
      if (first) data.founderG = roundG(first);
    }
    if (data.records) {
      for (const k of ["oldest", "largest", "offspring"]) {
        if (data.records[k] && data.records[k].g) data.records[k].g = upgradeV1Genome(data.records[k].g);
      }
    }
    if (Array.isArray(data.timeline)) {
      for (const e of data.timeline) if (e.g) e.g = upgradeV1Genome(e.g);
    }
    v = 2;
  }
  data.schema = SCHEMA;
  return data;
}

function deserialize(raw, W, H) {
  const d = migrate(JSON.parse(JSON.stringify(raw)));
  const w = newWorld(d.seed, d.W || W, d.H || H);
  w.rng.setState(d.rngState);
  crossRng = w.rng;
  w.createdReal = d.createdReal;
  w.realCursor = d.realCursor || d.savedAt;
  w.time = d.time; w.step = d.step;
  w.nextId = d.nextId; w.nextSp = d.nextSp;
  w.maxGen = d.maxGen; w.extinctions = d.extinctions; w.births = d.births;
  w.totalBirths = d.totalBirths || 0;
  w.lineage = d.lineage || d.maxGen || 1;
  w.founderG = d.founderG ? cloneG(d.founderG) : w.founderG;
  w.creatures = d.creatures.map((c) => ({
    id: c.id, x: c.x, y: c.y, vx: c.vx, vy: c.vy, a: c.a, e: c.e, age: c.age, life: c.life, gen: c.gen,
    g: cloneG(c.g), sp: c.sp, ph: c.ph, cool: c.cool, tx: c.x, ty: c.y, alive: true, flash: 0,
    nick: c.nick || "", psp: c.psp || 0, fav: !!c.fav, kids: c.kids || 0,
  }));
  w.food = d.food.map((f) => ({ x: f[0], y: f[1], ph: f[2], v: f[3], alive: true, kind: f.length > 4 ? f[4] : foodKindAt(w, f[1]) }));
  w.species = d.species.map((s) => ({
    id: s.id, name: s.name, nick: s.nick || "", c: cloneG(s.c),
    founder: s.founder ? cloneG(s.founder) : cloneG(s.c),
    color: hueColor(s.c.hue, 64, 1), count: s.count, born: s.born,
    extinct: !!s.extinct, peak: s.peak, parent: s.parent || 0,
    bornReal: s.bornReal, died: s.died, diedReal: s.diedReal, announced: !!s.announced,
  }));
  w.history = (d.history || []).map((h) => ({ t: h[0], counts: h[1] }));
  w.timeline = d.timeline || [];
  w.records = d.records || { oldest: null, largest: null, offspring: null };
  w.active = d.active || [];
  w.nextEventReal = d.nextEventReal || (Date.now() + DAY_MS);
  w.vent = d.vent || null;
  w.followId = d.followId || -1;
  w.names = new Set(d.names || w.species.map((s) => s.name));
  w.clsAcc = d.clsAcc || 0; w.smpAcc = d.smpAcc || 0; w.reseedAcc = d.reseedAcc || 0;
  w.lowSince = d.lowSince ?? null; w.noPred = d.noPred || 0; w.noGraz = d.noGraz || 0; w.noWalk = d.noWalk || 0; w.mono = d.mono || 0;
  w.eventsSeen = d.eventsSeen || 0;
  w.savedAt = d.savedAt;
  const pending = d.pendingCatchUp;
  if (pending && Number.isFinite(pending.owed) && Number.isFinite(pending.done) &&
      Number.isFinite(pending.endReal) && Number.isFinite(pending.elapsedMs) &&
      pending.before && Array.isArray(pending.before.speciesIds) && Array.isArray(pending.before.liveIds)) {
    w.pendingCatchUp = pending;
  }
  if (W && H && (Math.abs(W - w.W) > 1 || Math.abs(H - w.H) > 1)) resizeWorld(w, W, H);
  computeEnv(w);
  return w;
}

function resizeWorld(w, W, H) {
  const sx = W / w.W, sy = H / w.H;
  for (const c of w.creatures) { c.x *= sx; c.y *= sy; }
  for (const f of w.food) { f.x *= sx; f.y *= sy; }
  for (const p of w.particles) { p.x *= sx; p.y *= sy; }
  if (w.vent) w.vent.x *= sx;
  w.W = W; w.H = H;
}

// ---------- catch-up ----------
function owedSimSeconds(elapsedMs) {
  const h = Math.max(0, elapsedMs / 3600000);
  if (elapsedMs < 60000) return 0;
  return 60 * (2.2 * h) / (1 + h / 40);
}

function snapshotStats(w) {
  const live = w.species.filter((s) => !s.extinct && s.count > 0);
  let pop = 0, pred = 0;
  for (const c of w.creatures) if (c.alive) { pop++; if (getTraits(c.g).diet > 0.56) pred++; }
  return {
    time: w.time, maxGen: w.maxGen, lineage: w.lineage || 1, births: w.totalBirths || 0,
    speciesIds: w.species.map((s) => s.id),
    liveIds: live.map((s) => s.id),
    extinctIds: w.species.filter((s) => s.extinct).map((s) => s.id),
    timelineLen: w.timeline.length,
    pop, pred,
  };
}

function buildRecap(w, before, elapsedMs) {
  const known = new Set(before.speciesIds);
  const wasLive = new Set(before.liveIds);
  const newSpecies = w.species.filter((s) => !known.has(s.id) && (s.announced || s.peak >= 3 || (!s.extinct && s.count >= 2)))
    .map((s) => ({ id: s.id, name: speciesName(s), g: roundG(s.c), extinct: s.extinct, count: s.count, arch: getTraits(s.c).archetype }));
  const extinct = w.species.filter((s) => s.extinct && wasLive.has(s.id)).map((s) => ({ id: s.id, name: speciesName(s), g: roundG(s.c) }));
  const live = w.species.filter((s) => !s.extinct && s.count > 0).sort((a, b) => b.count - a.count);
  const dom = live[0] || null;
  const events = w.timeline.slice(before.timelineLen).filter((e) => EVENT_INFO[e.kind]);
  let pop = 0;
  for (const c of w.creatures) if (c.alive) pop++;
  const maxDiv = live.reduce((m, s) => Math.max(m, divergenceScore(s.c, w.founderG)), 0);
  return {
    elapsedMs,
    generations: Math.max(0, Math.round(Math.max(w.maxGen, w.lineage || 1) - Math.max(before.maxGen, before.lineage || 1))),
    births: Math.max(0, (w.totalBirths || 0) - before.births),
    newSpecies, extinct,
    dominant: dom ? { id: dom.id, name: speciesName(dom), count: dom.count, g: roundG(dom.c), diet: dietLabel(getTraits(dom.c).diet), arch: getTraits(dom.c).archetype, div: divergenceScore(dom.c, w.founderG) } : null,
    liveSpecies: live.length,
    pop,
    maxDiv,
    era: eraAt(w, realOf(w)).name,
    events: events.map((e) => ({ kind: e.kind, name: EVENT_INFO[e.kind].name, icon: EVENT_INFO[e.kind].icon, real: e.real })),
    records: w.records,
  };
}

function catchUp(w, elapsedMs, onProgress) {
  const resumed = w.pendingCatchUp;
  const initialOwed = owedSimSeconds(elapsedMs);
  const startReal = w.realCursor;
  let endReal = startReal + elapsedMs;
  let before = snapshotStats(w);
  let owed = initialOwed;
  let totalElapsed = elapsedMs;
  let previousDone = 0;
  if (resumed) {
    owed = Math.max(0, resumed.owed - resumed.done) + initialOwed;
    endReal = Math.max(startReal, resumed.endReal);
    totalElapsed = resumed.elapsedMs;
    if (initialOwed > 0) {
      endReal += elapsedMs;
      totalElapsed += elapsedMs;
    }
    before = resumed.before;
    previousDone = resumed.done;
  }
  elapsedMs = totalElapsed;

  return new Promise((resolve, reject) => {
    const finish = () => {
      fastCatchUp = false;
      w.pendingCatchUp = null;
      w.realCursor = endReal;
      computeEnv(w);
      w.creatures = w.creatures.filter((c) => c.alive);
      w.food = w.food.filter((f) => f.alive);
      resolve(buildRecap(w, before, elapsedMs));
    };
    if (owed < 1 && !resumed) { w.realCursor = endReal; computeEnv(w); resolve(null); return; }
    let done = 0;
    const t0 = Date.now();
    const checkpoint = () => {
      w.pendingCatchUp = {
        owed: previousDone + owed,
        done: previousDone + done,
        endReal, elapsedMs: totalElapsed, before
      };
    };
    checkpoint();
    const stepChunk = () => {
      try {
        const c0 = Date.now();
        while (done < owed && Date.now() - c0 < 24) {
          const frac = done / owed;
          const left = owed - done;
          const dt = left > 12 ? 0.6 : 1 / 12;
          w.realCursor = startReal + (endReal - startReal) * frac;
          fastCatchUp = left > 12;
          simulate(w, Math.min(dt, left));
          done += Math.min(dt, left);
        }
        fastCatchUp = false;
        checkpoint();
        const total = previousDone + owed;
        if (onProgress) onProgress(total > 0 ? Math.min(1, (previousDone + done) / total) : 1, Date.now() - t0);
        if (done < owed) setTimeout(stepChunk, 0);
        else finish();
      } catch (e) {
        fastCatchUp = false;
        reject(e);
      }
    };
    stepChunk();
  });
}

function formatDuration(ms) {
  const m = Math.round(ms / 60000);
  if (m < 60) return m + (m === 1 ? " minute" : " minutes");
  const h = Math.floor(m / 60);
  if (h < 48) { const mm = m % 60; return h + " h" + (mm ? " " + mm + " min" : ""); }
  const d = Math.floor(h / 24);
  const hh = h % 24;
  return d + (d === 1 ? " day" : " days") + (hh ? " " + hh + " h" : "");
}
