/* Genesis Pool v2 — Modular body-plan genome, trait derivation, mutations, and renderer. */
"use strict";
var crossRng = Math.random;

const PART_TYPES = [
  "trunk",    // 0: segmented body pod (mass, energy cap)
  "bell",     // 1: jellyfish jet bell (pulse locomotion, buoyant)
  "fin",      // 2: swimming fin/paddle (swim speed, turning)
  "tail",     // 3: whip/fluke tail (forward thrust, sprint)
  "leg",      // 4: jointed walker leg (seafloor walking, benthic)
  "tentacle", // 5: grasping arm (reach, grab prey/food)
  "shell",    // 6: armour carapace (defence, longevity, heavier)
  "spike",    // 7: defensive spines (defence + counter-damage)
  "jaw",      // 8: mandibles/jaws (predation, bite)
  "lure",     // 9: glowing angler lure (attracts prey & plankton)
  "eye",      // 10: eye / eye-stalk (sense range)
  "cilia",    // 11: shimmering cilia skirt (cheap glide, micro-graze)
  "sail",     // 12: gossamer drift sail (rides currents, upper water)
  "fan",      // 13: feathery filter fan (passive filter feeding)
];
const PART_IDX = Object.fromEntries(PART_TYPES.map((t, i) => [t, i]));
const MAX_PARTS = 26;
const SYMS = ["bilateral", "radial", "asymmetric"];

const PART_LABELS = {
  trunk: "Trunk", bell: "Jet Bell", fin: "Fin", tail: "Tail", leg: "Walker Leg",
  tentacle: "Tentacle", shell: "Armour Shell", spike: "Spikes", jaw: "Jaws",
  lure: "Glow Lure", eye: "Eye Stalk", cilia: "Cilia Skirt", sail: "Drift Sail", fan: "Filter Fan",
};

function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
function wrapHue(h) { return ((h % 360) + 360) % 360; }
function hsla(h, s, l, a) {
  return "hsla(" + Math.round(wrapHue(h)) + "," + Math.round(s) + "%," + Math.round(l) + "%," + a + ")";
}

// ---------------------------------------------------------------- genome creation
function makePart(t, p, sz, ang, j, mir, seg, hueOff, ph) {
  return {
    t, p,
    sz: clamp(sz, 0.35, 1.85),
    ang: wrapAngle(ang),
    j: clamp01(j),
    mir: mir ? 1 : 0,
    seg: Math.max(1, Math.min(4, Math.round(seg || 1))),
    hueOff: clamp(hueOff || 0, -70, 70),
    ph: ph || 0,
  };
}

// Simple founding worm/swimmer ancestor (day 0) so evolution from it is dramatic.
function founderGenome(rng) {
  const hue = rng() * 360;
  return {
    v: 2,
    sym: "bilateral",
    rad: 4,
    hue,
    hue2: wrapHue(hue + 45 + rng() * 60),
    glow: 0.55 + rng() * 0.25,
    mut: 0.45 + rng() * 0.25,
    parts: [
      makePart("trunk", -1, 0.95, 0, 0.5, 0, 3, 0, rng() * 6.28),
      makePart("tail", 0, 0.7, Math.PI, 0.05, 0, 2, 10, rng() * 6.28),
      makePart("eye", 0, 0.65, 0.42, 0.92, 1, 1, 0, 0),
      makePart("cilia", 0, 0.7, 1.3, 0.5, 1, 1, 20, rng() * 6.28),
    ],
  };
}

// Exotic archetype blueprints used by rare macro-mutations / meteors / rescues
function archetypeGenome(rng, kind) {
  const hue = rng() * 360;
  const hue2 = wrapHue(hue + 110 + rng() * 100);
  const g = { v: 2, sym: "bilateral", rad: 5, hue, hue2, glow: 0.65 + rng() * 0.3, mut: 0.5 + rng() * 0.25, parts: [] };
  if (kind === "jelly") {
    g.sym = "radial"; g.rad = 4 + Math.floor(rng() * 4); // 4..7
    g.parts = [
      makePart("bell", -1, 1.25, 0, 0.5, 0, 1, 0, rng() * 6.28),
      makePart("tentacle", 0, 1.15, Math.PI * 0.92, 0.15, 0, 3, 35, rng() * 6.28),
      makePart("cilia", 0, 0.85, Math.PI * 0.75, 0.25, 0, 1, -20, rng() * 6.28),
      makePart("lure", 0, 0.75, 0, 0.6, 0, 1, 50, rng() * 6.28),
    ];
  } else if (kind === "walker") {
    g.sym = "bilateral";
    g.parts = [
      makePart("trunk", -1, 1.15, 0, 0.5, 0, 3, 0, 0),
      makePart("shell", 0, 1.3, 0, 0.55, 0, 2, -15, 0),
      makePart("leg", 0, 1.1, 1.35, 0.75, 1, 3, 25, 0),
      makePart("leg", 0, 1.15, 1.75, 0.35, 1, 3, 25, 2.2),
      makePart("eye", 0, 0.8, 0.45, 0.95, 1, 2, 40, 0),
      makePart("spike", 1, 0.85, 2.2, 0.4, 1, 1, 55, 0),
    ];
  } else if (kind === "hunter") {
    g.sym = "bilateral";
    g.parts = [
      makePart("trunk", -1, 1.2, 0, 0.5, 0, 4, 0, 0),
      makePart("jaw", 0, 1.2, 0.22, 0.98, 1, 2, 35, 0),
      makePart("eye", 0, 0.85, 0.5, 0.88, 1, 1, 10, 0),
      makePart("fin", 0, 1.1, 1.2, 0.65, 1, 1, -25, 0.5),
      makePart("tail", 0, 1.25, Math.PI, 0.02, 0, 3, 20, 0),
      makePart("spike", 0, 0.75, 2.1, 0.35, 1, 1, 45, 0),
    ];
  } else if (kind === "angler") {
    g.sym = "asymmetric";
    g.parts = [
      makePart("trunk", -1, 1.3, 0, 0.5, 0, 2, 0, 0),
      makePart("jaw", 0, 1.25, 0.15, 0.95, 1, 1, 20, 0),
      makePart("lure", 0, 1.35, -0.35, 0.92, 0, 2, 65, rng() * 6.28),
      makePart("fin", 0, 1.0, 1.4, 0.45, 1, 1, -20, 0),
      makePart("eye", 0, 0.9, 0.55, 0.82, 1, 1, 0, 0),
      makePart("tentacle", 0, 1.0, 2.4, 0.15, 0, 3, 30, 1.1),
    ];
  } else if (kind === "drifter") {
    g.sym = rng() < 0.5 ? "radial" : "bilateral";
    g.rad = 3 + Math.floor(rng() * 3);
    g.parts = [
      makePart("trunk", -1, 0.85, 0, 0.5, 0, 2, 0, 0),
      makePart("sail", 0, 1.35, 1.15, 0.55, 1, 1, 30, rng() * 6.28),
      makePart("fan", 0, 1.25, 0.5, 0.85, 1, 2, -30, rng() * 6.28),
      makePart("cilia", 0, 0.9, 2.2, 0.2, 1, 1, 15, 0),
      makePart("eye", 0, 0.6, 0.3, 0.9, 1, 1, 0, 0),
    ];
  } else {
    // cephalopod / tentacled omnivore
    g.sym = "bilateral";
    g.parts = [
      makePart("bell", -1, 1.1, 0, 0.5, 0, 1, 0, 0),
      makePart("tentacle", 0, 1.25, 2.45, 0.15, 1, 4, 30, 0),
      makePart("tentacle", 0, 1.05, 2.85, 0.1, 1, 3, -25, 1.8),
      makePart("eye", 0, 0.95, 0.55, 0.65, 1, 1, 40, 0),
      makePart("fin", 0, 0.9, 0.95, 0.8, 1, 1, 15, 0.7),
      makePart("jaw", 0, 0.75, 0.18, 0.9, 1, 1, 50, 0),
    ];
  }
  return g;
}

