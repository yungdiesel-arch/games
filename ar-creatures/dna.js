// Aether Pool AR — Modular body-plan genome & trait derivation (ported from Genesis Pool v2)
export const PART_TYPES = [
  "trunk",    // 0: segmented body pod
  "bell",     // 1: jellyfish jet bell
  "fin",      // 2: swimming fin / wing
  "tail",     // 3: whip / fluke tail
  "leg",      // 4: jointed walker leg
  "tentacle", // 5: grasping trailing arm
  "shell",    // 6: iridescent armour carapace
  "spike",    // 7: defensive spines
  "jaw",      // 8: articulated mandibles
  "lure",     // 9: glowing angler lure
  "eye",      // 10: expressive eye / eye-stalk
  "cilia",    // 11: shimmering cilia skirt
  "sail",     // 12: gossamer drift sail
  "fan",      // 13: feathery filter fan
];

export const PART_LABELS = {
  trunk: "Trunk", bell: "Jet Bell", fin: "Fin", tail: "Tail", leg: "Walker Leg",
  tentacle: "Tentacle", shell: "Armour Shell", spike: "Spikes", jaw: "Jaws",
  lure: "Glow Lure", eye: "Eye Stalk", cilia: "Cilia Skirt", sail: "Drift Sail", fan: "Filter Fan",
};

export const SYMS = ["bilateral", "radial", "asymmetric"];
export const MAX_PARTS = 18;

export function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
export function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
export function wrapHue(h) { return ((h % 360) + 360) % 360; }
export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makePart(t, p, sz, ang, j, mir, seg, hueOff, ph) {
  return {
    t, p,
    sz: clamp(sz, 0.4, 1.75),
    ang: wrapAngle(ang),
    j: clamp01(j),
    mir: mir ? 1 : 0,
    seg: Math.max(1, Math.min(4, Math.round(seg || 1))),
    hueOff: clamp(hueOff || 0, -70, 70),
    ph: ph || 0,
  };
}

// Vivid bioluminescent hue picker (favors electric cyan, violet, magenta, emerald, gold, coral)
function bioHue(rng) {
  const bands = [175, 195, 215, 275, 310, 340, 145, 42];
  const base = bands[Math.floor(rng() * bands.length)];
  return wrapHue(base + (rng() - 0.5) * 34);
}

export function founderGenome(rng = Math.random) {
  const hue = bioHue(rng);
  return {
    v: 2,
    sym: "bilateral",
    rad: 4,
    hue,
    hue2: wrapHue(hue + 55 + rng() * 80),
    glow: 0.72 + rng() * 0.25,
    mut: 0.5 + rng() * 0.25,
    parts: [
      makePart("trunk", -1, 0.95, 0, 0.5, 0, 3, 0, rng() * 6.28),
      makePart("tail", 0, 0.85, Math.PI, 0.05, 0, 3, 18, rng() * 6.28),
      makePart("fin", 0, 0.9, 1.25, 0.62, 1, 1, -22, rng() * 6.28),
      makePart("eye", 0, 0.7, 0.42, 0.92, 1, 1, 30, 0),
      makePart("cilia", 0, 0.75, 1.4, 0.45, 1, 1, 20, rng() * 6.28),
    ],
  };
}

