// Pulsebound — world: player, enemies, bosses, combat, rendering of the arena.
'use strict';
const VIEW_H = 540;
const BASE_DMG = 2;
let RUN = null;     // current run state (also a light one for the tutorial)
let WORLD = null;   // current arena
const has = s => !!RUN && RUN.samples.includes(s);
const mod = (a, n) => ((a % n) + n) % n;

function makeRun(tutorial = false) {
  const kit = DATA.kits.find(k => k.id === save.kit && save.kits[k.id]) || DATA.kits[0];
  const maxHp = 7 + save.meta.heart;
  return { tutorial, district: 0, room: 0, roomTypes: ['combat', 'combat', 'elite', 'combat', 'boss'], hp: maxHp, maxHp,
    samples: tutorial ? [] : kit.start.slice(), mixes: [], dmgMul: 1, timing: 0, vinyl: 0, kills: 0, score: 0, maxCombo: 0,
    rerolls: save.meta.reroll, secondUsed: false, kit: kit.id, pendingTapes: [], startedAt: Date.now() };
}
function windows() {
  const assist = save.settings.assist, bonus = save.meta.metro * 0.01 + (RUN ? RUN.timing : 0);
  return { perfect: (assist ? 0.14 : 0.11) + bonus * 0.6, good: (assist ? 0.25 : 0.21) + bonus };
}
function judge(t) {
  const b = SND.beatAt(t), n = Math.round(b), err = (b - n) * SND.spb(), w = windows(), ae = Math.abs(err);
  return { j: ae <= w.perfect ? 'perfect' : ae <= w.good ? 'good' : 'miss', beat: n, err };
}
const ETYPES = {
  hush:    { r: 18, hp: 4,  vinyl: 1, score: 10 },
  static:  { r: 20, hp: 6,  vinyl: 2, score: 20 },
  charger: { r: 21, hp: 8,  vinyl: 2, score: 25 },
  tank:    { r: 30, hp: 18, vinyl: 4, score: 40 },
  dummy:   { r: 26, hp: 1e9, vinyl: 0, score: 0 },
  gatekeeper: { r: 64, hp: 150, vinyl: 40, score: 1000, boss: true },
  siren:      { r: 52, hp: 320, vinyl: 50, score: 1500, boss: true },
  conductor:  { r: 46, hp: 440, vinyl: 70, score: 2500, boss: true },
};

function makeWorld(aw, ah, mode, pal) {
  const w = { mode, aw, ah, pal, p: makePlayer(aw / 2, ah * 0.62), enemies: [], bullets: [], pbullets: [], hazards: [], pickups: [], trails: [], spawns: [], echoes: [],
    waves: [], waveIdx: 0, lastBeat: Math.floor(SND.beat()), stop: 0, shake: 0, cam: { x: aw / 2, y: ah / 2 }, clear: false, clearT: 0, boss: null,
    slow: 1, slowT: 0, flash: 0, flashColor: '#fff', banner: '', bannerSub: '', bannerT: 0, ticker: '', tickerT: 0, orbAng: 0, killed: 0, total: 0,
    viewH: mode === 'boss' ? 640 : VIEW_H, floorRings: [], motes: [], onClear: null, onDeath: null, onBossMid: null, tut: null, dead: false, deadT: 0, lastJudge: null, time: 0, city: [], bossMidDone: false, muffleBase: 2400 };
  w.p.hp = RUN ? RUN.hp : 5; w.p.maxHp = RUN ? RUN.maxHp : 5;
  // equalizer city around the arena
  const M = 1400;
  for (let x = -M; x < aw + M; x += randi(46, 90)) { w.city.push({ side: 0, pos: x, wd: randi(36, 80), h: rand(60, 260), bin: randi(2, 30) }); w.city.push({ side: 2, pos: x, wd: randi(36, 80), h: rand(60, 260), bin: randi(2, 30) }); }
  for (let y = -40; y < ah + 40; y += randi(46, 90)) { w.city.push({ side: 1, pos: y, wd: randi(36, 80), h: rand(60, 260), bin: randi(2, 30) }); w.city.push({ side: 3, pos: y, wd: randi(36, 80), h: rand(60, 260), bin: randi(2, 30) }); }
  for (let i = 0; i < 46; i++) w.motes.push({ x: rand(0, aw), y: rand(0, ah), vx: rand(-14, 14), vy: rand(-22, -4), c: pick([pal.a, pal.b, pal.c]), s: rand(1.5, 4) });
  clearFX();
  return w;
}
function makePlayer(x, y) { return { x, y, vx: 0, vy: 0, r: 18, face: -Math.PI / 2, aim: -Math.PI / 2, iframe: 0, dashT: 0, dashCd: 0, dx: 0, dy: 0, atkCd: 0, atkAnim: 0, atkKind: 'good', lastCredit: -999, combo: 0, hurt: 0, after: [], moved: 0, hp: 5, maxHp: 5, dashOn: false }; }
function comboMul(p) { return 1 + Math.min(p.combo, 24) * 0.04; }

function makeEnemy(w, type, x, y, elite = false) {
  const T = ETYPES[type], d = RUN ? RUN.district : 0;
  let hp = T.hp * (T.boss ? 1 : (1 + 0.45 * d)); if (elite) hp *= (d === 0 ? 3 : 4);
  const e = { type, x, y, r: T.r * (elite ? 1.7 : 1), hp, maxHp: hp, elite, boss: !!T.boss, bc: 0, off: randi(0, 3), kx: 0, ky: 0, flash: 0, hop: null, charge: null,
    tele: false, aim: 0, move: null, root: 0, spin: 0, alive: true, pop: 0.35, arpCd: 0, trailCd: 0, slow: 0, d, wob: rand(0, 6) };
  w.enemies.push(e);
  return e;
}

