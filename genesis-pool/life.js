/* Genesis Pool — long-term life: calendar, seasons, events, records, saves, catch-up. */
"use strict";

const SCHEMA = 1;
const DAY_MS = 86400000;
const DEFAULT_ENV = { food: 1, metab: 1 };
const SEASON_LEN_DAYS = 7; // four seasons = 28 real days
const SEASONS = [
  { name: "Bloom", food: 1.25, metab: 1.0, tint: [40, 200, 170], foodCol: [190, 255, 200] },
  { name: "High Sun", food: 1.05, metab: 1.0, tint: [60, 150, 230], foodCol: [210, 255, 190] },
  { name: "Drift", food: 0.9, metab: 1.02, tint: [170, 110, 230], foodCol: [240, 230, 170] },
  { name: "Long Night", food: 0.78, metab: 1.08, tint: [70, 110, 200], foodCol: [170, 220, 255] },
];
const EVENT_INFO = {
  bloom: { name: "Plankton bloom", icon: "✿", dur: 150 },
  cold: { name: "Cold snap", icon: "❄", dur: 120 },
  vent: { name: "Volcanic vent", icon: "▲", dur: 180 },
  meteor: { name: "Meteor of new genes", icon: "☄", dur: 0 },
  immigrant: { name: "Drifters arrived", icon: "≈", dur: 0 },
  reseed: { name: "Life rekindled", icon: "✦", dur: 0 },
};

function initExtras(w) {
  w.createdReal = Date.now();
  w.realCursor = w.createdReal;
  w.timeline = [];
  w.records = { oldest: null, largest: null, offspring: null };
  w.fame = [];
  w.active = [];
  w.nextEventReal = w.createdReal + (0.6 + w.rng() * 1.2) * DAY_MS;
  w.vent = null;
  w.env = { food: 1, metab: 1 };
  w.lowSince = null;
  w.followId = -1;
  w.totalBirths = 0;
  w.eventsSeen = 0;
}

// Real-world timestamp that corresponds to the current sim moment.
function realOf(w) { return w.realCursor || Date.now(); }

function worldAgeDays(w, now) { return Math.max(0, ((now || Date.now()) - w.createdReal) / DAY_MS); }

function seasonAt(w, real) {
  const d = Math.max(0, (real - w.createdReal) / DAY_MS);
  const x = d / SEASON_LEN_DAYS;
  const i = Math.floor(x) % 4;
  const f = x - Math.floor(x);
  // blend toward next season in the last 20% for smooth transitions
  const j = (i + 1) % 4;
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

// 0 = midnight, 0.5 = noon. Returns daylight 0..1
function daylightAt(real) {
  const d = new Date(real);
  const h = d.getHours() + d.getMinutes() / 60;
  const x = Math.cos((h - 13) / 24 * Math.PI * 2); // peak at 1pm
  return clamp((x + 0.35) / 1.1, 0, 1);
}

function logEvent(w, kind, data) {
  const e = { kind, real: realOf(w), sim: w.time };
  if (data) Object.assign(e, data);
  w.timeline.push(e);
  if (w.timeline.length > 400) {
    // drop oldest minor entries first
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
      logEvent(w, "species", { sp: s.id, name: speciesName(s), from: p ? speciesName(p) : null, hue: Math.round(s.c.hue), g: roundG(s.c) });
    }
  }
  for (const nm of born) {
    const s = w.species.find((q) => q.name === nm && !q.extinct);
    if (s && w.pendingBorn) w.pendingBorn.push(s.id);
  }
  updateRecords(w);
}