export function archetypeGenome(rng = Math.random, kind = "jelly") {
  const hue = bioHue(rng);
  const hue2 = wrapHue(hue + 95 + rng() * 110);
  const g = {
    v: 2, sym: "bilateral", rad: 5, hue, hue2,
    glow: 0.78 + rng() * 0.22, mut: 0.52 + rng() * 0.22, parts: [],
  };
  if (kind === "jelly") {
    g.sym = "radial"; g.rad = 4 + Math.floor(rng() * 4);
    g.parts = [
      makePart("bell", -1, 1.28, 0, 0.5, 0, 1, 0, rng() * 6.28),
      makePart("tentacle", 0, 1.25, Math.PI * 0.92, 0.15, 0, 4, 38, rng() * 6.28),
      makePart("cilia", 0, 0.9, Math.PI * 0.75, 0.25, 0, 1, -25, rng() * 6.28),
      makePart("lure", 0, 0.8, 0, 0.6, 0, 1, 55, rng() * 6.28),
    ];
  } else if (kind === "walker") {
    g.sym = "bilateral";
    g.parts = [
      makePart("trunk", -1, 1.1, 0, 0.5, 0, 3, 0, 0),
      makePart("shell", 0, 1.25, 0, 0.55, 0, 2, -18, 0),
      makePart("leg", 0, 1.1, 1.35, 0.75, 1, 3, 28, 0),
      makePart("leg", 0, 1.15, 1.75, 0.35, 1, 3, 28, 2.2),
      makePart("eye", 0, 0.82, 0.45, 0.95, 1, 2, 42, 0),
      makePart("spike", 0, 0.85, 2.2, 0.4, 1, 1, 55, 0),
    ];
  } else if (kind === "hunter") {
    g.sym = "bilateral";
    g.parts = [
      makePart("trunk", -1, 1.22, 0, 0.5, 0, 4, 0, 0),
      makePart("jaw", 0, 1.22, 0.22, 0.98, 1, 2, 35, 0),
      makePart("eye", 0, 0.85, 0.5, 0.88, 1, 1, 15, 0),
      makePart("fin", 0, 1.18, 1.18, 0.65, 1, 1, -28, 0.5),
      makePart("tail", 0, 1.3, Math.PI, 0.02, 0, 3, 22, 0),
      makePart("spike", 0, 0.8, 2.1, 0.35, 1, 1, 48, 0),
    ];
  } else if (kind === "angler") {
    g.sym = "asymmetric";
    g.parts = [
      makePart("trunk", -1, 1.25, 0, 0.5, 0, 2, 0, 0),
      makePart("jaw", 0, 1.25, 0.16, 0.95, 1, 1, 22, 0),
      makePart("lure", 0, 1.4, -0.35, 0.92, 0, 2, 65, rng() * 6.28),
      makePart("fin", 0, 1.05, 1.35, 0.48, 1, 1, -22, 0),
      makePart("eye", 0, 0.9, 0.55, 0.82, 1, 1, 0, 0),
      makePart("tentacle", 0, 1.05, 2.4, 0.15, 0, 3, 35, 1.1),
      makePart("tail", 0, 1.05, Math.PI, 0.05, 0, 3, -15, 0),
    ];
  } else if (kind === "drifter") {
    g.sym = rng() < 0.5 ? "radial" : "bilateral";
    g.rad = 3 + Math.floor(rng() * 3);
    g.parts = [
      makePart("trunk", -1, 0.88, 0, 0.5, 0, 2, 0, 0),
      makePart("sail", 0, 1.4, 1.15, 0.55, 1, 1, 32, rng() * 6.28),
      makePart("fan", 0, 1.3, 0.5, 0.85, 1, 2, -32, rng() * 6.28),
      makePart("cilia", 0, 0.95, 2.2, 0.2, 1, 1, 15, 0),
      makePart("eye", 0, 0.65, 0.3, 0.9, 1, 1, 0, 0),
    ];
  } else {
    g.sym = "bilateral";
    g.parts = [
      makePart("bell", -1, 1.15, 0, 0.5, 0, 1, 0, 0),
      makePart("tentacle", 0, 1.3, 2.45, 0.15, 1, 4, 34, 0),
      makePart("tentacle", 0, 1.1, 2.85, 0.1, 1, 3, -28, 1.8),
      makePart("eye", 0, 0.95, 0.55, 0.65, 1, 1, 42, 0),
      makePart("fin", 0, 0.95, 0.95, 0.8, 1, 1, 18, 0.7),
      makePart("jaw", 0, 0.78, 0.18, 0.9, 1, 1, 50, 0),
    ];
  }
  return g;
}

export function cloneG(g) {
  return {
    v: 2, sym: g.sym, rad: g.rad, hue: g.hue, hue2: g.hue2, glow: g.glow, mut: g.mut,
    parts: g.parts.map((p) => ({ ...p })),
  };
}