// ---------- player actions ----------
function aimAngle(w) {
  const p = w.p;
  if (!IN.touch && performance.now() - IN.mouse.aimT < 1500 && IN.mouse.moved) {
    const m = screenToWorld(w, IN.mouse.x * U, IN.mouse.y * U); return Math.atan2(m.y - p.y, m.x - p.x);
  }
  let best = null, bd = 420;
  for (const e of w.enemies) { const d = dist(p, e) - e.r; if (d < bd) { bd = d; best = e; } }
  return best ? angTo(p, best) : p.face;
}
function comboAdd(w) {
  const p = w.p; p.combo++; if (RUN) RUN.maxCombo = Math.max(RUN.maxCombo, p.combo);
  if (has('horn') && p.combo % 16 === 0) airHorn(w);
}
function comboBreak(w) {
  const p = w.p; if (p.combo === 0) return;
  if (has('strings')) p.combo = Math.floor(p.combo / 2); else { if (p.combo >= 8) floatText(p.x, p.y - 64, 'COMBO LOST', '#9aa', 16); p.combo = 0; }
}
function attack(w, t) {
  const p = w.p; if (p.atkCd > 0 || w.dead) return;
  const J = judge(t); let k = J.j;
  if (k !== 'miss' && J.beat === p.lastCredit) k = 'double';
  if (k === 'perfect' || k === 'good') { p.lastCredit = J.beat; comboAdd(w); } else if (k === 'miss') comboBreak(w);
  const aim = aimAngle(w); p.aim = aim; p.face = aim; p.atkAnim = 0.16; p.atkKind = k; p.atkCd = 0.11;
  const mult = k === 'perfect' ? 1.7 : k === 'good' ? 1.1 : 0.85;
  const dmg = BASE_DMG * mult * comboMul(p) * (RUN ? RUN.dmgMul : 1);
  const R = k === 'perfect' ? 122 : k === 'good' ? 112 : 104, arc = k === 'perfect' ? 2.5 : 2.3;
  const col = k === 'perfect' ? '#ffd23d' : k === 'good' ? w.pal.a : '#8a8aa0';
  const hits = slashHit(w, p.x, p.y, aim, R, arc, dmg, k);
  FX.slashes.push({ x: p.x, y: p.y, a: aim, r: R * 0.72, arc, width: k === 'perfect' ? 18 : 12, life: 0.2, max: 0.2, color: col });
  if (k === 'perfect') { floatText(p.x, p.y - 46, 'PERFECT', '#ffd23d', 22, 0.7, -70, 'judge'); SND.sfx('perfect'); w.stop = Math.max(w.stop, 0.035); addShake(w, 4); ringFx(p.x, p.y, p.r, 70, 0.3, '#ffd23d', 4); }
  else if (k === 'good') { floatText(p.x, p.y - 46, 'GOOD', '#3dd8ff', 19, 0.7, -70, 'judge'); SND.sfx('good'); }
  else if (k === 'miss') { floatText(p.x, p.y - 46, 'HIT', '#cfd8ff', 17, 0.7, -70, 'judge'); SND.sfx('miss'); }
  w.lastJudge = { k, t: performance.now(), err: J.err };
  if (w.tut) tutEvent(w, 'attack', k, hits);
  if (has('hats')) w.echoes.push({ t: 0.1, x: p.x, y: p.y, aim, R, arc, dmg: dmg * 0.5 });
  if (has('snare') && (k === 'perfect' || k === 'good') && mod(J.beat, 4) % 2 === 1) {
    w.pbullets.push({ x: p.x, y: p.y, vx: Math.cos(aim) * 720, vy: Math.sin(aim) * 720, r: 24, dmg: BASE_DMG * 2.2 * RUN.dmgMul, life: 0.65, hit: new Set(), color: '#ffb347', kind: 'snare', a: aim });
  }
  if (has('sub') && k === 'perfect') {
    ringFx(p.x, p.y, 20, 165, 0.35, DATA.samples.sub.color, 8);
    for (const e of w.enemies) { const d = dist(p, e); if (d < 165 + e.r) { const a = angTo(p, e); damageEnemy(w, e, BASE_DMG * RUN.dmgMul, false, a, 520); } }
  }
}
function slashHit(w, x, y, aim, R, arc, dmg, k) {
  let hit = 0;
  for (const e of w.enemies) {
    if (!e.alive || e.pop > 0.2) continue;
    const d = Math.hypot(e.x - x, e.y - y);
    if (d > R + e.r) continue;
    const a = Math.atan2(e.y - y, e.x - x);
    if (d > e.r && Math.abs(angDiff(aim, a)) > arc / 2 + Math.atan2(e.r, d)) continue;
    damageEnemy(w, e, dmg, k === 'perfect', a, k === 'perfect' ? 340 : 220); hit++;
  }
  if (hit) SND.sfx('hit');
  return hit;
}
function dash(w, t) {
  const p = w.p; if (p.dashCd > 0 || w.dead || p.dashT > 0) return;
  const J = judge(t); const on = J.j !== 'miss';
  if (on && J.beat !== p.lastCredit) { p.lastCredit = J.beat; comboAdd(w); }
  const mv = moveInput(); let a = (mv.x || mv.y) ? Math.atan2(mv.y, mv.x) : p.face;
  p.dx = Math.cos(a); p.dy = Math.sin(a); p.dashT = on ? 0.16 : 0.11; p.dashOn = on;
  p.iframe = Math.max(p.iframe, on ? 0.34 : 0.16);
  p.dashCd = (on ? 0.32 : 0.7) * (has('shaker') ? 0.6 : 1);
  SND.sfx('dash', on);
  if (on) { floatText(p.x, p.y - 46, J.j === 'perfect' ? 'PERFECT DASH' : 'DASH', '#3dd8ff', 16, 0.7, -70, 'judge'); ringFx(p.x, p.y, 10, 50, 0.25, '#3dd8ff', 3); }
  if (w.tut) tutEvent(w, 'dash', on ? J.j : 'miss');
}
function airHorn(w) {
  const p = w.p; floatText(p.x, p.y - 80, 'AIR HORN!', '#fff', 30, 1.2); SND.sfx('blast');
  for (const b of w.bullets) spark(b.x, b.y, '#fff', 3, 120, 3, 0.3);
  w.bullets.length = 0; w.flash = 0.25; w.flashColor = '#ffffff'; addShake(w, 14);
  ringFx(p.x, p.y, 20, 900, 0.6, '#ffffff', 14);
  for (const e of w.enemies.slice()) damageEnemy(w, e, 8 * RUN.dmgMul, true, angTo(p, e), 300);
}
function addShake(w, s) { if (save.settings.shake) w.shake = Math.min(28, w.shake + s); }

function damageEnemy(w, e, dmg, crit, ang, knock = 200) {
  if (!e.alive) return;
  e.hp -= dmg; e.flash = 0.1;
  if (!e.boss && e.type !== 'dummy') { const k = knock * (e.elite ? 0.25 : e.type === 'tank' ? 0.4 : 1); e.kx += Math.cos(ang) * k; e.ky += Math.sin(ang) * k; }
  const n = Math.max(1, Math.round(dmg));
  floatText(e.x + rand(-10, 10), e.y - e.r - 8, String(n), crit ? '#ffd23d' : '#ffffff', crit ? 22 : 17, 0.6, -90);
  spark(e.x, e.y, crit ? '#ffd23d' : w.pal.enemy, crit ? 10 : 6, 300, 5, 0.4, 1.4, ang);
  if (e.type === 'dummy') { e.hp = e.maxHp; return; }
  if (e.boss && w.onBossMid && !w.bossMidDone && e.hp < e.maxHp * 0.5) { w.bossMidDone = true; setTimeout(() => w.onBossMid && w.onBossMid(), 50); }
  if (e.hp <= 0) killEnemy(w, e);
}
function killEnemy(w, e) {
  e.alive = false; const T = ETYPES[e.type];
  w.enemies = w.enemies.filter(x => x !== e);
  spark(e.x, e.y, w.pal.enemy, e.boss ? 80 : e.elite ? 40 : 18, e.boss ? 600 : 380, e.boss ? 9 : 6, e.boss ? 1.2 : 0.6);
  spark(e.x, e.y, '#ffffff', e.boss ? 40 : 8, 300, 4, 0.5);
  ringFx(e.x, e.y, e.r, e.r * 3 + 40, 0.45, w.pal.a, e.boss ? 14 : 6);
  SND.sfx('kill'); addShake(w, e.boss ? 26 : e.elite ? 14 : 5); w.stop = Math.max(w.stop, e.boss ? 0.3 : 0.03);
  w.killed++;
  if (RUN && !RUN.tutorial) {
    RUN.kills++; RUN.score += Math.round(T.score * comboMul(w.p));
    const n = e.boss ? T.vinyl : e.elite ? 12 : T.vinyl;
    for (let i = 0; i < n; i++) { const a = rand(0, 6.28), v = rand(80, 260); w.pickups.push({ kind: 'vinyl', x: e.x, y: e.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0 }); }
    if (!e.boss && !e.elite && Math.random() < (RUN.district === 0 ? 0.16 : 0.08) && w.p.hp < w.p.maxHp) w.pickups.push({ kind: 'heart', x: e.x, y: e.y, vx: 0, vy: 0, t: 0 });
    if (e.elite) { const tid = { tank: 't2', charger: 't4', static: 't6' }[e.type]; if (tid && !save.tapes.includes(tid)) w.pickups.push({ kind: 'tape', id: tid, x: e.x, y: e.y, vx: 0, vy: 0, t: 0 }); }
  }
  if (e.boss) {
    for (const o of w.enemies.slice()) killEnemy(w, o);
    w.bullets.length = 0; w.hazards.length = 0; w.spawns.length = 0;
    w.slow = 0.25; w.slowT = 1.4; w.flash = 0.5; w.flashColor = '#ffffff'; SND.sfx('boss');
    ringFx(e.x, e.y, 30, 1200, 1.2, '#ffffff', 20);
    w.boss = null; setTimeout(() => roomCleared(w), 1500);
  }
  if (w.tut) tutEvent(w, 'kill');
}
function hurtPlayer(w, src) {
  const p = w.p; if (p.iframe > 0 || p.dashT > 0 || w.dead || w.clear) return;
  p.iframe = 1.25 + (RUN ? RUN.mixes.filter(m => m === 'limiter').length * 0.25 : 0);
  p.hurt = 0.4; w.flash = 0.35; w.flashColor = '#ff2050'; addShake(w, 16); w.stop = Math.max(w.stop, 0.09); SND.sfx('hurt');
  spark(p.x, p.y, '#ff2050', 16, 320, 5, 0.5);
  if (has('strings')) p.combo = Math.floor(p.combo / 2); else p.combo = 0;
  if (w.tut) { floatText(p.x, p.y - 60, 'OUCH (no damage in practice)', '#ff8aa0', 15); return; }
  p.hp -= 1; floatText(p.x, p.y - 60, '-1 VOL', '#ff2050', 20);
  if (p.hp <= 0) {
    if (save.meta.second && RUN && !RUN.secondUsed) {
      RUN.secondUsed = true; p.hp = 3; p.iframe = 2.5; w.bullets.length = 0; w.flash = 0.6; w.flashColor = '#3dffb5';
      floatText(p.x, p.y - 80, 'SECOND TAKE', '#3dffb5', 28, 1.6); ringFx(p.x, p.y, 10, 600, 0.8, '#3dffb5', 12); SND.sfx('heal');
      for (const e of w.enemies) if (dist(e, p) < 220) damageEnemy(w, e, 1, false, angTo(p, e), 600);
      return;
    }
    w.dead = true; w.deadT = 0; w.slow = 0.2; w.slowT = 99; SND.setMuffle(500, 0.3);
  }
}
function healPlayer(w, n, label = '+1 VOL') {
  const p = w.p; if (p.hp >= p.maxHp) return false;
  p.hp = Math.min(p.maxHp, p.hp + n); floatText(p.x, p.y - 60, label, '#3dffb5', 20); SND.sfx('heal'); ringFx(p.x, p.y, 10, 60, 0.4, '#3dffb5', 4); return true;
}

