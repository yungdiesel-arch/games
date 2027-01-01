// LumiHome — Persistent Pet State, Procedural DNA, Life Stages, Needs, Personality & Journal
export const STORAGE_KEY = "lumihome_state_v1";

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

const DEFAULT_NAMES = ["Mochi", "Lumi", "Pip", "Nori", "Kibo", "Sora", "Boba", "Yuzu", "Piko", "Vesper"];
const EAR_STYLES = ["fox", "floppy", "bunny"];
const TAIL_STYLES = ["plume", "ribbon", "lantern"];
const COAT_PALETTES = [
  { name: "Aurora Mint",   h1: 174, h2: 278, belly: 185 },
  { name: "Starlight Peach", h1: 18, h2: 330, belly: 38 },
  { name: "Nebula Periwinkle", h1: 232, h2: 185, belly: 215 },
  { name: "Sakura Moon",   h1: 326, h2: 196, belly: 345 },
  { name: "Solar Honey",   h1: 42,  h2: 178, belly: 48 },
  { name: "Twilight Lavender", h1: 268, h2: 168, belly: 282 },
];

export function generatePetDNA(seed = (Date.now() ^ (Math.random() * 0xffffffff)) >>> 0) {
  const rng = mulberry32(seed);
  const pal = COAT_PALETTES[Math.floor(rng() * COAT_PALETTES.length)];
  return {
    seed,
    paletteName: pal.name,
    hue: (pal.h1 + Math.round((rng() - 0.5) * 18) + 360) % 360,
    accentHue: (pal.h2 + Math.round((rng() - 0.5) * 24) + 360) % 360,
    bellyHue: pal.belly,
    earStyle: EAR_STYLES[Math.floor(rng() * EAR_STYLES.length)],
    tailStyle: TAIL_STYLES[Math.floor(rng() * TAIL_STYLES.length)],
    chubbiness: 0.9 + rng() * 0.22,
    earScale: 0.88 + rng() * 0.3,
    eyeHue: (pal.h2 + 20) % 360,
  };
}

export function createInitialState(seed) {
  const dna = generatePetDNA(seed);
  const rng = mulberry32(dna.seed ^ 0x51a7);
  const name = DEFAULT_NAMES[Math.floor(rng() * DEFAULT_NAMES.length)];
  const now = Date.now();
  return {
    v: 1,
    pet: {
      name,
      dna,
      hatched: false,
      eggTaps: 0,
      bornAt: now,
      bonusDays: 0, // Allows optional time-skip preview without cheating real clock
      needs: {
        hunger: 88,
        energy: 92,
        fun: 84,
        affection: 86,
      },
      traits: {
        curious: 2,
        cuddly: 2,
        playful: 2,
        brave: 1,
        homebody: 1,
        foodie: 1,
      },
      stats: {
        feeds: 0,
        pets: 0,
        hidesWon: 0,
        stepsExplored: 0,
      },
    },
    house: {
      // Grid cells visited in Home-Base-local space ("gx,gz" -> { visits, score, obstacle, cover })
      cells: { "0,0": { visits: 4, score: 6, obstacle: false, cover: false } },
      // Named zones tagged by user (e.g. Home Base, Couch, Kitchen)
      zones: [
        { id: "home-base", name: "Home Base", x: 0, z: 0, kind: "base", visits: 4, score: 10, createdAt: now },
      ],
      // Walk trail polyline (local x, z)
      trail: [{ x: 0, z: 0 }],
      // Current pet local position
      petPos: { x: 0.12, z: 0.18 },
      homeBaseAnchored: false,
    },
    journal: [
      { ts: now, icon: "🌀", text: "A glowing portal shimmered open and delivered a warm Star-Egg!" },
    ],
    lastSavedAt: now,
  };
}

export function getAgeDays(pet, now = Date.now()) {
  if (!pet.hatched) return 0;
  return Math.max(0, (now - pet.bornAt) / 86400000 + (pet.bonusDays || 0));
}

export function getLifeStage(pet, now = Date.now()) {
  if (!pet.hatched) return { id: "egg", label: "Star-Egg", scale: 1.0, cm: 11, nextIn: "Tap 3× to hatch" };
  const days = getAgeDays(pet, now);
  if (days < 3) {
    return { id: "baby", label: "Baby", scale: 0.72, cm: 13, days, nextIn: `Juvenile in ${Math.max(1, Math.ceil(3 - days))}d` };
  }
  if (days < 10) {
    return { id: "juvenile", label: "Juvenile", scale: 1.02, cm: 20, days, nextIn: `Adult in ${Math.max(1, Math.ceil(10 - days))}d` };
  }
  return { id: "adult", label: "Adult", scale: 1.32, cm: 27, days, nextIn: "Fully Grown" };
}