// Convert a v1 flat genome into an equivalent v2 modular genome (for save migration).
function upgradeV1Genome(old) {
  if (!old || old.v === 2) return old;
  const hue = wrapHue(old.hue || 180);
  const parts = [];
  const sz = 0.65 + (old.size || 0.4) * 0.75;
  parts.push(makePart("trunk", -1, sz, 0, 0.5, 0, Math.min(4, Math.max(2, Math.round((old.seg || 3) * 0.65))), 0, 0));
  if ((old.tail || 0) > 0.15) parts.push(makePart("tail", 0, 0.55 + old.tail * 0.7, Math.PI, 0.05, 0, 2, 15, 0));
  if ((old.eyes || 0) >= 1) parts.push(makePart("eye", 0, 0.55 + (old.sense || 0.4) * 0.45, 0.42, 0.92, old.eyes >= 2 ? 1 : 0, 1, 0, 0));
  if ((old.fins || 0) > 0.3) parts.push(makePart("fin", 0, 0.55 + old.fins * 0.7, 1.25, 0.6, 1, 1, 20, 0));
  if ((old.flag || 0) >= 1) parts.push(makePart("tentacle", 0, 0.65 + old.flag * 0.2, 2.4, 0.25, 1, 2, 35, 0.7));
  if ((old.diet || 0) > 0.5) parts.push(makePart("jaw", 0, 0.65 + old.diet * 0.55, 0.2, 0.96, 1, 1, 40, 0));
  else parts.push(makePart("cilia", 0, 0.65, 1.6, 0.45, 1, 1, -15, 0));
  return {
    v: 2,
    sym: "bilateral",
    rad: 4,
    hue,
    hue2: wrapHue(hue + 50),
    glow: clamp01(old.glow ?? 0.6),
    mut: clamp(old.mut ?? 0.5, 0.2, 0.9),
    parts,
  };
}

function cloneG(g) {
  return {
    v: 2, sym: g.sym, rad: g.rad, hue: g.hue, hue2: g.hue2, glow: g.glow, mut: g.mut,
    parts: g.parts.map((p) => ({ ...p })),
  };
}

function roundG(g) {
  const r2 = (v) => Math.round(v * 100) / 100;
  return {
    v: 2, sym: g.sym, rad: g.rad,
    hue: Math.round(wrapHue(g.hue)), hue2: Math.round(wrapHue(g.hue2)),
    glow: r2(g.glow), mut: r2(g.mut),
    parts: g.parts.map((p) => ({
      t: p.t, p: p.p, sz: r2(p.sz), ang: r2(p.ang), j: r2(p.j),
      mir: p.mir ? 1 : 0, seg: p.seg, hueOff: Math.round(p.hueOff), ph: r2(p.ph),
    })),
  };
}