// ---------- spawning & rooms ----------
const COST = { hush: 1, static: 2, charger: 2, tank: 4 };
function genWaves(d, roomIdx, type) {
  const pools = [['hush', 'hush', 'hush', 'static', 'static'].concat(roomIdx >= 1 ? ['tank'] : []), ['hush', 'hush', 'static', 'charger', 'charger', 'tank'], ['hush', 'static', 'static', 'charger', 'charger', 'tank']];
  const pool = pools[d];
  const mk = budget => { const list = []; let b = budget, guard = 0; while (b > 0 && guard++ < 40) { const t = pick(pool); if (COST[t] > b && b < 4) { if (b >= 1) { list.push({ type: 'hush' }); b -= 1; } continue; } if (COST[t] > b) continue; list.push({ type: t }); b -= COST[t]; } return list; };
  if (type === 'elite') { const et = DATA.districts[d].elite; if (d === 0) return [[{ type: et, elite: true }, { type: 'hush' }]]; return [[{ type: et, elite: true }].concat(mk(2 + d)), mk(4 + d * 2)]; }
  if (d === 0 && type !== 'elite') { const budget = [[2, 2], [3, 3], [3, 4], [3, 4]][Math.min(roomIdx, 3)]; return budget.map(b => { const l = []; for (let i = 0; i < b; i++) l.push({ type: (roomIdx >= 1 && i === b - 1 && b >= 3) ? (roomIdx >= 3 ? 'tank' : 'static') : (roomIdx >= 1 && i === 1 ? 'static' : 'hush') }); return l; }); }
  const nW = 3, waves = [];
  for (let i = 0; i < nW; i++) waves.push(mk(Math.round(4 + d * 2.5 + roomIdx * 0.8 + i * 1.2)));
  return waves;
}
function spawnList(w, list, beats = 2) {
  for (const s of list) {
    let x, y, g = 0; do { x = rand(70, w.aw - 70); y = rand(70, w.ah - 70); g++; } while (g < 30 && Math.hypot(x - w.p.x, y - w.p.y) < 300);
    w.spawns.push({ type: s.type, elite: !!s.elite, x, y, left: beats, total: beats });
    w.total++;
  }
}
function summon(w, type, n, near) {
  if (w.enemies.length + w.spawns.length > (w.mode === 'boss' ? 10 : 7)) return;
  for (let i = 0; i < n; i++) { const a = rand(0, 6.28), r = rand(90, 170); const x = clamp(near.x + Math.cos(a) * r, 60, w.aw - 60), y = clamp(near.y + Math.sin(a) * r, 60, w.ah - 60); w.spawns.push({ type, elite: false, x, y, left: 1, total: 1, summon: true }); }
}
function roomCleared(w) {
  if (w.clear) return; w.clear = true; w.clearT = 0; SND.sfx('clear'); SND.setMuffle(18000, 0.3);
  w.banner = w.boss === null && w.mode === 'boss' ? 'DISTRICT FREED' : 'ROOM CLEAR'; w.bannerSub = 'the city remembers'; w.bannerT = 2.2;
  for (const pk of w.pickups) pk.magnet = true;
  w.bullets.length = 0; w.hazards.length = 0;
}

// ---------- bullets / hazards ----------
function shoot(w, x, y, a, spd, r = 9, color) { w.bullets.push({ x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, r, color: color || w.pal.enemy, life: 9 }); }
function ring(w, e, n, spd, off = 0, r = 9, color) { for (let i = 0; i < n; i++) shoot(w, e.x, e.y, off + i / n * Math.PI * 2, spd, r, color); SND.sfx('shoot'); }
function spread(w, e, n, gap, spd, r = 9) { const a0 = angTo(e, w.p); for (let i = 0; i < n; i++) shoot(w, e.x, e.y, a0 + (i - (n - 1) / 2) * gap, spd, r); SND.sfx('shoot'); }
function hzCircle(w, x, y, r, left, opts = {}) { w.hazards.push(Object.assign({ kind: 'circle', x, y, r, left, total: left, dmg: 1, fired: false, linger: 0.25 }, opts)); }
function hzLine(w, x1, y1, x2, y2, wid, left, opts = {}) { w.hazards.push(Object.assign({ kind: 'line', x1, y1, x2, y2, wid, left, total: left, dmg: 1, fired: false, linger: 0.25 }, opts)); }
function fireHazard(w, h) {
  h.fired = true; const p = w.p;
  if (h.harmless) return;
  let hit = false;
  if (h.kind === 'circle') { hit = Math.hypot(p.x - h.x, p.y - h.y) < h.r + p.r * 0.4; ringFx(h.x, h.y, h.r * 0.3, h.r * 1.15, 0.4, h.color || w.pal.enemy, 10); spark(h.x, h.y, h.color || w.pal.enemy, 16, h.r * 3, 6, 0.5); SND.sfx('slam'); addShake(w, 7); }
  else { hit = segDist(p.x, p.y, h.x1, h.y1, h.x2, h.y2) < h.wid / 2 + p.r * 0.4; addShake(w, 6); SND.sfx('shock'); }
  if (hit) hurtPlayer(w, h);
  if (h.onFire) h.onFire(w, h);
}

// ---------- beat logic ----------
function onBeat(w, b) {
  const p = w.p, bib = mod(b, 4);
  if (bib === 0) w.floorRings.push({ t: 0 });
  if (w.dead || w.clear) { return; }
  if (p.combo > 0 && b - p.lastCredit > 8) { p.combo = 0; }
  // sample powers
  if (RUN && !w.tut) {
    if (has('808') && bib === 0) {
      ringFx(p.x, p.y, 20, 175, 0.4, DATA.samples['808'].color, 9); addShake(w, 3);
      for (const e of w.enemies) if (dist(p, e) < 175 + e.r) damageEnemy(w, e, 3 * RUN.dmgMul, false, angTo(p, e), 420);
    }
    if (has('clap') && bib % 2 === 1) {
      let n = 0; w.bullets = w.bullets.filter(bl => { if (Math.hypot(bl.x - p.x, bl.y - p.y) < 160) { spark(bl.x, bl.y, '#ffd23d', 3, 120, 3, 0.3); n++; return false; } return true; });
      ringFx(p.x, p.y, 30, 160, 0.25, hexA('#ffd23d', n ? 0.9 : 0.35), n ? 5 : 2);
    }
    if (has('vox') && bib === 2) {
      let best = null, bd = 520; for (const e of w.enemies) { const d = dist(p, e); if (d < bd && e.pop <= 0) { bd = d; best = e; } }
      if (best) { FX.slashes.push({ x: best.x, y: best.y, a: angTo(p, best), r: best.r + 26, arc: 3.6, width: 10, life: 0.25, max: 0.25, color: DATA.samples.vox.color });
        for (let i = 0; i < 8; i++) { const t = i / 8; FX.parts.push({ x: lerp(p.x, best.x, t), y: lerp(p.y, best.y, t), vx: 0, vy: 0, life: 0.3, max: 0.3, size: 14 - i, color: DATA.samples.vox.color }); }
        damageEnemy(w, best, 5 * RUN.dmgMul, true, angTo(p, best), 260); }
    }
    if (has('rhodes') && mod(b, 16) === 0) healPlayer(w, 1, '+1 VOL (Rhodes)');
  }
  // spawns
  for (const s of w.spawns) { s.left--; if (s.left <= 0) { const e = makeEnemy(w, s.type, s.x, s.y, s.elite); if (e.boss) setupBoss(w, e); spark(s.x, s.y, w.pal.enemy, 14, 240, 5, 0.5); ringFx(s.x, s.y, 50, 10, 0.25, w.pal.enemy, 4); } }
  w.spawns = w.spawns.filter(s => s.left > 0);
  // waves
  if (w.mode !== 'boss' && !w.tut && w.enemies.length === 0 && w.spawns.length === 0) {
    if (w.waveIdx < w.waves.length) { spawnList(w, w.waves[w.waveIdx++], w.waveIdx === 1 ? 3 : 2); }
    else if (w.waveIdx >= w.waves.length && w.waves.length) roomCleared(w);
  }
  // enemies
  for (const e of w.enemies.slice()) { e.bc++; if (e.pop > 0) continue; BEH[e.type] && BEH[e.type].beat(w, e, b); }
  // hazards
  for (const h of w.hazards) { if (!h.fired) { h.left--; if (h.left <= 0) fireHazard(w, h); } }
  if (w.tut) tutBeat(w, b);
}