export function computeTraits(g) {
  const cnt = {};
  for (const t of PART_TYPES) cnt[t] = 0;
  let totalSize = 0, swim = 0, pulse = 0, walk = 0, turn = 0, sense = 0;
  let bite = 0, def = 0, thorns = 0, lure = 0, filter = 0, sail = 0, reach = 0, metab = 0, buoy = 0, mass = 0;
  const radMult = g.sym === "radial" ? Math.min(2.2, 0.65 + g.rad * 0.24) : 1;

  for (let i = 0; i < g.parts.length; i++) {
    const p = g.parts[i];
    const copies = i === 0 ? 1 : (g.sym === "radial" ? radMult : (g.sym === "bilateral" && p.mir ? 1.65 : 1));
    const w = p.sz * copies;
    cnt[p.t] = (cnt[p.t] || 0) + copies;
    totalSize += w * (0.65 + p.seg * 0.14);

    switch (p.t) {
      case "trunk": mass += w * (1 + p.seg * 0.25); metab += w * 0.22; swim += w * 0.18; break;
      case "bell": mass += w * 0.95; pulse += w * 1.25; swim += w * 0.4; buoy += w * 0.15; metab += w * 0.22; turn += w * 0.2; break;
      case "fin": swim += w * 1.15; turn += w * 0.95; metab += w * 0.22; mass += w * 0.25; break;
      case "tail": swim += w * (1.05 + p.seg * 0.18); turn += w * 0.35; metab += w * 0.2; mass += w * 0.2; break;
      case "leg": walk += w * (1.45 + p.seg * 0.22); buoy -= w * 0.9; metab += w * 0.12; mass += w * 0.32; turn += w * 0.4; break;
      case "tentacle": reach += w * (0.95 + p.seg * 0.25); bite += w * 0.35; filter += w * 0.35; turn += w * 0.3; metab += w * 0.2; mass += w * 0.25; break;
      case "shell": def += w * 1.45; mass += w * 0.95; buoy -= w * 0.65; metab += w * 0.11; break;
      case "spike": def += w * 0.6; thorns += w * 1.25; bite += w * 0.2; metab += w * 0.15; mass += w * 0.2; break;
      case "jaw": bite += w * 1.55; reach += w * 0.45; metab += w * 0.28; mass += w * 0.3; break;
      case "lure": lure += w * 1.4; sense += w * 0.4; metab += w * 0.16; mass += w * 0.12; break;
      case "eye": sense += w * 1.35; metab += w * 0.14; mass += w * 0.1; break;
      case "cilia": swim += w * 0.5; turn += w * 0.65; filter += w * 0.55; buoy += w * 0.25; metab += w * 0.1; mass += w * 0.1; break;
      case "sail": sail += w * 1.4; buoy += w * 0.95; swim += w * 0.25; metab += w * 0.09; mass += w * 0.18; break;
      case "fan": filter += w * 1.55; reach += w * 0.7; buoy += w * 0.3; metab += w * 0.14; mass += w * 0.18; break;
    }
  }

  // Real-world AR scale: 5 cm to 38 cm
  const sizeMeters = clamp(0.06 + Math.sqrt(Math.max(0.4, totalSize)) * 0.055, 0.055, 0.38);
  const weightDrag = 1 / (0.7 + Math.sqrt(Math.max(0.5, mass)) * 0.22);
  const speedMps = clamp((0.14 + swim * 0.09 + pulse * 0.07) * weightDrag, 0.08, 0.48);
  const senseM = clamp(0.45 + sense * 0.22 + reach * 0.06, 0.4, 1.5);
  const offScore = bite * 1.15 + lure * 0.35;
  const grazeScore = filter * 1.05 + sail * 0.45 + walk * 0.45 + (cnt.cilia || 0) * 0.4 + 0.6;
  const diet = clamp01(offScore / (offScore + grazeScore));
  const defence = clamp01(1 - Math.exp(-def * 0.42));
  const curiosity = clamp01(0.3 + sense * 0.16 + lure * 0.15 - diet * 0.15);

  let habitat = "midwater";
  if (walk >= 1.1 || (buoy < -0.55 && walk >= 0.4)) habitat = "floor";
  else if (sail >= 1.0 || (buoy > 0.55 && filter >= 0.8)) habitat = "surface";

  const archetype = classifyArchetype(g, cnt, habitat, diet, defence, pulse, sail, filter, lure);
  const dietLabel = diet > 0.58 ? "Predator" : diet > 0.34 ? "Omnivore" : filter > 0.9 ? "Filter Feeder" : "Grazer";

  return {
    cnt, mass, sizeMeters, sizeCm: Math.round(sizeMeters * 100),
    speedMps, senseM, diet, dietLabel, defence, curiosity, habitat,
    pulse, sail, walk, lure, filter, bite, archetype,
    reproCost: 58 + Math.sqrt(Math.max(1, mass)) * 8,
    metabRate: 0.45 + Math.pow(Math.max(0.4, metab), 0.65) * 0.35,
  };
}