// ---------------------------------------------------------------- trait derivation (form drives function)
function computeTraits(g) {
  const cnt = {};
  for (const t of PART_TYPES) cnt[t] = 0;
  let totalSize = 0;
  let swim = 0, pulse = 0, walk = 0, turn = 0, sense = 0, bite = 0, def = 0, thorns = 0;
  let lure = 0, filter = 0, sail = 0, reach = 0, metab = 0, buoy = 0, mass = 0;
  const radMult = g.sym === "radial" ? Math.min(2.2, 0.65 + g.rad * 0.24) : 1;

  for (let i = 0; i < g.parts.length; i++) {
    const p = g.parts[i];
    const copies = i === 0 ? 1 : (g.sym === "radial" ? radMult : (g.sym === "bilateral" && p.mir ? 1.65 : 1));
    const w = p.sz * copies;
    cnt[p.t] = (cnt[p.t] || 0) + copies;
    totalSize += w * (0.65 + p.seg * 0.14);

    switch (p.t) {
      case "trunk":
        mass += w * (1.0 + p.seg * 0.25); metab += w * 0.22; swim += w * 0.18; break;
      case "bell":
        mass += w * 0.95; pulse += w * 1.25; swim += w * 0.4; buoy += w * 0.15; metab += w * 0.22; turn += w * 0.2; break;
      case "fin":
        swim += w * 1.15; turn += w * 0.95; metab += w * 0.22; mass += w * 0.25; break;
      case "tail":
        swim += w * (1.05 + p.seg * 0.18); turn += w * 0.35; metab += w * 0.2; mass += w * 0.2; break;
      case "leg":
        walk += w * (1.45 + p.seg * 0.22); buoy -= w * 0.9; metab += w * 0.12; mass += w * 0.32; turn += w * 0.4; break;
      case "tentacle":
        reach += w * (0.95 + p.seg * 0.25); bite += w * 0.35; filter += w * 0.35; turn += w * 0.3; metab += w * 0.2; mass += w * 0.25; break;
      case "shell":
        def += w * 1.45; mass += w * 0.95; buoy -= w * 0.65; metab += w * 0.11; break;
      case "spike":
        def += w * 0.6; thorns += w * 1.25; bite += w * 0.2; metab += w * 0.15; mass += w * 0.2; break;
      case "jaw":
        bite += w * 1.55; reach += w * 0.45; metab += w * 0.28; mass += w * 0.3; break;
      case "lure":
        lure += w * 1.4; sense += w * 0.4; metab += w * 0.16; mass += w * 0.12; break;
      case "eye":
        sense += w * 1.35; metab += w * 0.14; mass += w * 0.1; break;
      case "cilia":
        swim += w * 0.5; turn += w * 0.65; filter += w * 0.55; buoy += w * 0.25; metab += w * 0.1; mass += w * 0.1; break;
      case "sail":
        sail += w * 1.4; buoy += w * 0.95; swim += w * 0.25; metab += w * 0.09; mass += w * 0.18; break;
      case "fan":
        filter += w * 1.55; reach += w * 0.7; buoy += w * 0.3; metab += w * 0.14; mass += w * 0.18; break;
    }
  }

  const rad = clamp(4.5 + Math.sqrt(Math.max(0.5, totalSize)) * 4.4, 6, 23);
  const weightDrag = 1 / (0.68 + Math.sqrt(Math.max(0.5, mass)) * 0.24);
  const maxSwim = clamp((14 + swim * 14 + pulse * 10) * weightDrag, 10, 74);
  const maxWalk = clamp((walk > 0.3 ? 22 + walk * 16 : 8) * (1 / (0.75 + Math.sqrt(Math.max(0.5, mass)) * 0.12)), 8, 66);
  const senseRange = clamp(46 + sense * 38 + reach * 8, 46, 175);
  const turnRate = clamp(1.8 + turn * 0.85, 1.4, 5.2);

  // Diet is emergent from offensive vs grazing/filtering parts
  const offScore = bite * 1.15 + lure * 0.35;
  const grazeScore = filter * 1.05 + sail * 0.45 + walk * 0.45 + (cnt.cilia || 0) * 0.4 + 0.6;
  const diet = clamp01(offScore / (offScore + grazeScore));
  const defence = clamp01(1 - Math.exp(-def * 0.42));
  const venom = (g.sym === "radial" && cnt.bell >= 0.8 && cnt.tentacle >= 0.8) ? 0.55 : 0;
  const thornPow = clamp01(1 - Math.exp(-(thorns + venom) * 0.52));
  const aggr = clamp01(diet * 0.85 + (cnt.spike ? 0.12 : 0) + (cnt.jaw ? 0.15 : 0));

  // Preferred habitat from anatomy
  let habitat = "midwater";
  if (walk >= 1.1 || (buoy < -0.55 && walk >= 0.4)) habitat = "floor";
  else if (sail >= 1.0 || (buoy > 0.55 && filter >= 0.8)) habitat = "surface";

  // Lifespan & repro cost scale with mass and armour
  const life = 95 + Math.min(mass, 12) * 14 + def * 26;
  const reproCost = 52 + Math.sqrt(Math.max(1, mass)) * 9 + g.parts.length * 0.6;
  const metabRate = 0.20 + Math.pow(Math.max(0.5, metab), 0.68) * 0.22;

  return {
    cnt, mass, rad, maxSwim, maxWalk, pulse, sail, walk, buoy,
    senseRange, turnRate, diet, bite, defence, thornPow, lure, filter,
    reach: clamp(rad * 0.65 + Math.sqrt(Math.max(0, reach)) * 4.2, 9, 20), aggr, habitat, life, reproCost, metabRate,
    archetype: classifyArchetype(g, cnt, habitat, diet, defence, pulse, sail, filter, lure),
  };
}