// ---------- enemy behaviours ----------
const BEH = {
  dummy: { beat() {}, update() {} },
  hush: {
    beat(w, e) { if (e.d === 0 && mod(e.bc, 2) === 1) return; const a = angTo(e, w.p) + rand(-0.25, 0.25), d = e.d === 0 ? 40 : 56 + e.d * 12; e.hop = { fx: e.x, fy: e.y, tx: e.x + Math.cos(a) * d, ty: e.y + Math.sin(a) * d, t: 0, dur: 0.17 }; },
    update(w, e, dt) { if (e.hop) { e.hop.t += dt; const t = Math.min(1, e.hop.t / e.hop.dur), k = easeOut(t); e.x = lerp(e.hop.fx, e.hop.tx, k); e.y = lerp(e.hop.fy, e.hop.ty, k); if (t >= 1) e.hop = null; } }
  },
  static: {
    beat(w, e) {
      const c = mod(e.bc + e.off, 4), d = e.d;
      if (e.elite) {
        if (c === 1) { spread(w, e, 3, 0.2, 230); }
        if (c === 2) { e.tele = true; }
        if (c === 3) { e.tele = false; ring(w, e, 18, 170, e.spin += 0.17, 10); }
        if (c === 0) { const a = rand(0, 6.28); e.move = { x: clamp(w.p.x + Math.cos(a) * 340, 80, w.aw - 80), y: clamp(w.p.y + Math.sin(a) * 340, 80, w.ah - 80) }; if (mod(e.bc, 8) === 0) summon(w, 'hush', 2, e); }
        return;
      }
      if (c === 0) { const a = angTo(w.p, e) + rand(-0.9, 0.9), r = rand(260, 380); e.move = { x: clamp(w.p.x + Math.cos(a) * r, 60, w.aw - 60), y: clamp(w.p.y + Math.sin(a) * r, 60, w.ah - 60) }; }
      if (c === 2) { e.tele = true; e.aim = angTo(e, w.p); }
      if (c === 3) { e.tele = false; const n = d === 0 ? 3 : 5; for (let i = 0; i < n; i++) shoot(w, e.x, e.y, e.aim + (i - (n - 1) / 2) * 0.24, d === 0 ? 165 : 200 + d * 25); SND.sfx('shoot'); if (d === 2) ring(w, e, 8, 140, rand(0, 1), 8); }
    },
    update(w, e, dt) { if (e.move) { const a = Math.atan2(e.move.y - e.y, e.move.x - e.x), dd = Math.hypot(e.move.y - e.y, e.move.x - e.x); const s = Math.min(dd, (e.elite ? 90 : 130) * dt); e.x += Math.cos(a) * s; e.y += Math.sin(a) * s; } if (e.tele && !e.elite) e.aim = lerpAngle(e.aim, angTo(e, w.p), dt * 2); }
  },
  charger: {
    beat(w, e) {
      const c = mod(e.bc + e.off, e.elite ? 2 : 4);
      const teleBeat = e.elite ? 0 : 2, goBeat = e.elite ? 1 : 3;
      if (c === teleBeat) { e.aim = angTo(e, w.p); e.tele = true; const L = e.elite ? 560 : 500; hzLine(w, e.x, e.y, e.x + Math.cos(e.aim) * L, e.y + Math.sin(e.aim) * L, e.r * 2, 1, { harmless: true, color: w.pal.enemy, linger: 0 }); }
      else if (c === goBeat && e.tele) { e.tele = false; const L = e.elite ? 560 : 500; e.charge = { fx: e.x, fy: e.y, tx: e.x + Math.cos(e.aim) * L, ty: e.y + Math.sin(e.aim) * L, t: 0, dur: 0.3 }; SND.sfx('dash'); }
      else if (!e.elite && c === 0) { e.move = { x: e.x + rand(-60, 60), y: e.y + rand(-60, 60) }; }
    },
    update(w, e, dt) {
      if (e.charge) { e.charge.t += dt; const t = Math.min(1, e.charge.t / e.charge.dur); e.x = lerp(e.charge.fx, e.charge.tx, easeOut(t)); e.y = lerp(e.charge.fy, e.charge.ty, easeOut(t));
        if (Math.random() < 0.6) spark(e.x, e.y, w.pal.enemy, 1, 60, 6, 0.3);
        const hitWall = e.x < e.r || e.y < e.r || e.x > w.aw - e.r || e.y > w.ah - e.r;
        if (t >= 1 || hitWall) { e.charge = null; if (hitWall) { addShake(w, 4); spark(e.x, e.y, '#fff', 8, 200, 4, 0.3); } if (e.elite) ring(w, e, 10, 160, rand(0, 1)); } }
      else if (!e.tele) { const a = angTo(e, w.p); e.x += Math.cos(a) * 40 * dt; e.y += Math.sin(a) * 40 * dt; }
    }
  },
  tank: {
    beat(w, e) {
      const c = mod(e.bc + e.off, 4);
      if (c === 2) { e.root = 2; const R = e.elite ? 190 : 150; hzCircle(w, e.x, e.y, R, 2, { color: w.pal.enemy, onFire: e.elite ? (w2) => ring(w2, e, 12, 150, rand(0, 1)) : null }); }
      if (e.elite && mod(e.bc, 8) === 5) summon(w, 'hush', 2, e);
    },
    update(w, e, dt) { if (e.root > 0) return; const a = angTo(e, w.p), s = (e.elite ? 45 : 58) * dt; e.x += Math.cos(a) * s; e.y += Math.sin(a) * s; }
  },
  gatekeeper: {
    beat(w, e) {
      const b = e.bc - 2; if (b < 0) return; const c = mod(b, 16), p2 = e.hp < e.maxHp * 0.5;
      if (c <= 5) { e.spin += 0.24 * (p2 && c % 2 ? -1.6 : 1); ring(w, e, p2 ? 10 : 8, p2 ? 165 : 140, e.spin, 10); }
      if (c === 6 || c === 7 || (p2 && c === 8)) hzCircle(w, w.p.x + w.p.vx * 0.3, w.p.y + w.p.vy * 0.3, 100, 2, { color: w.pal.enemy });
      if (c === 10) summon(w, 'hush', p2 ? 2 : 1, e);
      if (c >= 12 && c <= 14) spread(w, e, p2 ? 5 : 3, 0.22, 200, 11);
      if (c === 0) e.move = { x: rand(w.aw * 0.25, w.aw * 0.75), y: rand(w.ah * 0.22, w.ah * 0.5) };
    },
    update(w, e, dt) { e.spinVis = (e.spinVis || 0) + dt * 0.8; if (e.move) { e.x = lerp(e.x, e.move.x, dt * 0.8); e.y = lerp(e.y, e.move.y, dt * 0.8); } }
  },
  siren: {
    beat(w, e) {
      const b = e.bc - 2; if (b < 0) return; const c = mod(b, 16), p2 = e.hp < e.maxHp * 0.5;
      if (c === 0) { let x, y, g = 0; do { x = rand(120, w.aw - 120); y = rand(120, w.ah - 120); } while (g++ < 30 && Math.hypot(x - w.p.x, y - w.p.y) < 340); e.tp = { x, y }; hzCircle(w, x, y, e.r + 20, 1, { harmless: true, color: '#ffffff', linger: 0 }); }
      if (c === 1 && e.tp) { spark(e.x, e.y, w.pal.a, 30, 300, 6, 0.5); e.x = e.tp.x; e.y = e.tp.y; e.tp = null; spark(e.x, e.y, '#fff', 30, 300, 6, 0.5); ringFx(e.x, e.y, 10, 140, 0.4, w.pal.a, 8); }
      if (c >= 2 && c <= 4) spread(w, e, p2 ? 7 : 5, 0.17, p2 ? 270 : 245, 10);
      if (c === 6) { const a0 = angTo(e, w.p), offs = p2 ? [-0.6, -0.3, 0, 0.3, 0.6] : [-0.38, 0, 0.38]; for (const o of offs) hzLine(w, e.x, e.y, e.x + Math.cos(a0 + o) * 2000, e.y + Math.sin(a0 + o) * 2000, 42, 2, { color: w.pal.a }); }
      if (c >= 9 && c <= 11) ring(w, e, 16, 165, c * 0.2 + (p2 ? e.bc * 0.05 : 0), 9, w.pal.b);
      if (c === 12) summon(w, 'charger', p2 ? 2 : 1, e);
      if (c === 13) { const x = w.p.x, y = w.p.y; hzLine(w, -50, y, w.aw + 50, y, 44, 2, { color: w.pal.a }); hzLine(w, x, -50, x, w.ah + 50, 44, 2, { color: w.pal.a }); }
    },
    update(w, e, dt) { e.hover = (e.hover || 0) + dt; }
  },
  conductor: {
    beat(w, e) {
      const b = e.bc - 2; if (b < 0) return; const c = mod(b, 16), f = e.hp / e.maxHp, ph = f > 0.66 ? 0 : f > 0.33 ? 1 : 2;
      const staff = (vertical) => { const n = 6, gap = randi(1, n - 2); for (let i = 0; i < n; i++) { if (i === gap) continue; if (vertical) { const x = (i + 0.5) / n * w.aw; hzLine(w, x, -40, x, w.ah + 40, 50, 2, { color: w.pal.b }); } else { const y = (i + 0.5) / n * w.ah; hzLine(w, -40, y, w.aw + 40, y, 50, 2, { color: w.pal.b }); } } };
      if (c === 0) staff(false);
      if (ph >= 1 && c === 8) staff(true);
      if (c >= 3 && c <= 5) spread(w, e, ph === 2 ? 5 : 3, 0.2, 240, 10);
      if (c === 6 || (ph >= 1 && c === 7)) hzCircle(w, w.p.x, w.p.y, 105, 2, { color: w.pal.a });
      if (c >= 10 && c <= 13) { e.spin += 0.3; ring(w, e, ph === 2 ? 16 : 12, 165 + ph * 15, e.spin, 9, w.pal.c); }
      if (ph >= 1 && c === 12) { if (ph === 1) summon(w, 'static', 2, e); else { summon(w, 'static', 1, e); summon(w, 'hush', 2, e); } }
      if (c === 15) { let x, y, g = 0; do { x = rand(140, w.aw - 140); y = rand(120, w.ah * 0.6); } while (g++ < 30 && Math.hypot(x - w.p.x, y - w.p.y) < 300); e.tp = { x, y }; }
      if (c === 0 && e.tp) { spark(e.x, e.y, w.pal.c, 30, 300, 6, 0.5); e.x = e.tp.x; e.y = e.tp.y; e.tp = null; ringFx(e.x, e.y, 10, 150, 0.4, w.pal.c, 8); }
    },
    update(w, e, dt) { e.hover = (e.hover || 0) + dt; }
  },
};
function lerpAngle(a, b, t) { return a + angDiff(a, b) * clamp(t, 0, 1); }
function setupBoss(w, e) { w.boss = e; e.spin = 0; SND.sfx('boss'); addShake(w, 12); }