function roundG(g) {
  const o = {};
  for (const k of GENES) o[k] = Math.round(g[k] * 1000) / 1000;
  return o;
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

// ---------- environment, events, life support ----------
function computeEnv(w) {
  const real = realOf(w);
  const se = seasonAt(w, real);
  let food = se.food, metab = se.metab;
  const light = daylightAt(real);
  food *= 0.9 + 0.2 * light; // plankton rises a little by day
  w.active = (w.active || []).filter((a) => w.time < a.until);
  for (const a of w.active) {
    if (a.kind === "bloom") food *= 1.9;
    if (a.kind === "cold") { food *= 0.55; metab *= 1.22; }
    if (a.kind === "vent") food *= 1.25;
  }
  w.env = { food, metab };
  w.season = se;
  w.light = light;
}

function startEvent(w, kind) {
  const info = EVENT_INFO[kind];
  w.eventsSeen = (w.eventsSeen || 0) + 1;
  if (info.dur > 0) w.active.push({ kind, until: w.time + info.dur });
  if (kind === "bloom") {
    for (let i = 0; i < 70; i++) addFood(w, w.rng() * w.W, w.rng() * w.H);
  } else if (kind === "vent") {
    w.vent = { x: w.W * (0.2 + w.rng() * 0.6), until: w.time + info.dur };
  } else if (kind === "cold") {
    // the frail lose some warmth
    for (const c of w.creatures) if (c.alive && w.rng() < 0.25) c.e -= 8;
  } else if (kind === "meteor") {
    const donor = w.creatures.filter((c) => c.alive);
    const base = donor.length ? donor[Math.floor(w.rng() * donor.length)].g : null;
    const n = 5 + Math.floor(w.rng() * 4);
    for (let i = 0; i < n; i++) {
      let g = base ? cloneG(base) : { seg: 4, girth: 0.5, tail: 0.4, flag: 1, eyes: 1, hue: 200, glow: 0.7, size: 0.4, speed: 0.5, sense: 0.5, diet: 0.1, aggr: 0.3, mut: 0.5, fins: 0.5, shape: 0.5 };
      for (let m = 0; m < 4; m++) g = mutate(g, w.rng);
      g.hue = w.rng() * 360;
      g.glow = 0.7 + w.rng() * 0.3;
      if (w.rng() < 0.35) g.diet = clamp(g.diet + 0.4, 0, 1);
      const x = w.rng() * w.W, y = w.rng() * w.H * 0.5;
      spawn(w, x, y, g, 1, 70);
    }
    w.ripples.push({ x: w.W / 2, y: w.H * 0.25, t: 0, kind: 1 });
  }
  logEvent(w, kind, {});
  if (w.onEvent) w.onEvent(kind);
}

function wildGenome(w, kind) {
  const live = w.creatures.filter((c) => c.alive);
  const src = live.length ? live[Math.floor(w.rng() * live.length)].g : null;
  let g = src ? cloneG(src) : { seg: 3, girth: 0.5, tail: 0.4, flag: 1, eyes: 1, hue: w.rng() * 360, glow: 0.7, size: 0.4, speed: 0.5, sense: 0.5, diet: 0.1, aggr: 0.3, mut: 0.5, fins: 0.5, shape: 0.5 };
  for (let m = 0; m < 3; m++) g = mutate(g, w.rng);
  g.hue = (g.hue + 90 + w.rng() * 180) % 360;
  if (kind === "grazer") g.diet = w.rng() * 0.2;
  if (kind === "hunter") g.diet = 0.7 + w.rng() * 0.25;
  g.size = 0.2 + w.rng() * 0.5;
  return g;
}

function immigrants(w, n, kind, logKind) {
  const side = Math.floor(w.rng() * 4);
  const g0 = wildGenome(w, kind);
  for (let i = 0; i < n; i++) {
    const g = mutate(g0, w.rng);
    let x = w.rng() * w.W, y = w.rng() * w.H;
    if (side === 0) x = 4; else if (side === 1) x = w.W - 4; else if (side === 2) y = 4; else y = w.H - 4;
    spawn(w, x, y, g, 1, 65);
  }
  for (let i = 0; i < 30; i++) addFood(w, w.rng() * w.W, w.rng() * w.H);
  logEvent(w, logKind, { n });
}

// Called about every 2 sim seconds.
function lifeSupport(w) {
  if (!w.timeline) return;
  computeEnv(w);
  const real = realOf(w);
  // scheduled rare events by real time
  if (real >= w.nextEventReal) {
    const kinds = ["bloom", "cold", "vent", "meteor"];
    const k = kinds[Math.floor(w.rng() * kinds.length)];
    startEvent(w, k);
    w.nextEventReal = real + (1.3 + w.rng() * 2.2) * DAY_MS;
  }
  // vent feeds the deep
  if (w.vent) {
    if (w.time < w.vent.until) {
      for (let i = 0; i < 3; i++) addFood(w, (w.vent.x + (w.rng() - 0.5) * 90 + w.W) % w.W, w.H - 20 - w.rng() * w.H * 0.35);
    } else w.vent = null;
  }
  let pop = 0, pred = 0, graz = 0;
  for (const c of w.creatures) {
    if (!c.alive) continue;
    pop++;
    if (c.g.diet > 0.62) pred++; else if (c.g.diet < 0.62) graz++;
  }
  // crash protection
  if (pop === 0) {
    immigrants(w, 14, "grazer", "reseed");
    w.lowSince = null;
  } else if (pop < 14) {
    if (w.lowSince == null) w.lowSince = w.time;
    if (w.time - w.lowSince > 40) { immigrants(w, 10, "grazer", "immigrant"); w.lowSince = null; }
  } else w.lowSince = null;
  // keep both sides of the food chain present over the long run
  if (pop >= 14 && pred === 0) {
    w.noPred = (w.noPred || 0) + 2;
    if (w.noPred > 1500) { immigrants(w, 4, "hunter", "immigrant"); w.noPred = 0; }
  } else w.noPred = 0;
  if (pop >= 14 && graz < 3) {
    w.noGraz = (w.noGraz || 0) + 2;
    if (w.noGraz > 900) { immigrants(w, 8, "grazer", "immigrant"); w.noGraz = 0; }
  } else w.noGraz = 0;
  // diversity: if only one species has held the pool for a long time, drifters bring new genes
  const liveSp = w.species.filter((s) => !s.extinct && s.count >= 2).length;
  if (liveSp <= 1) {
    w.mono = (w.mono || 0) + 2;
    if (w.mono > 2400) { immigrants(w, 7, w.rng() < 0.5 ? "grazer" : "mixed", "immigrant"); w.mono = 0; }
  } else w.mono = 0;
}

// ---------- save / load ----------
const r3 = (v) => Math.round(v * 1000) / 1000;

function serialize(w) {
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
    creatures: w.creatures.filter((c) => c.alive).map((c) => {
      const o = { id: c.id, x: r3(c.x), y: r3(c.y), vx: r3(c.vx), vy: r3(c.vy), a: r3(c.a), e: r3(c.e), age: r3(c.age), life: r3(c.life), gen: c.gen, sp: c.sp, ph: r3(c.ph), cool: r3(c.cool), g: roundG(c.g) };
      if (c.nick) o.nick = c.nick;
      if (c.psp) o.psp = c.psp;
      if (c.fav) o.fav = 1;
      if (c.kids) o.kids = c.kids;
      return o;
    }),
    food: w.food.filter((f) => f.alive).map((f) => [r3(f.x), r3(f.y), r3(f.ph), r3(f.v), f.kind || 0]),
    species: w.species.map((s) => ({ id: s.id, name: s.name, nick: s.nick || "", c: roundG(s.c), count: s.count, born: r3(s.born), extinct: s.extinct ? 1 : 0, peak: s.peak, parent: s.parent || 0, bornReal: s.bornReal || w.createdReal, died: s.died == null ? null : r3(s.died), diedReal: s.diedReal ?? null, announced: s.announced ? 1 : 0 })),
    history: w.history.map((h) => [Math.round(h.t), h.counts]),
    timeline: w.timeline,
    records: w.records,
    active: w.active,
    nextEventReal: w.nextEventReal,
    vent: w.vent,
    followId: w.followId || -1,
    names: [...w.names],
    clsAcc: w.clsAcc || 0, smpAcc: w.smpAcc || 0, reseedAcc: w.reseedAcc || 0,
    lowSince: w.lowSince ?? null, noPred: w.noPred || 0, noGraz: w.noGraz || 0, mono: w.mono || 0,
    eventsSeen: w.eventsSeen || 0,
  };
}