function classifyArchetype(g, cnt, habitat, diet, defence, pulse, sail, filter, lure) {
  const pre = g.sym === "radial" ? (g.rad + "-Ray ") : (g.sym === "asymmetric" ? "Asymmetric " : "");
  let name = baseArchetype(g, cnt, habitat, diet, defence, pulse, sail, filter, lure).slice(pre.length);
  let shell = 0, total = 0;
  const radMult = g.sym === "radial" ? Math.min(2.2, 0.65 + g.rad * 0.24) : 1;
  g.parts.forEach((p, i) => {
    const copies = i === 0 ? 1 : (g.sym === "radial" ? radMult : (g.sym === "bilateral" && p.mir ? 1.65 : 1));
    const size = p.sz * copies;
    total += size;
    if (p.t === "shell") shell += size;
  });
  const shelled = g.parts[0].t === "shell" || (shell >= 2 && shell / Math.max(0.01, total) >= 0.25);
  const has = (t) => g.parts.some((p) => p.t === t);
  if (name === "Plume Filterer" && !has("fan") && !has("cilia")) name = "Filter Feeder";
  if (!has("leg")) {
    if (name === "Armoured Walker") name = "Armoured Crawler";
    else if (name === "Benthic Walker") name = "Bottom Dweller";
  }
  if (shelled) {
    const shelledNames = {
      "Gossamer Drifter": "Shelled Drifter",
      "Sail Filterer": "Shelled Filterer",
      "Plume Filterer": "Shelled Filterer",
      "Filter Feeder": "Shelled Filterer",
      "Jet-Medusa": "Shelled Medusa",
      "Pulse Bell": "Shelled Bell",
      "Cephalopod": "Shelled Cephalopod",
      "Jet Swimmer": "Shelled Swimmer",
      "Dart Swimmer": "Shelled Swimmer",
      "Cilia Glider": "Shelled Glider",
      "Abyssal Swimmer": "Shelled Swimmer",
      "Bottom Dweller": "Shelled Crawler",
      "Floor Stalker": "Shelled Stalker"
    };
    name = shelledNames[name] || name;
  }
  if (name === "Gossamer Drifter" && !has("sail")) name = "Abyssal Drifter";
  return pre + name;
}

function baseArchetype(g, cnt, habitat, diet, defence, pulse, sail, filter, lure) {
  const pre = g.sym === "radial" ? (g.rad + "-Ray ") : (g.sym === "asymmetric" ? "Asymmetric " : "");
  if (cnt.bell >= 0.8 && g.sym === "radial") return pre + (cnt.tentacle ? "Jet-Medusa" : "Pulse Bell");
  if (habitat === "floor" && defence > 0.45) return pre + (cnt.spike ? "Spiked Crawler" : "Armoured Walker");
  if (habitat === "floor") return pre + (diet > 0.52 ? "Floor Stalker" : "Benthic Walker");
  if (lure > 0.8 && diet > 0.45) return pre + "Angler Hunter";
  if (diet > 0.58 && cnt.jaw >= 0.8) return pre + (defence > 0.35 ? "Armoured Leviathan" : (cnt.tentacle ? "Kraken Hunter" : "Jaw Predator"));
  if (sail >= 1.0 && filter >= 0.8) return pre + "Sail Filterer";
  if (sail >= 1.0) return pre + "Gossamer Drifter";
  if (filter >= 1.1) return pre + "Plume Filterer";
  if (cnt.tentacle >= 1.6) return pre + "Cephalopod";
  if (cnt.bell >= 0.8) return pre + "Jet Swimmer";
  if (cnt.spike >= 1.0 && defence > 0.3) return pre + "Thorn Drifter";
  if (cnt.fin >= 1.2 || cnt.tail >= 0.9) return pre + "Dart Swimmer";
  if (cnt.cilia >= 1.0) return pre + "Cilia Glider";
  return pre + "Abyssal Swimmer";
}

function bodyLen(g) {
  if (!g) return 10;
  if (g._tr) return g._tr.rad;
  if (g.v !== 2) return (5 + (g.size || 0.4) * 9) * (0.7 + (g.seg || 3) * 0.12);
  g._tr = computeTraits(g);
  return g._tr.rad;
}

function getTraits(g) {
  if (!g._tr) g._tr = computeTraits(g);
  return g._tr;
}

function dietLabel(d) {
  return d < 0.36 ? "Grazer / Filterer" : d < 0.6 ? "Omnivore" : "Predator";
}

// ---------------------------------------------------------------- structural distance & divergence
function partVector(g) {
  const v = new Float32Array(PART_TYPES.length);
  let tot = 0;
  for (let i = 0; i < g.parts.length; i++) {
    const p = g.parts[i];
    const idx = PART_IDX[p.t];
    if (idx === undefined) continue;
    const w = p.sz * (i > 0 && g.sym === "bilateral" && p.mir ? 1.5 : 1);
    v[idx] += w;
    tot += w;
  }
  if (tot > 0) for (let i = 0; i < v.length; i++) v[i] /= tot;
  return v;
}

function gdist(a, b) {
  const va = partVector(a), vb = partVector(b);
  let comp = 0;
  for (let i = 0; i < va.length; i++) {
    const d = va[i] - vb[i];
    comp += d * d;
  }
  comp = Math.sqrt(comp); // 0..1.41
  const symD = a.sym !== b.sym ? 0.36 : (a.sym === "radial" ? Math.abs(a.rad - b.rad) * 0.06 : 0);
  const cntD = Math.abs(a.parts.length - b.parts.length) / MAX_PARTS * 0.3;
  const ta = getTraits(a), tb = getTraits(b);
  const dietD = Math.abs(ta.diet - tb.diet) * 0.35;
  const habD = ta.habitat !== tb.habitat ? 0.16 : 0;
  let hd = Math.abs(wrapHue(a.hue) - wrapHue(b.hue)) / 360;
  hd = Math.min(hd, 1 - hd) * 2; // 0..1
  return comp * 0.58 + symD + cntD + dietD + habD + hd * 0.12;
}

function divergenceScore(g, founder) {
  if (!founder) return 0;
  return Math.round(clamp01(gdist(g, founder) / 1.18) * 100);
}