// ---------- per-frame update ----------
function screenToWorld(w, sx, sy) { const cs = H / (w.viewH || VIEW_H); return { x: (sx - W / 2) / cs + w.cam.x, y: (sy - H / 2) / cs + w.cam.y }; }
function updateWorld(w, dt) {
  w.time += dt;
  const acts = IN.actions.splice(0);
  for (const a of acts) { if (w.dead || w.clear) continue; const t = SND.timeAtPerf(a.t); if (a.type === 'attack') attack(w, t); else dash(w, t); }
  const cb = Math.floor(SND.beat()); if (cb - w.lastBeat > 6) w.lastBeat = cb - 1;
  while (w.lastBeat < cb) { w.lastBeat++; onBeat(w, w.lastBeat); }
  if (w.slowT > 0) { w.slowT -= dt; if (w.slowT <= 0) w.slow = 1; }
  if (w.dead) { w.deadT += dt; if (w.deadT > 1.8 && w.onDeath) { const cb2 = w.onDeath; w.onDeath = null; cb2(); } }
  if (w.clear) { w.clearT += dt; if (w.clearT > 1.7 && w.onClear) { const cb2 = w.onClear; w.onClear = null; cb2(); } }
  w.bannerT -= dt; w.tickerT -= dt; w.flash = Math.max(0, w.flash - dt * 1.6);
  if (w.stop > 0) { w.stop -= dt; updateFX(dt * 0.15); return; }
  const sdt = dt * w.slow, p = w.p;
  // player
  const mv = w.dead ? { x: 0, y: 0 } : moveInput();
  const speed = 300 * (has('shaker') ? 1.15 : 1);
  if (p.dashT > 0) {
    p.dashT -= sdt; const ds = (p.dashOn ? 1150 : 900);
    p.x += p.dx * ds * sdt; p.y += p.dy * ds * sdt; p.vx = p.dx * speed; p.vy = p.dy * speed;
    p.after.push({ x: p.x, y: p.y, life: 0.25 });
    if (has('reese')) w.trails.push({ x: p.x, y: p.y, life: 1.4 });
  } else {
    const k = 1 - Math.exp(-sdt * 16); p.vx = lerp(p.vx, mv.x * speed, k); p.vy = lerp(p.vy, mv.y * speed, k);
    p.x += p.vx * sdt; p.y += p.vy * sdt;
  }
  if (mv.x || mv.y) { p.face = Math.atan2(mv.y, mv.x); p.moved += Math.hypot(p.vx, p.vy) * sdt; }
  p.x = clamp(p.x, p.r, w.aw - p.r); p.y = clamp(p.y, p.r, w.ah - p.r);
  p.iframe -= sdt; p.dashCd -= dt; p.atkCd -= dt; p.atkAnim -= dt; p.hurt -= dt;
  for (const a of p.after) a.life -= sdt; p.after = p.after.filter(a => a.life > 0);
  // echoes (hi-hat)
  for (const ec of w.echoes) { ec.t -= sdt; if (ec.t <= 0) { slashHit(w, p.x, p.y, ec.aim, ec.R * 0.9, ec.arc, ec.dmg, 'echo'); FX.slashes.push({ x: p.x, y: p.y, a: ec.aim + 0.25, r: ec.R * 0.62, arc: ec.arc * 0.8, width: 7, life: 0.14, max: 0.14, color: DATA.samples.hats.color }); } }
  w.echoes = w.echoes.filter(ec => ec.t > 0);
  // arp orbit
  if (has('arp')) {
    w.orbAng += sdt * 3.4; const n = Math.min(6, 3 + Math.floor(p.combo / 8));
    for (let i = 0; i < n; i++) { const a = w.orbAng + i / n * 6.283, ox = p.x + Math.cos(a) * 78, oy = p.y + Math.sin(a) * 78;
      for (const e of w.enemies) if (e.arpCd <= 0 && Math.hypot(e.x - ox, e.y - oy) < e.r + 12) { e.arpCd = 0.35; damageEnemy(w, e, 1.4 * RUN.dmgMul, false, a, 120); } }
  }
  // trails (reese)
  for (const t of w.trails) { t.life -= sdt; for (const e of w.enemies) if (e.trailCd <= 0 && Math.hypot(e.x - t.x, e.y - t.y) < e.r + 22) { e.trailCd = 0.3; damageEnemy(w, e, 1.5 * RUN.dmgMul, false, 0, 0); } }
  w.trails = w.trails.filter(t => t.life > 0);
  // enemies
  for (const e of w.enemies.slice()) {
    if (e.pop > 0) { e.pop -= sdt; continue; }
    e.flash -= dt; e.arpCd -= sdt; e.trailCd -= sdt;
    if (e.root > 0) e.root -= sdt * (SND.bpm() / 60);
    const B = BEH[e.type]; B && B.update(w, e, sdt);
    e.x += e.kx * sdt; e.y += e.ky * sdt; e.kx *= Math.exp(-sdt * 9); e.ky *= Math.exp(-sdt * 9);
    e.x = clamp(e.x, e.r, w.aw - e.r); e.y = clamp(e.y, e.r, w.ah - e.r);
    if (e.type !== 'dummy' && Math.hypot(e.x - p.x, e.y - p.y) < e.r + p.r - 9) hurtPlayer(w, e);
  }
  // separation
  for (let i = 0; i < w.enemies.length; i++) for (let j = i + 1; j < w.enemies.length; j++) { const a = w.enemies[i], b = w.enemies[j]; const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, m = a.r + b.r; if (d < m) { const push = (m - d) / 2; if (!a.boss) { a.x -= dx / d * push; a.y -= dy / d * push; } if (!b.boss) { b.x += dx / d * push; b.y += dy / d * push; } } }
  // bullets
  for (const b of w.bullets) { b.x += b.vx * sdt; b.y += b.vy * sdt; b.life -= sdt;
    if (Math.hypot(b.x - p.x, b.y - p.y) < b.r + p.r * 0.55) { if (p.iframe <= 0 && p.dashT <= 0 && !w.dead) { hurtPlayer(w, b); b.life = 0; } } }
  w.bullets = w.bullets.filter(b => b.life > 0 && b.x > -40 && b.y > -40 && b.x < w.aw + 40 && b.y < w.ah + 40);
  for (const b of w.pbullets) { b.x += b.vx * sdt; b.y += b.vy * sdt; b.life -= sdt; spark(b.x, b.y, b.color, 1, 40, 5, 0.25);
    for (const e of w.enemies) if (!b.hit.has(e) && Math.hypot(e.x - b.x, e.y - b.y) < e.r + b.r) { b.hit.add(e); damageEnemy(w, e, b.dmg, true, Math.atan2(b.vy, b.vx), 300); } }
  w.pbullets = w.pbullets.filter(b => b.life > 0);
  // hazards
  for (const h of w.hazards) if (h.fired) h.linger -= sdt; w.hazards = w.hazards.filter(h => !h.fired || h.linger > 0);
  // pickups
  for (const pk of w.pickups) {
    pk.t += sdt; const d = Math.hypot(pk.x - p.x, pk.y - p.y);
    if (pk.magnet || (pk.t > 0.5 && d < (pk.kind === 'vinyl' ? 170 : 60))) { const a = Math.atan2(p.y - pk.y, p.x - pk.x), s = 700 + pk.t * 200; pk.vx = Math.cos(a) * s; pk.vy = Math.sin(a) * s; }
    else { pk.vx *= Math.exp(-sdt * 4); pk.vy *= Math.exp(-sdt * 4); }
    pk.x += pk.vx * sdt; pk.y += pk.vy * sdt; pk.x = clamp(pk.x, 10, w.aw - 10); pk.y = clamp(pk.y, 10, w.ah - 10);
    if (d < p.r + 14 && (pk.t > 0.25 || pk.magnet)) { pk.got = true; collect(w, pk); }
  }
  w.pickups = w.pickups.filter(pk => !pk.got);
  // camera
  const VH = w.viewH || VIEW_H, cs = H / VH, vw = W / cs, vh = VH, mg = 90;
  let tx = p.x + p.vx * 0.12, ty = p.y + p.vy * 0.12;
  if (w.boss) { tx = lerp(tx, w.boss.x, 0.4); ty = lerp(ty, w.boss.y, 0.45); }
  tx = vw > w.aw + mg * 2 ? w.aw / 2 : clamp(tx, vw / 2 - mg, w.aw - vw / 2 + mg);
  ty = vh > w.ah + mg * 2 ? w.ah / 2 : clamp(ty, vh / 2 - mg, w.ah - vh / 2 + mg);
  w.cam.x = lerp(w.cam.x, tx, 1 - Math.exp(-dt * 8)); w.cam.y = lerp(w.cam.y, ty, 1 - Math.exp(-dt * 8));
  w.shake = Math.max(0, w.shake - dt * 60);
  for (const fr of w.floorRings) fr.t += dt * 0.9; w.floorRings = w.floorRings.filter(fr => fr.t < 1);
  for (const m of w.motes) { m.x += m.vx * dt; m.y += m.vy * dt; if (m.y < -10) { m.y = w.ah + 10; m.x = rand(0, w.aw); } if (m.x < -10) m.x = w.aw + 10; if (m.x > w.aw + 10) m.x = -10; }
  // muffle opens as the room is freed
  if (w.mode === 'combat' && !w.clear && !w.dead && w.total > 0) { const pr = clamp(w.killed / Math.max(1, w.total + (w.waves.length - w.waveIdx) * 4), 0, 1); SND.setMuffle(w.muffleBase + 15000 * pr * pr, 0.5); }
  updateFX(sdt);
}
function collect(w, pk) {
  if (pk.kind === 'vinyl') { if (RUN) RUN.vinyl += 1 + save.meta.magnet * 0.3; if (Math.random() < 0.35) SND.sfx('pickup'); spark(w.p.x, w.p.y, '#ffd23d', 2, 100, 3, 0.25); }
  else if (pk.kind === 'heart') { healPlayer(w, 1); }
  else if (pk.kind === 'tape') { unlockTape(pk.id); RUN.pendingTapes.push(pk.id); SND.sfx('tape'); const T = DATA.tapes.find(t => t.id === pk.id); floatText(w.p.x, w.p.y - 70, 'TAPE FOUND: ' + T.title, '#ffd23d', 18, 2); }
}