function classifyArchetype(g, cnt, habitat, diet, defence, pulse, sail, filter, lure) {
  const pre = g.sym === "radial" ? (g.rad + "-Ray ") : (g.sym === "asymmetric" ? "Asymmetric " : "");
  let name = "Abyssal Swimmer";
  if (cnt.bell >= 0.8 && g.sym === "radial") name = cnt.tentacle ? "Jet-Medusa" : "Pulse Bell";
  else if (habitat === "floor" && defence > 0.42) name = cnt.spike ? "Spiked Crawler" : "Armoured Walker";
  else if (habitat === "floor") name = diet > 0.5 ? "Floor Stalker" : "Benthic Walker";
  else if (lure > 0.75 && diet > 0.4) name = "Angler Hunter";
  else if (diet > 0.56 && cnt.jaw >= 0.8) name = defence > 0.35 ? "Armoured Leviathan" : (cnt.tentacle ? "Kraken Hunter" : "Jaw Predator");
  else if (sail >= 1.0 && filter >= 0.8) name = "Sail Filterer";
  else if (sail >= 1.0) name = "Gossamer Drifter";
  else if (filter >= 1.1) name = "Plume Filterer";
  else if (cnt.tentacle >= 1.5) name = "Cephalopod";
  else if (cnt.bell >= 0.8) name = "Jet Swimmer";
  else if (cnt.spike >= 1.0 && defence > 0.25) name = "Thorn Drifter";
  else if (cnt.fin >= 1.1 || cnt.tail >= 0.9) name = "Dart Swimmer";
  else if (cnt.cilia >= 0.8) name = "Cilia Glider";
  return pre + name;
}

export function gdist(a, b) {
  let d = 0;
  if (a.sym !== b.sym) d += 0.55;
  if (a.sym === "radial" && b.sym === "radial") d += Math.abs(a.rad - b.rad) * 0.14;
  const dh = Math.min(Math.abs(a.hue - b.hue), 360 - Math.abs(a.hue - b.hue)) / 180;
  d += dh * 0.45;
  const ca = new Float32Array(PART_TYPES.length);
  const cb = new Float32Array(PART_TYPES.length);
  for (const p of a.parts) ca[PART_TYPES.indexOf(p.t)] += p.sz;
  for (const p of b.parts) cb[PART_TYPES.indexOf(p.t)] += p.sz;
  let pd = 0;
  for (let i = 0; i < PART_TYPES.length; i++) pd += Math.abs(ca[i] - cb[i]);
  return d + pd * 0.16;
}