// ---------------------------------------------------------------- open-ended mutations & crossover
function mutate(g, r, macro) {
  const out = cloneG(g);
  const rate = 0.30 + out.mut * 0.50;
  const boost = macro ? 3.2 : 1.0;

  // 1. Colour & global parameters
  if (r() < 0.35 * rate * boost) out.hue = wrapHue(out.hue + gauss(r) * (macro ? 75 : 16));
  if (r() < 0.30 * rate * boost) out.hue2 = wrapHue(out.hue2 + gauss(r) * (macro ? 85 : 22));
  if (r() < 0.20 * rate) out.glow = clamp(out.glow + gauss(r) * 0.08, 0.22, 1);
  if (r() < 0.14 * rate) out.mut = clamp(out.mut + gauss(r) * 0.06, 0.2, 0.88);

  // 2. Symmetry shift & radial fold count change (rare on normal birth, frequent on macro)
  if (r() < 0.032 * rate * boost) {
    const syms = ["bilateral", "radial", "asymmetric"];
    out.sym = syms[Math.floor(r() * syms.length)];
    if (out.sym === "radial") {
      out.rad = 3 + Math.floor(r() * 6); // 3..8
      if (r() < 0.55) out.parts[0].t = r() < 0.7 ? "bell" : "shell";
    } else if (out.sym === "bilateral" && out.parts[0].t === "bell" && r() < 0.5) {
      out.parts[0].t = "trunk";
    }
  } else if (out.sym === "radial" && r() < 0.04 * rate * boost) {
    out.rad = clamp(out.rad + (r() < 0.5 ? -1 : 1), 3, 8);
  }

  // 3. Parametric tweaks to existing parts (scaling, angle, joint, segments)
  for (let i = 0; i < out.parts.length; i++) {
    const p = out.parts[i];
    if (r() < 0.16 * rate * boost) p.sz = clamp(p.sz + gauss(r) * (macro ? 0.30 : 0.11), 0.38, 1.95);
    if (i > 0 && r() < 0.14 * rate * boost) p.ang = clamp(p.ang + gauss(r) * 0.26, -Math.PI, Math.PI);
    if (i > 0 && r() < 0.10 * rate) p.j = clamp(p.j + gauss(r) * 0.14, 0.02, 0.98);
    if (r() < 0.04 * rate * boost) p.seg = clamp(p.seg + (r() < 0.5 ? -1 : 1), 1, 5);
    if (i > 0 && r() < 0.03 * rate * boost) p.mir = p.mir ? 0 : 1;
    if (r() < 0.08 * rate) p.hueOff = clamp(p.hueOff + gauss(r) * 14, -90, 90);
  }

  // 4. Part type switch (opens new functional organs)
  if (r() < 0.045 * rate * boost && out.parts.length > 1) {
    const idx = Math.floor(r() * out.parts.length);
    if (idx === 0) {
      out.parts[0].t = (["trunk", "bell", "shell"])[Math.floor(r() * 3)];
    } else {
      out.parts[idx].t = PART_TYPES[Math.floor(r() * PART_TYPES.length)];
    }
  }

  // 5. Part duplication with divergence (copies an appendage and nudges it)
  if (r() < 0.035 * rate * boost && out.parts.length < MAX_PARTS && out.parts.length > 1) {
    const src = out.parts[1 + Math.floor(r() * (out.parts.length - 1))];
    const dup = {
      ...src,
      sz: clamp(src.sz * (0.78 + r() * 0.42), 0.38, 1.9),
      ang: clamp(src.ang + gauss(r) * 0.48, -Math.PI, Math.PI),
      j: clamp(src.j + gauss(r) * 0.22, 0.05, 0.95),
      hueOff: clamp(src.hueOff + gauss(r) * 24, -90, 90),
      ph: r() * 6.28,
    };
    out.parts.push(dup);
  }

  // 6. Branching / adding a brand new part
  if (r() < 0.05 * rate * boost && out.parts.length < (macro ? MAX_PARTS : 14)) {
    const parent = Math.floor(r() * out.parts.length);
    const t = PART_TYPES[Math.floor(r() * PART_TYPES.length)];
    out.parts.push(makePart(
      t, parent,
      0.55 + r() * 0.75,
      (r() * 2 - 1) * Math.PI,
      0.1 + r() * 0.85,
      out.sym === "bilateral" ? (r() < 0.72 ? 1 : 0) : 0,
      1 + Math.floor(r() * 3),
      (r() - 0.5) * 90,
      r() * 6.28
    ));
  }

  // 7. Leaf deletion (pruning unused parts to keep body plans sleek & varied)
  if (r() < 0.042 * rate * boost && out.parts.length > 3) {
    const hasChild = new Set(out.parts.map((p) => p.p));
    const leaves = [];
    for (let i = 1; i < out.parts.length; i++) if (!hasChild.has(i)) leaves.push(i);
    if (leaves.length) {
      const del = leaves[Math.floor(r() * leaves.length)];
      out.parts.splice(del, 1);
      for (const p of out.parts) if (p.p > del) p.p--;
    }
  }

  // 8. Macro-mutation extra structural leap (e.g. during meteor / radiant surge)
  if (macro && out.parts.length < MAX_PARTS - 1) {
    const t = PART_TYPES[Math.floor(r() * PART_TYPES.length)];
    out.parts.push(makePart(t, 0, 0.75 + r() * 0.65, (r() * 2 - 1) * Math.PI, 0.2 + r() * 0.7, out.sym === "bilateral" ? 1 : 0, 1 + Math.floor(r() * 3), (r() - 0.5) * 110, r() * 6.28));
  }

  delete out._tr;
  return out;
}

function cross(a, b) {
  const rr = crossRng || Math.random;
  const out = cloneG(rr() < 0.5 ? a : b);
  const other = out === a ? b : a;
  if (rr() < 0.5) out.hue = other.hue;
  if (rr() < 0.5) out.hue2 = other.hue2;
  if (rr() < 0.35) { out.sym = other.sym; out.rad = other.rad; }
  // graft 1-2 parts from other parent if room
  if (other.parts.length > 1 && out.parts.length < MAX_PARTS) {
    const pick = other.parts[1 + Math.floor(rr() * (other.parts.length - 1))];
    const parent = Math.min(out.parts.length - 1, Math.max(0, pick.p));
    out.parts.push({ ...pick, p: parent });
  }
  return out;
}