// ---------- rendering ----------
const SPR = {};
function glowSprite(color, r) {
  const key = color + r; if (SPR[key]) return SPR[key];
  const s = Math.ceil(r * 4), c = document.createElement('canvas'); c.width = c.height = s; const g = c.getContext('2d');
  const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.22, '#ffffff'); gr.addColorStop(0.3, color); gr.addColorStop(0.55, hexA(color, 0.35)); gr.addColorStop(1, hexA(color, 0));
  g.fillStyle = gr; g.fillRect(0, 0, s, s); SPR[key] = c; return c;
}
function softSprite(color) {
  const key = 'soft' + color; if (SPR[key]) return SPR[key];
  const s = 64, c = document.createElement('canvas'); c.width = c.height = s; const g = c.getContext('2d');
  const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); gr.addColorStop(0, hexA(color, 0.55)); gr.addColorStop(0.45, hexA(color, 0.22)); gr.addColorStop(1, hexA(color, 0));
  g.fillStyle = gr; g.fillRect(0, 0, s, s); SPR[key] = c; return c;
}
function drawWorld(w) {
  const pal = w.pal, cs = H / (w.viewH || VIEW_H), bp = beatPulse(), f = SND.freq, beat = SND.beat();
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = pal.bg; ctx.fillRect(0, 0, W, H);
  const sx = (Math.random() - 0.5) * w.shake, sy = (Math.random() - 0.5) * w.shake;
  ctx.setTransform(cs, 0, 0, cs, W / 2 - (w.cam.x + sx) * cs, H / 2 - (w.cam.y + sy) * cs);
  // city equalizer around the arena
  for (const b of w.city) {
    const lvl = f ? f[b.bin] / 255 : 0.2, hgt = b.h * 0.6 + lvl * 240, col = pal.city[b.bin % 3];
    let x, y, ww, hh;
    if (b.side === 0) { x = b.pos; y = -30 - hgt; ww = b.wd; hh = hgt; }
    else if (b.side === 2) { x = b.pos; y = w.ah + 30; ww = b.wd; hh = hgt; }
    else if (b.side === 1) { x = w.aw + 30; y = b.pos; ww = hgt; hh = b.wd; }
    else { x = -30 - hgt; y = b.pos; ww = hgt; hh = b.wd; }
    ctx.fillStyle = '#07030f'; ctx.fillRect(x, y, ww, hh);
    ctx.fillStyle = hexA(col, 0.25 + lvl * 0.6);
    if (b.side === 0) ctx.fillRect(x, y, ww, 4); else if (b.side === 2) ctx.fillRect(x, y + hh - 4, ww, 4); else if (b.side === 1) ctx.fillRect(x + ww - 4, y, 4, hh); else ctx.fillRect(x, y, 4, hh);
    ctx.fillStyle = hexA(col, 0.12 + lvl * 0.35);
    if (b.side % 2 === 0) { for (let yy = 12; yy < hh - 8; yy += 18) ctx.fillRect(x + 8, y + yy, ww - 16, 5); } else { for (let xx = 12; xx < ww - 8; xx += 18) ctx.fillRect(x + xx, y + 8, 5, hh - 16); }
  }
  // floor
  ctx.fillStyle = pal.floor; ctx.fillRect(0, 0, w.aw, w.ah);
  const T = 80, bi = Math.floor(beat);
  ctx.fillStyle = hexA(pal.grid, 0.05 + bp * 0.07);
  for (let i = 0; i * T < w.aw; i++) for (let j = 0; j * T < w.ah; j++) if ((i + j + bi) % 4 === 0 && ((i * 7 + j * 3) % 5) < 2) ctx.fillRect(i * T + 2, j * T + 2, T - 4, T - 4);
  ctx.strokeStyle = hexA(pal.grid, 0.13 + bp * 0.22); ctx.lineWidth = 1.5; ctx.beginPath();
  for (let x = T; x < w.aw; x += T) { ctx.moveTo(x, 0); ctx.lineTo(x, w.ah); } for (let y = T; y < w.ah; y += T) { ctx.moveTo(0, y); ctx.lineTo(w.aw, y); } ctx.stroke();
  // floor light, downbeat waves, motes
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  const lg = ctx.createRadialGradient(w.aw / 2, w.ah / 2, 0, w.aw / 2, w.ah / 2, Math.max(w.aw, w.ah) * 0.6); lg.addColorStop(0, hexA(pal.b, 0.10 + bp * 0.05)); lg.addColorStop(1, hexA(pal.b, 0)); ctx.fillStyle = lg; ctx.fillRect(0, 0, w.aw, w.ah);
  ctx.globalAlpha = 0.1; ctx.drawImage(glowSprite(pal.a, 40), w.p.x - 160, w.p.y - 160, 320, 320); ctx.globalAlpha = 1;
  for (const fr of w.floorRings) { ctx.strokeStyle = hexA(pal.grid, 0.28 * (1 - fr.t)); ctx.lineWidth = 10 * (1 - fr.t) + 2; ctx.beginPath(); ctx.arc(w.aw / 2, w.ah / 2, 40 + fr.t * Math.max(w.aw, w.ah) * 0.75, 0, 7); ctx.stroke(); }
  for (const m of w.motes) { ctx.fillStyle = hexA(m.c, 0.35 + bp * 0.4); const s = m.s * (1 + bp * 0.8); ctx.fillRect(m.x - s / 2, m.y - s / 2, s, s); }
  ctx.restore();
  // Quietus emblem fades as the room is freed
  const free = w.clear ? 1 : w.total ? clamp(w.killed / (w.total + (w.waves.length - w.waveIdx) * 4), 0, 1) : 0;
  ctx.save(); ctx.translate(w.aw / 2, w.ah / 2); ctx.globalAlpha = 0.16 * (1 - free) + 0.02; ctx.strokeStyle = pal.enemy; ctx.lineWidth = 10;
  ctx.beginPath(); ctx.arc(0, 0, 150, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-106, -106); ctx.lineTo(106, 106); ctx.stroke();
  ctx.fillStyle = pal.enemy; ctx.fillRect(-60, -30, 36, 60); ctx.beginPath(); ctx.moveTo(-24, -30); ctx.lineTo(30, -75); ctx.lineTo(30, 75); ctx.lineTo(-24, 30); ctx.fill();
  ctx.restore(); ctx.globalAlpha = 1;
  // hazards
  for (const h of w.hazards) drawHazard(w, h, beat);
  // trails
  if (w.trails.length) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; for (const t of w.trails) { ctx.globalAlpha = clamp(t.life / 1.4, 0, 1) * 0.55; ctx.drawImage(glowSprite(DATA.samples.reese.color, 14), t.x - 28, t.y - 28, 56, 56); } ctx.restore(); }
  // pickups
  for (const pk of w.pickups) {
    if (pk.kind === 'vinyl') { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(glowSprite('#ffd23d', 5), pk.x - 10, pk.y - 10, 20, 20); ctx.restore(); }
    else if (pk.kind === 'heart') { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(glowSprite('#3dffb5', 10), pk.x - 20, pk.y - 20, 40, 40); ctx.restore(); ctx.fillStyle = '#3dffb5'; ctx.fillRect(pk.x - 3, pk.y - 9, 6, 18); ctx.fillRect(pk.x - 9, pk.y - 3, 18, 6); }
    else if (pk.kind === 'tape') { const bob = Math.sin(w.time * 4) * 4; ctx.save(); ctx.translate(pk.x, pk.y + bob); ctx.shadowColor = '#ffd23d'; ctx.shadowBlur = 20; ctx.fillStyle = '#1a1208'; ctx.strokeStyle = '#ffd23d'; ctx.lineWidth = 3; rr(ctx, -26, -17, 52, 34, 5); ctx.fill(); ctx.stroke(); ctx.shadowBlur = 0; ctx.beginPath(); ctx.arc(-11, 0, 6, 0, 7); ctx.arc(11, 0, 6, 0, 7); ctx.stroke(); ctx.restore(); }
  }
  // spawn telegraphs
  for (const s of w.spawns) { const pr = clamp((s.total - s.left + frac(beat)) / s.total, 0, 1); ctx.strokeStyle = hexA(pal.enemy, 0.4 + pr * 0.6); ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(s.x, s.y, 60 - pr * 40, 0, 7); ctx.stroke(); ctx.fillStyle = hexA(pal.enemy, 0.15 + pr * 0.3); ctx.beginPath(); ctx.arc(s.x, s.y, 18 * pr + 4, 0, 7); ctx.fill(); }
  // enemies
  for (const e of w.enemies) drawEnemy(w, e, beat);
  // arp orbs
  if (has('arp') && !w.dead) { const p = w.p, n = Math.min(6, 3 + Math.floor(p.combo / 8)); ctx.save(); ctx.globalCompositeOperation = 'lighter'; for (let i = 0; i < n; i++) { const a = w.orbAng + i / n * 6.283; ctx.drawImage(glowSprite(DATA.samples.arp.color, 8), p.x + Math.cos(a) * 78 - 16, p.y + Math.sin(a) * 78 - 16, 32, 32); } ctx.restore(); }
  drawPlayer(w, beat);
  // bullets
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (const b of w.bullets) { const s = b.r * 3.2; ctx.drawImage(glowSprite(b.color, 8), b.x - s / 2, b.y - s / 2, s, s); }
  for (const b of w.pbullets) { ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.a); ctx.globalAlpha = clamp(b.life * 3, 0, 1); ctx.strokeStyle = b.color; ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(-14, 0, b.r, -1.1, 1.1); ctx.stroke(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.stroke(); ctx.restore(); }
  ctx.restore();
  drawFX(ctx);
  // walls
  ctx.save(); ctx.strokeStyle = pal.wall; ctx.lineWidth = 6 + bp * 3; ctx.shadowColor = pal.wall; ctx.shadowBlur = 0; ctx.strokeRect(-3, -3, w.aw + 6, w.ah + 6);
  ctx.strokeStyle = hexA(pal.wall, 0.35); ctx.lineWidth = 2; ctx.strokeRect(-14, -14, w.aw + 28, w.ah + 28);
  ctx.fillStyle = pal.wall; for (const [cx, cy] of [[0, 0], [w.aw, 0], [0, w.ah], [w.aw, w.ah]]) ctx.fillRect(cx - 12, cy - 12, 24, 24);
  ctx.restore();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}