export function mutate(orig, rng = Math.random, macro = false) {
  const g = cloneG(orig);
  const rate = macro ? 0.9 : g.mut * 0.65;
  g.hue = wrapHue(g.hue + (rng() - 0.5) * (macro ? 70 : 28) * rate);
  g.hue2 = wrapHue(g.hue2 + (rng() - 0.5) * (macro ? 85 : 34) * rate);
  g.glow = clamp(g.glow + (rng() - 0.5) * 0.16, 0.55, 1.0);
  if (rng() < (macro ? 0.28 : 0.06)) {
    g.sym = SYMS[Math.floor(rng() * SYMS.length)];
    if (g.sym === "radial") g.rad = 3 + Math.floor(rng() * 5);
  } else if (g.sym === "radial" && rng() < 0.18) {
    g.rad = clamp(g.rad + (rng() < 0.5 ? -1 : 1), 3, 7);
  }
  for (const p of g.parts) {
    if (rng() < 0.45 * rate) p.sz = clamp(p.sz + (rng() - 0.5) * 0.34, 0.4, 1.75);
    if (rng() < 0.35 * rate) p.ang = wrapAngle(p.ang + (rng() - 0.5) * 0.55);
    if (rng() < 0.25 * rate) p.j = clamp01(p.j + (rng() - 0.5) * 0.28);
    if (rng() < 0.18 * rate) p.seg = clamp(p.seg + (rng() < 0.5 ? -1 : 1), 1, 4);
    if (rng() < 0.22 * rate) p.hueOff = clamp(p.hueOff + (rng() - 0.5) * 28, -70, 70);
  }
  if (g.parts.length < MAX_PARTS && rng() < (macro ? 0.65 : 0.24)) {
    const t = PART_TYPES[1 + Math.floor(rng() * (PART_TYPES.length - 1))];
    g.parts.push(makePart(
      t, 0, 0.6 + rng() * 0.85, (rng() - 0.5) * Math.PI * 1.8,
      0.1 + rng() * 0.85, rng() < 0.72 ? 1 : 0, 1 + Math.floor(rng() * 3),
      (rng() - 0.5) * 80, rng() * 6.28
    ));
  }
  if (g.parts.length > 3 && rng() < (macro ? 0.25 : 0.12)) {
    g.parts.splice(1 + Math.floor(rng() * (g.parts.length - 1)), 1);
  }
  return g;
}

export function crossover(a, b, rng = Math.random) {
  const base = cloneG(rng() < 0.5 ? a : b);
  const other = base === a ? b : a;
  base.hue = wrapHue((a.hue + b.hue) * 0.5 + (rng() - 0.5) * 18);
  base.hue2 = wrapHue((a.hue2 + b.hue2) * 0.5 + (rng() - 0.5) * 24);
  if (other.parts.length > 1 && base.parts.length < MAX_PARTS && rng() < 0.5) {
    const donor = other.parts[1 + Math.floor(rng() * (other.parts.length - 1))];
    base.parts.push({ ...donor });
  }
  return mutate(base, rng, false);
}

const ON = ["v", "q", "th", "m", "s", "k", "z", "dr", "n", "l", "br", "x", "ph", "t", "gl", "r", "sh", "kr", "vyr", "ny", "ael", "lum"];
const VO = ["a", "e", "i", "o", "u", "ae", "ia", "y", "ei", "ou"];
const CO = ["r", "l", "n", "m", "s", "th", "ll", "rn", "x", "nd", ""];
const END = ["id", "maw", "el", "is", "yx", "ora", "une", "ax", "eth", "ion", "ara", "us", "een", "a"];

export function makeSpeciesName(rng = Math.random, used = new Set()) {
  for (let tries = 0; tries < 50; tries++) {
    const n = 2 + (rng() < 0.4 ? 1 : 0);
    let s = "";
    for (let i = 0; i < n; i++) {
      s += ON[Math.floor(rng() * ON.length)] + VO[Math.floor(rng() * VO.length)];
      if (i < n - 1 && rng() < 0.5) s += CO[Math.floor(rng() * CO.length)];
    }
    s += END[Math.floor(rng() * END.length)];
    s = s.charAt(0).toUpperCase() + s.slice(1);
    if (s.length >= 5 && s.length <= 11 && !used.has(s)) {
      used.add(s);
      return s;
    }
  }
  const fb = "Aethera" + (used.size + 1);
  used.add(fb);
  return fb;
}