// ---------------------------------------------------------------- glow cache (fast mobile perf)
const glowCache = new Map();
function getGlowSprite(hue) {
  const bucket = Math.round(wrapHue(hue) / 15) * 15 % 360;
  let cv = glowCache.get(bucket);
  if (cv || typeof document === "undefined") return cv;
  cv = document.createElement("canvas");
  cv.width = 64; cv.height = 64;
  const gctx = cv.getContext("2d");
  const grd = gctx.createRadialGradient(32, 32, 2, 32, 32, 31);
  grd.addColorStop(0, hsla(bucket, 92, 65, 0.55));
  grd.addColorStop(0.5, hsla(bucket, 90, 55, 0.18));
  grd.addColorStop(1, hsla(bucket, 90, 50, 0));
  gctx.fillStyle = grd;
  gctx.fillRect(0, 0, 64, 64);
  glowCache.set(bucket, cv);
  return cv;
}

// ---------------------------------------------------------------- modular body renderer
function drawCreature(ctx, c, t, scale) {
  const g = c.g;
  if (!g || g.v !== 2) return;
  const tr = getTraits(g);
  const spd = Math.hypot(c.vx || 0, c.vy || 0);
  const act = 0.4 + Math.min(1, spd / 36) * 0.6;
  const ph = t * (4.5 + Math.min(5, spd * 0.08)) + (c.ph || 0);

  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.rotate(c.a || 0);

  // fast cached bioluminescent halo
  const haloR = tr.rad * scale * 1.65;
  const sprite = getGlowSprite(g.hue);
  if (sprite) {
    ctx.globalAlpha = clamp01(0.32 + g.glow * 0.48 + (c.flash || 0) * 0.3);
    ctx.drawImage(sprite, -haloR, -haloR, haloR * 2, haloR * 2);
    ctx.globalAlpha = 1;
  }

  // Compute world-space anchors for every part in the tree, then draw back-to-front
  const root = g.parts[0];
  const baseL = (7 + root.sz * 6.5) * scale;
  const anchors = new Array(g.parts.length);
  anchors[0] = { x: 0, y: 0, a: 0, len: baseL, r: baseL * 0.48 };

  // Build render list: appendages first, core & shells on top, eyes/jaws/lures on very top
  const back = [], mid = [], front = [];

  for (let i = 1; i < g.parts.length; i++) {
    const p = g.parts[i];
    const par = anchors[p.p] || anchors[0];
    const pLen = (5 + p.sz * 6.5) * scale;
    const copies = g.sym === "radial" ? g.rad : (g.sym === "bilateral" && p.mir ? 2 : 1);

    for (let k = 0; k < copies; k++) {
      let ax, ay, aa;
      if (g.sym === "radial") {
        const theta = (k / copies) * Math.PI * 2 + p.ang;
        const radDist = par.r * (0.45 + p.j * 0.55);
        ax = par.x + Math.cos(theta) * radDist;
        ay = par.y + Math.sin(theta) * radDist;
        aa = par.a + theta;
      } else {
        const side = copies === 2 ? (k === 0 ? 1 : -1) : 1;
        const along = (p.j - 0.5) * par.len * 1.15;
        const sideOff = p.mir ? side * par.r * 0.65 : 0;
        const ca = Math.cos(par.a), sa = Math.sin(par.a);
        ax = par.x + ca * along - sa * sideOff;
        ay = par.y + sa * along + ca * sideOff;
        aa = par.a + p.ang * side;
      }
      if (k === 0) anchors[i] = { x: ax + Math.cos(aa) * pLen * 0.55, y: ay + Math.sin(aa) * pLen * 0.55, a: aa, len: pLen, r: pLen * 0.35 };
      const item = { p, x: ax, y: ay, a: aa, len: pLen, side: k === 0 ? 1 : -1, k };
      if (p.t === "sail" || p.t === "fin" || p.t === "tail" || p.t === "cilia" || p.t === "leg" || p.t === "tentacle" || p.t === "fan") back.push(item);
      else if (p.t === "eye" || p.t === "jaw" || p.t === "lure" || p.t === "spike") front.push(item);
      else mid.push(item);
    }
  }

  for (const it of back) drawPart(ctx, it.p, it.x, it.y, it.a, it.len, g, ph, act, it.side, tr, false);
  drawPart(ctx, root, 0, 0, 0, baseL, g, ph, act, 1, tr, true);
  for (const it of mid) drawPart(ctx, it.p, it.x, it.y, it.a, it.len, g, ph, act, it.side, tr, false);
  for (const it of front) drawPart(ctx, it.p, it.x, it.y, it.a, it.len, g, ph, act, it.side, tr, false);

  ctx.restore();
}