function migrate(data) {
  if (!data || typeof data !== "object") throw new Error("Not a Genesis Pool save");
  let v = data.schema || 0;
  if (v > SCHEMA) throw new Error("This save was made by a newer version of Genesis Pool");
  // future migrations go here: while (v < SCHEMA) { ...; v++; }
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
  w.creatures = d.creatures.map((c) => ({
    id: c.id, x: c.x, y: c.y, vx: c.vx, vy: c.vy, a: c.a, e: c.e, age: c.age, life: c.life, gen: c.gen, g: { ...c.g }, sp: c.sp,
    ph: c.ph, cool: c.cool, tx: c.x, ty: c.y, alive: true, flash: 0, nick: c.nick || "", psp: c.psp || 0, fav: !!c.fav, kids: c.kids || 0,
  }));
  w.food = d.food.map((f) => ({ x: f[0], y: f[1], ph: f[2], v: f[3], alive: true, kind: f.length > 4 ? f[4] : foodKindAt(w, f[1]) }));
  w.species = d.species.map((s) => ({ id: s.id, name: s.name, nick: s.nick || "", c: { ...s.c }, color: hueColor(s.c.hue, 62, 1), count: s.count, born: s.born, extinct: !!s.extinct, peak: s.peak, parent: s.parent || 0, bornReal: s.bornReal, died: s.died, diedReal: s.diedReal, announced: !!s.announced }));
  w.history = (d.history || []).map((h) => ({ t: h[0], counts: h[1] }));
  w.timeline = d.timeline || [];
  w.records = d.records || { oldest: null, largest: null, offspring: null };
  w.active = d.active || [];
  w.nextEventReal = d.nextEventReal || (Date.now() + DAY_MS);
  w.vent = d.vent || null;
  w.followId = d.followId || -1;
  w.names = new Set(d.names || w.species.map((s) => s.name));
  w.clsAcc = d.clsAcc || 0; w.smpAcc = d.smpAcc || 0; w.reseedAcc = d.reseedAcc || 0;
  w.lowSince = d.lowSince ?? null; w.noPred = d.noPred || 0; w.noGraz = d.noGraz || 0; w.mono = d.mono || 0;
  w.eventsSeen = d.eventsSeen || 0;
  w.savedAt = d.savedAt;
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
// Sim seconds owed for a real absence. ~1.6 sim-minutes per real hour for the first hours,
// tapering so a month away is a long but bounded evolutionary stretch.
function owedSimSeconds(elapsedMs) {
  const h = Math.max(0, elapsedMs / 3600000);
  if (elapsedMs < 60000) return 0;
  // sim-minutes = 2.2 h / (1 + h/40): ~2 sim-min per real hour at first, ~50 sim-min for a day, ~2 sim-hours for a month
  return 60 * (2.2 * h) / (1 + h / 40);
}

function snapshotStats(w) {
  const live = w.species.filter((s) => !s.extinct && s.count > 0);
  let pop = 0, pred = 0;
  for (const c of w.creatures) if (c.alive) { pop++; if (c.g.diet > 0.62) pred++; }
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
    .map((s) => ({ id: s.id, name: speciesName(s), g: roundG(s.c), extinct: s.extinct, count: s.count }));
  const extinct = w.species.filter((s) => s.extinct && wasLive.has(s.id)).map((s) => ({ id: s.id, name: speciesName(s), g: roundG(s.c) }));
  const live = w.species.filter((s) => !s.extinct && s.count > 0).sort((a, b) => b.count - a.count);
  const dom = live[0] || null;
  const events = w.timeline.slice(before.timelineLen).filter((e) => EVENT_INFO[e.kind]);
  let pop = 0;
  for (const c of w.creatures) if (c.alive) pop++;
  return {
    elapsedMs,
    generations: Math.max(0, Math.round(Math.max(w.maxGen, w.lineage || 1) - Math.max(before.maxGen, before.lineage || 1))),
    births: Math.max(0, (w.totalBirths || 0) - before.births),
    newSpecies, extinct,
    dominant: dom ? { id: dom.id, name: speciesName(dom), count: dom.count, g: roundG(dom.c), diet: dietLabel(dom.c.diet) } : null,
    liveSpecies: live.length,
    pop,
    events: events.map((e) => ({ kind: e.kind, name: EVENT_INFO[e.kind].name, icon: EVENT_INFO[e.kind].icon, real: e.real })),
    records: w.records,
  };
}

// Runs the owed sim in chunks, yielding to the UI. Resolves with a recap.
function catchUp(w, elapsedMs, onProgress) {
  const owed = owedSimSeconds(elapsedMs);
  const startReal = w.realCursor;
  const endReal = startReal + elapsedMs;
  const before = snapshotStats(w);
  return new Promise((resolve) => {
    if (owed < 1) { w.realCursor = endReal; computeEnv(w); resolve(null); return; }
    let done = 0;
    const t0 = Date.now();
    const stepChunk = () => {
      const c0 = Date.now();
      while (done < owed && Date.now() - c0 < 24) {
        const frac = done / owed;
        // coarse early, finer near the end so the world you see is settled
        const left = owed - done;
        const dt = left > 90 ? 0.2 : 1 / 12;
        w.realCursor = startReal + elapsedMs * frac;
        simulate(w, Math.min(dt, left));
        done += Math.min(dt, left);
      }
      if (onProgress) onProgress(Math.min(1, done / owed), Date.now() - t0);
      if (done < owed) setTimeout(stepChunk, 0);
      else {
        w.realCursor = endReal;
        computeEnv(w);
        w.creatures = w.creatures.filter((c) => c.alive);
        w.food = w.food.filter((f) => f.alive);
        resolve(buildRecap(w, before, elapsedMs));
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