export function getTopTraits(pet) {
  const labels = {
    curious: "Curious",
    cuddly: "Cuddly",
    playful: "Playful",
    brave: "Brave",
    homebody: "Homebody",
    foodie: "Foodie",
  };
  return Object.entries(pet.traits)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([k]) => labels[k] || k);
}

export function getMood(pet) {
  if (!pet.hatched) return { label: "Wiggling inside Egg", emoji: "🥚" };
  const n = pet.needs;
  if (n.energy < 24) return { label: "Sleepy", emoji: "😴" };
  if (n.hunger < 28) return { label: "Hungry", emoji: "🍓" };
  if (n.affection < 30) return { label: "Missing You", emoji: "🥺" };
  if (n.fun < 30) return { label: "Bored", emoji: "🎾" };
  const avg = (n.hunger + n.energy + n.fun + n.affection) / 4;
  if (avg > 78) return { label: "Radiant & Happy", emoji: "✨" };
  return { label: "Cozy & Content", emoji: "💛" };
}

export function addJournal(state, icon, text) {
  state.journal.unshift({ ts: Date.now(), icon, text });
  if (state.journal.length > 60) state.journal.length = 60;
}

/**
 * Decay needs smoothly based on real elapsed seconds.
 */
export function decayNeeds(pet, dtSec) {
  if (!pet.hatched) return;
  const hrs = dtSec / 3600;
  // Gentle, friendly real-time decay: ~18–24h from full to low
  pet.needs.hunger = clamp(pet.needs.hunger - hrs * 4.2, 5, 100);
  pet.needs.energy = clamp(pet.needs.energy - hrs * 2.6, 8, 100);
  pet.needs.fun = clamp(pet.needs.fun - hrs * 3.6, 5, 100);
  pet.needs.affection = clamp(pet.needs.affection - hrs * 2.4, 8, 100);
}

/**
 * Apply "While You Were Away" catch-up when returning after >= 15 minutes.
 */
export function applyAwayCatchup(state) {
  const now = Date.now();
  const elapsedMs = Math.max(0, now - (state.lastSavedAt || now));
  const elapsedHrs = elapsedMs / 3600000;
  if (!state.pet.hatched || elapsedHrs < 0.25) return null;

  const cappedHrs = Math.min(elapsedHrs, 72);
  const oldStage = getLifeStage(state.pet, state.lastSavedAt).label;
  decayNeeds(state.pet, cappedHrs * 3600);
  // Pet naps while you're away so energy partially recovers
  state.pet.needs.energy = clamp(state.pet.needs.energy + Math.min(45, cappedHrs * 7), 15, 100);

  const zones = state.house.zones;
  const fav = zones.length > 1
    ? zones.slice().sort((a, b) => (b.score || 0) - (a.score || 0))[0]
    : zones[0];

  const newStage = getLifeStage(state.pet, now).label;
  const durLabel = cappedHrs >= 24 ? `${(cappedHrs / 24).toFixed(1)} days` : `${Math.round(cappedHrs * 60)} min`;
  let summary = `While you were away (${durLabel}), ${state.pet.name} napped near ${fav?.name || "Home Base"} and waited for you.`;
  if (newStage !== oldStage) {
    summary += ` Big news: ${state.pet.name} grew into a ${newStage}!`;
    addJournal(state, "🌟", `${state.pet.name} grew into a ${newStage}!`);
  } else {
    addJournal(state, "🌙", `Napped near ${fav?.name || "Home Base"} while you were away (${durLabel}).`);
  }
  state.lastSavedAt = now;
  return { durLabel, summary, oldStage, newStage, favName: fav?.name || "Home Base" };
}

export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { state: createInitialState(), away: null, isNew: true };
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.pet || !parsed.house) throw new Error("invalid");
    const away = applyAwayCatchup(parsed);
    return { state: parsed, away, isNew: false };
  } catch {
    return { state: createInitialState(), away: null, isNew: true };
  }
}

export function saveState(state) {
  try {
    state.lastSavedAt = Date.now();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {}
}