function drawPart(ctx, p, x, y, a, L, g, ph, act, side, tr, isRoot) {
  const h = wrapHue(g.hue + p.hueOff);
  const h2 = wrapHue(g.hue2 + p.hueOff);
  const localPh = ph + p.ph;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a);

  switch (p.t) {
    case "trunk": {
      const n = Math.max(2, p.seg + (isRoot ? 1 : 0));
      const r0 = L * 0.34;
      for (let i = n - 1; i >= 0; i--) {
        const u = n === 1 ? 0 : i / (n - 1);
        const sx = (0.5 - u) * L * 1.1;
        const sy = Math.sin(localPh - u * 2.5) * L * 0.1 * act * u;
        const r = r0 * (1 - u * 0.38) * (i === 0 ? 1.12 : 1);
        ctx.fillStyle = hsla(h, 88, 52 + (1 - u) * 18, 0.9);
        ctx.beginPath();
        ctx.ellipse(sx, sy, r * 1.18, r * 0.92, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = hsla(h, 95, 82, 0.55);
        ctx.beginPath();
        ctx.arc(sx + r * 0.2, sy - r * 0.2, r * 0.38, 0, Math.PI * 2);
        ctx.fill();
        if (i > 0) {
          ctx.fillStyle = hsla(h2, 95, 78, 0.45 + g.glow * 0.4);
          ctx.beginPath();
          ctx.arc(sx, sy, Math.max(0.8, r * 0.24), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    }
    case "bell": {
      // Translucent pulsing jellyfish umbrella
      const pulse = 1 + Math.sin(localPh * 0.85) * 0.16 * act;
      const rx = L * 0.65 / pulse;
      const ry = L * 0.72 * pulse;
      ctx.fillStyle = hsla(h, 90, 58, 0.48);
      ctx.strokeStyle = hsla(h, 95, 80, 0.88);
      ctx.lineWidth = Math.max(1, L * 0.07);
      ctx.beginPath();
      ctx.ellipse(L * 0.08, 0, rx, ry, 0, -Math.PI * 0.65, Math.PI * 0.65);
      ctx.quadraticCurveTo(-rx * 0.35, 0, L * 0.08 + Math.cos(-Math.PI * 0.65) * rx, Math.sin(-Math.PI * 0.65) * ry);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // glowing inner ribs & gonads
      ctx.strokeStyle = hsla(h2, 95, 78, 0.55);
      ctx.lineWidth = Math.max(0.7, L * 0.04);
      for (const rib of [-0.45, 0, 0.45]) {
        ctx.beginPath();
        ctx.moveTo(L * 0.45, 0);
        ctx.quadraticCurveTo(0, ry * rib * 0.8, -rx * 0.3, ry * rib);
        ctx.stroke();
      }
      ctx.fillStyle = hsla(h2, 95, 82, 0.7);
      ctx.beginPath();
      ctx.arc(L * 0.1, 0, rx * 0.28, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "fin": {
      const flap = Math.sin(localPh * 1.15) * 0.32 * act;
      ctx.rotate(flap * side);
      ctx.fillStyle = hsla(h2, 85, 65, 0.45);
      ctx.strokeStyle = hsla(h, 95, 78, 0.72);
      ctx.lineWidth = Math.max(0.7, L * 0.045);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(L * 0.55, -L * 0.38 * side, L * 1.1, -L * 0.12 * side);
      ctx.quadraticCurveTo(L * 0.6, L * 0.32 * side, 0, L * 0.12 * side);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }
    case "tail": {
      const segs = 5;
      const tl = L * (0.75 + p.seg * 0.28);
      ctx.strokeStyle = hsla(h, 90, 72, 0.82);
      ctx.lineWidth = Math.max(1, L * 0.09);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(0, 0);
      let ex = 0, ey = 0;
      for (let k = 1; k <= segs; k++) {
        const u = k / segs;
        ex = u * tl;
        ey = Math.sin(localPh - u * 3.1) * tl * 0.26 * act * u;
        ctx.lineTo(ex, ey);
      }
      ctx.stroke();
      // tail fluke
      ctx.fillStyle = hsla(h2, 90, 72, 0.62);
      ctx.beginPath();
      ctx.moveTo(ex, ey);
      ctx.lineTo(ex + tl * 0.28, ey - tl * 0.22);
      ctx.lineTo(ex + tl * 0.14, ey);
      ctx.lineTo(ex + tl * 0.28, ey + tl * 0.22);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case "leg": {
      // Multi-jointed arthropod leg with stepping gait
      const stride = Math.sin(localPh * 1.3 + side * Math.PI) * 0.38 * act;
      const lift = Math.max(0, Math.cos(localPh * 1.3 + side * Math.PI)) * 0.22 * act;
      const segs = Math.max(2, Math.min(3, p.seg));
      ctx.strokeStyle = hsla(h, 80, 68, 0.92);
      ctx.lineWidth = Math.max(1.1, L * 0.085);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      let lx = 0, ly = 0, la = stride;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      for (let k = 0; k < segs; k++) {
        const sl = (L * 0.55) * (1 - k * 0.16);
        la += (k === 0 ? -0.35 * side : 0.65 * side) + (k === 1 ? lift * side : 0);
        lx += Math.cos(la) * sl;
        ly += Math.sin(la) * sl;
        ctx.lineTo(lx, ly);
      }
      ctx.stroke();
      // glowing knee joint & foot tip
      ctx.fillStyle = hsla(h2, 95, 82, 0.9);
      ctx.beginPath();
      ctx.arc(lx, ly, Math.max(1, L * 0.07), 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "tentacle": {
      const segs = 6;
      const tl = L * (0.9 + p.seg * 0.32);
      ctx.strokeStyle = hsla(h, 88, 68, 0.8);
      ctx.lineWidth = Math.max(0.9, L * 0.075);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(0, 0);
      for (let k = 1; k <= segs; k++) {
        const u = k / segs;
        const tx = u * tl;
        const ty = Math.sin(localPh * 0.95 - u * 4.2) * tl * 0.25 * u * (0.6 + 0.4 * act);
        ctx.lineTo(tx, ty);
      }
      ctx.stroke();
      // glowing nodes along tentacle
      ctx.fillStyle = hsla(h2, 95, 84, 0.8);
      for (let k = 2; k <= segs; k += 2) {
        const u = k / segs;
        const tx = u * tl;
        const ty = Math.sin(localPh * 0.95 - u * 4.2) * tl * 0.25 * u * (0.6 + 0.4 * act);
        ctx.beginPath();
        ctx.arc(tx, ty, Math.max(0.8, L * 0.055), 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case "shell": {
      // Ribbed iridescent armour carapace
      const rx = L * 0.68, ry = L * 0.56;
      ctx.fillStyle = hsla(h, 55, 34, 0.92);
      ctx.strokeStyle = hsla(h2, 85, 72, 0.9);
      ctx.lineWidth = Math.max(1.2, L * 0.08);
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // carapace ridges
      ctx.strokeStyle = hsla(h, 80, 68, 0.55);
      ctx.lineWidth = Math.max(0.8, L * 0.045);
      for (const f of [-0.38, 0, 0.38]) {
        ctx.beginPath();
        ctx.moveTo(rx * f, -ry * 0.78);
        ctx.quadraticCurveTo(rx * (f + 0.14), 0, rx * f, ry * 0.78);
        ctx.stroke();
      }
      break;
    }
    case "spike": {
      const n = Math.max(1, Math.min(3, p.seg));
      ctx.fillStyle = hsla(h2, 90, 82, 0.92);
      ctx.strokeStyle = hsla(h, 90, 55, 0.8);
      ctx.lineWidth = 0.7;
      for (let k = 0; k < n; k++) {
        const ang = (k - (n - 1) / 2) * 0.38;
        ctx.save();
        ctx.rotate(ang);
        ctx.beginPath();
        ctx.moveTo(0, -L * 0.11);
        ctx.lineTo(L * 0.88, 0);
        ctx.lineTo(0, L * 0.11);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      break;
    }
    case "jaw": {
      // Snapping curved mandibles
      const snap = Math.abs(Math.sin(localPh * 0.9)) * 0.25 * act;
      ctx.rotate(snap * side);
      ctx.strokeStyle = "rgba(255, 225, 195, 0.95)";
      ctx.fillStyle = hsla(h2, 85, 65, 0.85);
      ctx.lineWidth = Math.max(1.1, L * 0.08);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(L * 0.55, L * 0.35 * side, L * 0.88, -L * 0.08 * side);
      ctx.quadraticCurveTo(L * 0.45, L * 0.1 * side, 0, L * 0.12 * side);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }
    case "lure": {
      // Stalk + bright pulsing lantern orb
      const sway = Math.sin(localPh * 0.8) * L * 0.18;
      ctx.strokeStyle = hsla(h, 75, 70, 0.75);
      ctx.lineWidth = Math.max(0.8, L * 0.055);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(L * 0.55, sway - L * 0.3, L * 1.05, sway);
      ctx.stroke();
      const pulse = 0.75 + 0.35 * Math.sin(localPh * 1.6);
      const orbR = Math.max(1.8, L * 0.18 * pulse);
      ctx.fillStyle = hsla(h2, 100, 80, 0.38);
      ctx.beginPath();
      ctx.arc(L * 1.05, sway, orbR * 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fffde8";
      ctx.beginPath();
      ctx.arc(L * 1.05, sway, orbR, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "eye": {
      const stalk = p.seg > 1 ? L * 0.42 : L * 0.1;
      if (p.seg > 1) {
        ctx.strokeStyle = hsla(h, 80, 68, 0.85);
        ctx.lineWidth = Math.max(0.9, L * 0.08);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(stalk, 0);
        ctx.stroke();
      }
      const er = Math.max(1.6, L * 0.24);
      ctx.fillStyle = "rgba(242, 250, 255, 0.96)";
      ctx.beginPath();
      ctx.arc(stalk, 0, er, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = tr.diet > 0.58 ? "rgba(255, 75, 65, 0.96)" : "rgba(12, 24, 48, 0.96)";
      ctx.beginPath();
      ctx.arc(stalk + er * 0.28, 0, er * 0.52, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "cilia": {
      const n = 5;
      ctx.strokeStyle = hsla(h2, 95, 82, 0.65);
      ctx.lineWidth = Math.max(0.7, L * 0.04);
      for (let k = 0; k < n; k++) {
        const u = (k / (n - 1) - 0.5);
        const wave = Math.sin(localPh * 2.2 + k * 1.1) * 0.35;
        ctx.beginPath();
        ctx.moveTo(u * L * 0.5, 0);
        ctx.lineTo(u * L * 0.5 + Math.cos(wave) * L * 0.55, Math.sin(wave) * L * 0.35 + L * 0.35 * side);
        ctx.stroke();
      }
      break;
    }
    case "sail": {
      // Wide billowing gossamer sail / umbrella
      const billow = Math.sin(localPh * 0.7) * L * 0.14;
      ctx.fillStyle = hsla(h2, 90, 72, 0.32);
      ctx.strokeStyle = hsla(h, 95, 82, 0.78);
      ctx.lineWidth = Math.max(0.8, L * 0.045);
      ctx.beginPath();
      ctx.moveTo(-L * 0.3, 0);
      ctx.quadraticCurveTo(L * 0.45, -L * 0.9 * side + billow, L * 1.25, -L * 0.35 * side);
      ctx.quadraticCurveTo(L * 0.55, -L * 0.15 * side, -L * 0.3, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // gossamer ribs
      ctx.strokeStyle = hsla(h2, 95, 85, 0.45);
      ctx.beginPath();
      ctx.moveTo(-L * 0.15, 0); ctx.lineTo(L * 0.65, -L * 0.55 * side + billow * 0.5);
      ctx.moveTo(L * 0.1, 0); ctx.lineTo(L * 0.95, -L * 0.42 * side + billow * 0.4);
      ctx.stroke();
      break;
    }
    case "fan": {
      // Feathery filter fan plume
      const sweep = Math.sin(localPh * 0.9) * 0.22;
      ctx.rotate(sweep * side);
      ctx.strokeStyle = hsla(h2, 95, 80, 0.72);
      ctx.lineWidth = Math.max(0.7, L * 0.038);
      const rays = 6;
      for (let k = 0; k < rays; k++) {
        const ang = (k / (rays - 1) - 0.5) * 1.15;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(Math.cos(ang) * L * 0.55, Math.sin(ang) * L * 0.55, Math.cos(ang) * L * 1.05, Math.sin(ang) * L * 1.05);
        ctx.stroke();
      }
      break;
    }
  }
  ctx.restore();
}

// Summary of top parts for UI cards
function partSummary(g) {
  const m = {};
  for (const p of g.parts) m[p.t] = (m[p.t] || 0) + 1;
  return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([t, n]) => (n > 1 ? n + "× " : "") + PART_LABELS[t]).join(" · ");
}