function drawHazard(w, h, beat) {
  const pr = h.fired ? 1 : clamp((h.total - h.left + frac(beat)) / h.total, 0, 1), col = h.color || w.pal.enemy;
  ctx.save();
  if (h.kind === 'circle') {
    if (h.fired) { ctx.globalAlpha = clamp(h.linger / 0.25, 0, 1); ctx.fillStyle = hexA(col, 0.3); ctx.beginPath(); ctx.arc(h.x, h.y, h.r, 0, 7); ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.stroke(); }
    else { ctx.strokeStyle = hexA(col, h.harmless ? 0.5 : 0.85); ctx.lineWidth = 3; ctx.setLineDash(h.harmless ? [8, 8] : []); ctx.beginPath(); ctx.arc(h.x, h.y, h.r, 0, 7); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = hexA(col, h.harmless ? 0.08 : 0.12 + pr * 0.22); ctx.beginPath(); ctx.arc(h.x, h.y, h.r * pr, 0, 7); ctx.fill();
      if (pr > 0.8 && !h.harmless) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(h.x, h.y, h.r * pr, 0, 7); ctx.stroke(); } }
  } else {
    const a = Math.atan2(h.y2 - h.y1, h.x2 - h.x1), L = Math.hypot(h.x2 - h.x1, h.y2 - h.y1);
    ctx.translate(h.x1, h.y1); ctx.rotate(a);
    if (h.fired) { ctx.globalAlpha = clamp(h.linger / 0.25, 0, 1); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = col; ctx.fillRect(0, -h.wid / 2, L, h.wid); ctx.fillStyle = '#fff'; ctx.fillRect(0, -h.wid / 5, L, h.wid / 2.5); }
    else { ctx.fillStyle = hexA(col, h.harmless ? 0.1 : 0.08 + pr * 0.2); ctx.fillRect(0, -h.wid / 2 * pr, L, h.wid * pr); ctx.strokeStyle = hexA(col, h.harmless ? 0.45 : 0.8); ctx.lineWidth = 2; ctx.setLineDash(h.harmless ? [10, 10] : []); ctx.strokeRect(0, -h.wid / 2, L, h.wid); ctx.setLineDash([]); }
  }
  ctx.restore();
}
function drawEnemy(w, e, beat) {
  const pal = w.pal, col = e.flash > 0 ? '#ffffff' : (e.elite ? '#ffd23d' : pal.enemy), bf = frac(beat), pop = e.pop > 0 ? 1 - e.pop / 0.35 : 1;
  ctx.save(); ctx.translate(e.x, e.y); ctx.scale(pop, pop);
  ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.8; const gs = e.r * 4; ctx.drawImage(softSprite(e.elite ? '#ffd23d' : pal.enemy), -gs / 2, -gs / 2, gs, gs); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  const r = e.r;
  if (e.type === 'hush') {
    const sq = bf > 0.72 ? 1 - (bf - 0.72) * 0.9 : 1; ctx.scale(1 / sq, sq);
    ctx.fillStyle = '#12061c'; ctx.strokeStyle = col; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill(); ctx.stroke();
    ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-6, -6); ctx.lineTo(6, 6); ctx.moveTo(6, -6); ctx.lineTo(-6, 6); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, -r); ctx.lineTo(0, -r - 9); ctx.stroke(); ctx.fillStyle = col; ctx.beginPath(); ctx.arc(0, -r - 11, 3.5, 0, 7); ctx.fill();
  } else if (e.type === 'static') {
    ctx.rotate(Math.sin(w.time * 2 + e.wob) * 0.2);
    ctx.fillStyle = '#12061c'; ctx.strokeStyle = col; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.moveTo(0, -r * 1.25); ctx.lineTo(r * 1.1, 0); ctx.lineTo(0, r * 1.25); ctx.lineTo(-r * 1.1, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = hexA(col, 0.7); for (let i = -2; i <= 2; i++) ctx.fillRect(-r * 0.5 + Math.random() * 4, i * 4 - 1, r * (0.6 + Math.random() * 0.4), 2);
    if (e.tele) { const ch = bf; ctx.fillStyle = hexA('#ffffff', 0.3 + ch * 0.7); ctx.beginPath(); ctx.arc(0, 0, 4 + ch * 8, 0, 7); ctx.fill(); }
  } else if (e.type === 'charger') {
    ctx.rotate(e.charge || e.tele ? e.aim : angTo(e, w.p));
    ctx.fillStyle = '#12061c'; ctx.strokeStyle = col; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.moveTo(r * 1.4, 0); ctx.lineTo(-r, r); ctx.lineTo(-r * 0.4, 0); ctx.lineTo(-r, -r); ctx.closePath(); ctx.fill(); ctx.stroke();
    if (e.tele) { ctx.fillStyle = hexA('#ffffff', 0.4 + bf * 0.6); ctx.beginPath(); ctx.arc(r * 0.2, 0, 5, 0, 7); ctx.fill(); }
  } else if (e.type === 'tank') {
    const sq = e.root > 0 ? 1 + Math.sin(w.time * 30) * 0.03 : 1; ctx.scale(sq, sq);
    ctx.fillStyle = '#12061c'; ctx.strokeStyle = col; ctx.lineWidth = 4; ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283 + Math.PI / 6; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.lineWidth = 2; for (let k = 1; k <= 3; k++) { ctx.beginPath(); ctx.arc(0, 0, r * k * 0.22, 0, 7); ctx.stroke(); }
  } else if (e.type === 'dummy') {
    ctx.fillStyle = '#140a26'; ctx.strokeStyle = '#3dd8ff'; ctx.lineWidth = 3; rr(ctx, -r, -r * 1.2, r * 2, r * 2.4, 6); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, -r * 0.45, r * 0.42, 0, 7); ctx.stroke(); const bp = beatPulse(); ctx.beginPath(); ctx.arc(0, r * 0.4, r * (0.5 + bp * 0.12), 0, 7); ctx.stroke();
  } else if (e.type === 'gatekeeper') {
    ctx.fillStyle = '#12061c'; ctx.strokeStyle = col; ctx.lineWidth = 5;
    for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283 + (e.spinVis || 0); ctx.save(); ctx.rotate(a); ctx.fillStyle = hexA(col, 0.8); ctx.fillRect(r + 4, -5, 16 + beatPulse() * 10, 10); ctx.restore(); }
    ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill(); ctx.stroke(); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, r * 0.72, 0, 7); ctx.stroke();
    ctx.rotate(e.spin); ctx.lineWidth = 8; ctx.strokeStyle = '#fff'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -r * 0.65); ctx.stroke();
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(0, 0, 10, 0, 7); ctx.fill();
  } else if (e.type === 'siren') {
    const hv = Math.sin((e.hover || 0) * 2) * 6; ctx.translate(0, hv);
    ctx.fillStyle = '#04121e'; ctx.strokeStyle = col; ctx.lineWidth = 4;
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * r * 0.5, -r * 0.2); ctx.quadraticCurveTo(s * r * 2.2, -r * 1.3 - beatPulse() * 20, s * r * 2.0, r * 0.4); ctx.lineTo(s * r * 0.5, r * 0.3); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(0, -r * 1.2); ctx.lineTo(r * 0.8, 0); ctx.lineTo(0, r * 1.2); ctx.lineTo(-r * 0.8, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(0, -r * 0.1, r * 0.4, r * 0.18, 0, 0, 7); ctx.fill(); ctx.fillStyle = col; ctx.beginPath(); ctx.arc(Math.cos(angTo(e, w.p)) * 6, -r * 0.1 + Math.sin(angTo(e, w.p)) * 3, r * 0.13, 0, 7); ctx.fill();
  } else if (e.type === 'conductor') {
    const hv = Math.sin((e.hover || 0) * 1.6) * 5; ctx.translate(0, hv); const cracked = e.hp < e.maxHp * 0.5;
    ctx.fillStyle = '#16060a'; ctx.strokeStyle = col; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(-r * 1.5, r * 1.6); ctx.lineTo(0, -r * 0.2); ctx.lineTo(r * 1.5, r * 1.6); ctx.quadraticCurveTo(0, r * 1.2, -r * 1.5, r * 1.6); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, -r * 0.55, r * 0.62, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#f4efe6'; ctx.beginPath(); ctx.arc(0, -r * 0.55, r * 0.5, cracked ? -1.2 : -Math.PI / 2, Math.PI / 2); ctx.closePath(); ctx.fill();
    if (cracked) { ctx.fillStyle = '#ffd6c2'; ctx.beginPath(); ctx.arc(0, -r * 0.55, r * 0.5, Math.PI / 2, Math.PI * 1.5); ctx.fill(); ctx.strokeStyle = '#16060a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, -r * 1.05); ctx.lineTo(r * 0.12, -r * 0.7); ctx.lineTo(-r * 0.05, -r * 0.45); ctx.lineTo(r * 0.1, -r * 0.1); ctx.stroke(); }
    ctx.fillStyle = col; ctx.fillRect(r * 0.12, -r * 0.65, r * 0.2, 4);
    const ba = Math.sin(SND.beat() * Math.PI) * 0.9 - 0.6; ctx.save(); ctx.translate(r * 0.9, r * 0.1); ctx.rotate(ba); ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(r * 1.3, -r * 0.4); ctx.stroke(); ctx.restore();
  }
  if (e.elite) { ctx.strokeStyle = '#ffd23d'; ctx.lineWidth = 2; ctx.setLineDash([6, 6]); ctx.beginPath(); ctx.arc(0, 0, r + 10, w.time, w.time + 6.283); ctx.stroke(); ctx.setLineDash([]); }
  ctx.restore();
  if (e.tele && (e.type === 'static') && !e.elite) { ctx.save(); ctx.strokeStyle = hexA(pal.enemy, 0.25 + bf * 0.6); ctx.lineWidth = 2; ctx.setLineDash([10, 8]); ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(e.x + Math.cos(e.aim) * 340, e.y + Math.sin(e.aim) * 340); ctx.stroke(); ctx.restore(); }
  if (!e.boss && e.type !== 'dummy' && e.hp < e.maxHp) { const bw = e.r * 2.2; ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(e.x - bw / 2, e.y - e.r - 16, bw, 5); ctx.fillStyle = e.elite ? '#ffd23d' : pal.enemy; ctx.fillRect(e.x - bw / 2, e.y - e.r - 16, bw * clamp(e.hp / e.maxHp, 0, 1), 5); }
}
function drawPlayer(w, beat) {
  const p = w.p, bf = frac(beat), win = windows(), spb = SND.spb();
  const toNext = (1 - bf) * spb, fromLast = bf * spb, inWin = toNext < win.good || fromLast < win.good * 0.6;
  for (const a of p.after) { ctx.globalAlpha = a.life * 2; ctx.fillStyle = hexA('#3dd8ff', 0.5); ctx.beginPath(); ctx.arc(a.x, a.y, p.r, 0, 7); ctx.fill(); } ctx.globalAlpha = 1;
  if (w.dead) { ctx.globalAlpha = Math.max(0, 1 - w.deadT); }
  // beat ring
  const rr0 = p.r + 8, rr1 = rr0 + 72 * (1 - bf);
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = inWin ? '#ffd23d' : hexA(w.pal.a, 0.25 + bf * 0.55); ctx.lineWidth = inWin ? 4 : 2.5; ctx.beginPath(); ctx.arc(p.x, p.y, rr1, 0, 7); ctx.stroke();
  ctx.strokeStyle = hexA('#ffffff', 0.25 + beatPulse() * 0.6); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(p.x, p.y, rr0, 0, 7); ctx.stroke();
  ctx.globalAlpha = 0.3; ctx.drawImage(glowSprite('#3dd8ff', 10), p.x - 44, p.y - 44, 88, 88);
  ctx.restore();
  const blink = p.iframe > 0 && p.dashT <= 0 && Math.floor(w.time * 20) % 2 === 0;
  ctx.save(); ctx.translate(p.x, p.y);
  const body = p.hurt > 0 ? '#ff2050' : '#3dd8ff';
  if (!blink) {
    ctx.rotate(p.face);
    // pulse drum machine on the back
    ctx.fillStyle = '#1b0f30'; ctx.strokeStyle = '#ff3d9a'; ctx.lineWidth = 2; rr(ctx, -p.r - 9, -9, 12, 18, 3); ctx.fill(); ctx.stroke();
    ctx.fillStyle = beatPulse() > 0.5 ? '#ff3d9a' : '#5a1838'; ctx.fillRect(-p.r - 6, -5, 4, 4); ctx.fillRect(-p.r - 6, 1, 4, 4);
    // body
    ctx.fillStyle = '#0a1426'; ctx.strokeStyle = body; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.arc(0, 0, p.r, 0, 7); ctx.fill(); ctx.stroke();
    // headphones
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(-2, 0, p.r - 4, Math.PI * 0.6, Math.PI * 1.4); ctx.stroke();
    ctx.fillStyle = '#ff3d9a'; ctx.beginPath(); ctx.arc(2, -p.r + 3, 5.5, 0, 7); ctx.arc(2, p.r - 3, 5.5, 0, 7); ctx.fill();
    // visor
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.beginPath(); ctx.arc(0, 0, p.r - 6, -0.55, 0.55); ctx.stroke();
  }
  ctx.restore(); ctx.globalAlpha = 1;
}
