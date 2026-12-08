/* King's Gate
   Tap groups of 3+ gems so the rock-and-gold pile drains and the King
   can push the wooden gate into the green before the snake arrives.
   Matches the reference ad: green-left / red-right meter, gate slides
   left, three tiles (diamond, clover, bell). No tutorial hand, no ad banner.
*/
'use strict';

const COLS = 8;
const ROWS = 7;
const WIN_RATIO = 0.72;
const GREEN = 0.22;
const SAVE_KEY = 'kings-gate-v1';
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const COLORS = ['#ff4b5e', '#37d25a', '#ffd046'];

const LEVELS = [
  { name: 'The Cellar', seconds: 74, beam: 0.46, gold: 0.42, size: 0.36 },
  { name: 'Undercroft', seconds: 68, beam: 0.52, gold: 0.40, size: 0.37 },
  { name: 'Treasury', seconds: 62, beam: 0.56, gold: 0.50, size: 0.38 },
  { name: 'Deep Vault', seconds: 56, beam: 0.60, gold: 0.42, size: 0.39 },
  { name: 'Serpent Bend', seconds: 50, beam: 0.64, gold: 0.40, size: 0.40 },
  { name: 'Gold Crush', seconds: 46, beam: 0.68, gold: 0.52, size: 0.41 },
  { name: 'Last Brace', seconds: 42, beam: 0.72, gold: 0.44, size: 0.42 },
  { name: "The King's Gate", seconds: 38, beam: 0.76, gold: 0.48, size: 0.44 },
];

const stage = document.getElementById('stage');
const canvas = document.getElementById('c');
const ctx = canvas.getContext('2d');
const muteBtn = document.getElementById('mute');
const startEl = document.getElementById('start');
const endEl = document.getElementById('end');
const playBtn = document.getElementById('play');
const nextBtn = document.getElementById('next');
const menuBtn = document.getElementById('menu');
const dotsEl = document.getElementById('dots');
const endTitle = document.getElementById('end-title');
const endSub = document.getElementById('end-sub');

const progress = { unlocked: 1, current: 1, sound: true };
let L = null;
let DPR = 1;
let board = [];
let rocks = [];
let level = LEVELS[0];
let levelIndex = 0;
let state = 'title';
let beamFrac = 0.5;
let snakeT = 0;
let escaped = 0;
let total = 1;
let time = 0;
let animT = 0;
let introT = 0;
let flowT = 0;
let chain = 0;
let chainPending = false;
let idleT = 0;
let hint = null;
let preview = null;
let shake = 0;
let hissed = false;
let sat = 0;
const particles = [];
const ghosts = [];
const floats = [];
let tileSprites = [];
let rockSprites = [];
let backdrop = null;
let backdropKey = '';
let bakedKey = '';

const AC = { ctx: null, master: null, lastThud: 0, lastCreak: 0 };

function load() {
  try {
    const d = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
    if (!d || typeof d !== 'object') return;
    if (Number.isFinite(d.unlocked)) progress.unlocked = clamp(d.unlocked | 0, 1, LEVELS.length);
    if (Number.isFinite(d.current)) progress.current = clamp(d.current | 0, 1, progress.unlocked);
    if (typeof d.sound === 'boolean') progress.sound = d.sound;
  } catch (e) { /* ignore broken storage */ }
}

function save() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({
      unlocked: progress.unlocked,
      current: progress.current,
      sound: progress.sound,
    }));
  } catch (e) { /* private mode */ }
}

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

function ac() {
  if (!AC.ctx) {
    const c = new AudioContext();
    const m = c.createGain();
    m.gain.value = progress.sound ? 0.34 : 0;
    m.connect(c.destination);
    AC.ctx = c;
    AC.master = m;
  }
  if (AC.ctx.state === 'suspended') AC.ctx.resume();
  return AC.ctx;
}

function unlockAudio() { ac(); }

function tone(freq, dur, type, vol, slide) {
  if (!progress.sound || !(vol > 0)) return;
  try {
    const c = ac();
    const t = c.currentTime;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(Math.max(1, freq), t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, slide), t + dur);
    g.gain.setValueAtTime(Math.max(0.0001, vol), t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.02, dur));
    o.connect(g);
    g.connect(AC.master);
    o.start(t);
    o.stop(t + dur + 0.03);
  } catch (e) { /* audio can throw if the context is closing */ }
}

function noise(dur, vol, freq) {
  if (!progress.sound || !(vol > 0)) return;
  try {
    const c = ac();
    const t = c.currentTime;
    const len = Math.max(1, (c.sampleRate * dur) | 0);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource();
    src.buffer = buf;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = freq;
    const g = c.createGain();
    g.gain.setValueAtTime(Math.max(0.0001, vol), t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.02, dur));
    src.connect(f);
    f.connect(g);
    g.connect(AC.master);
    src.start(t);
  } catch (e) { /* ignore audio graph errors */ }
}

const sfx = {
  pop(n) { tone(240 + n * 28, 0.11, 'triangle', 0.16, 520 + n * 20); noise(0.07, 0.06, 1600); },
  line() { tone(640, 0.16, 'sawtooth', 0.06, 220); noise(0.1, 0.08, 2200); },
  boom() { noise(0.26, 0.2, 380); tone(96, 0.28, 'sine', 0.18, 42); },
  thud() {
    const now = performance.now();
    if (now - AC.lastThud < 60) return;
    AC.lastThud = now;
    noise(0.08, 0.11, 260);
  },
  creak() {
    const now = performance.now();
    if (now - AC.lastCreak < 420) return;
    AC.lastCreak = now;
    tone(160, 0.14, 'sawtooth', 0.035, 110);
  },
  no() { tone(150, 0.07, 'square', 0.035, 90); },
  click() { tone(680, 0.05, 'sine', 0.07, 920); },
  win() {
    [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.2, 'triangle', 0.13), i * 90));
  },
  lose() { tone(300, 0.42, 'sawtooth', 0.07, 70); noise(0.35, 0.09, 480); },
  hiss() { noise(0.28, 0.05, 2800); },
};

const SVG_ON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10v4h3l4 4V6L7 10H4z"/><path d="M16 9a4 4 0 010 6"/><path d="M18.5 6.5a7.5 7.5 0 010 11"/></svg>';
const SVG_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10v4h3l4 4V6L7 10H4z"/><path d="M16 10l5 5M21 10l-5 5"/></svg>';

function renderMute() {
  muteBtn.innerHTML = progress.sound ? SVG_ON : SVG_OFF;
  muteBtn.setAttribute('aria-label', progress.sound ? 'Mute sound' : 'Unmute sound');
  muteBtn.setAttribute('aria-pressed', progress.sound ? 'false' : 'true');
  if (AC.master) AC.master.gain.value = progress.sound ? 0.34 : 0;
}

function layout(w, h) {
  const side = Math.max(8, Math.round(w * 0.02));
  const top = Math.max(4, Math.round(h * 0.006));
  const bottom = 6;
  const cell = Math.max(28, Math.floor((w - side * 2) / COLS));
  const boardW = cell * COLS;
  const boardH = cell * ROWS;
  const boardX = Math.round((w - boardW) / 2);
  const rest = Math.max(160, h - top - bottom - boardH);
  const tunnelH = Math.round(rest * 0.44);
  const tunnelTop = top;
  const tunnelBot = top + tunnelH;
  const boardY = h - bottom - boardH;
  const meterY = tunnelBot + 2;
  const ledgeY = tunnelBot - 8;
  const chamberTop = meterY + 18;
  const chamberBot = boardY - 2;
  const dropX = boardX + boardW * 0.84;
  L = {
    w, h, side, cell, boardW, boardH, boardX, boardY,
    tunnelTop, tunnelBot, meterY, ledgeY, chamberTop, chamberBot, dropX,
  };
}

function beamX() { return L.boardX + beamFrac * L.boardW; }

function fit() {
  const w = stage.clientWidth || 390;
  const h = stage.clientHeight || 780;
  DPR = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.max(1, Math.round(w * DPR));
  canvas.height = Math.max(1, Math.round(h * DPR));
  canvas.style.width = w + 'px';
  canvas.style.height = h + 'px';
  sat = document.getElementById('sat').getBoundingClientRect().height || 0;
  const prev = L ? { cell: L.cell, boardX: L.boardX, boardY: L.boardY } : null;
  layout(w, h);
  if (prev && prev.cell && prev.cell !== L.cell && rocks.length) {
    const s = L.cell / prev.cell;
    for (const rk of rocks) {
      rk.x = L.boardX + (rk.x - prev.boardX) * s;
      rk.y = L.boardY + (rk.y - prev.boardY) * s;
      rk.r *= s;
    }
    for (const row of board) for (const t of row) if (t && t.yOff) t.yOff *= s;
  }
  bakedKey = '';
}

function emptyBoard() {
  board = [];
  for (let r = 0; r < ROWS; r++) {
    board[r] = [];
    for (let c = 0; c < COLS; c++) board[r][c] = null;
  }
}

function flood(c, r) {
  const start = board[r] && board[r][c];
  if (!start) return [];
  const type = start.type;
  const seen = Array.from({ length: ROWS }, () => Array(COLS).fill(false));
  const stack = [{ c, r }];
  const out = [];
  seen[r][c] = true;
  while (stack.length) {
    const p = stack.pop();
    out.push(p);
    for (const [dc, dr] of DIRS) {
      const nc = p.c + dc;
      const nr = p.r + dr;
      if (nc < 0 || nr < 0 || nc >= COLS || nr >= ROWS || seen[nr][nc]) continue;
      const cell = board[nr][nc];
      if (!cell || cell.type !== type) continue;
      seen[nr][nc] = true;
      stack.push({ c: nc, r: nr });
    }
  }
  return out;
}

function findGroups(min) {
  const seen = Array.from({ length: ROWS }, () => Array(COLS).fill(false));
  const groups = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (seen[r][c] || !board[r][c]) { seen[r][c] = true; continue; }
      const g = flood(c, r);
      for (const p of g) seen[p.r][p.c] = true;
      if (g.length >= min) groups.push(g);
    }
  }
  return groups;
}

function groupOrigin(g) {
  let cx = 0;
  let cy = 0;
  for (const p of g) { cx += p.c; cy += p.r; }
  cx /= g.length;
  cy /= g.length;
  let best = g[0];
  let bd = 1e9;
  for (const p of g) {
    const d = (p.c - cx) ** 2 + (p.r - cy) ** 2;
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

function plan(group, origin) {
  const map = new Map();
  const add = (c, r) => {
    if (c < 0 || r < 0 || c >= COLS || r >= ROWS) return;
    if (!board[r][c]) return;
    map.set(r * COLS + c, { c, r });
  };
  for (const p of group) add(p.c, p.r);
  let kind = 'pop';
  let rad = 0;
  if (group.length >= 5) {
    kind = 'bomb';
    rad = group.length >= 7 ? 2 : 1;
    for (let r = origin.r - rad; r <= origin.r + rad; r++) {
      for (let c = origin.c - rad; c <= origin.c + rad; c++) add(c, r);
    }
  } else if (group.length === 4) {
    kind = 'line';
    let minC = origin.c;
    let maxC = origin.c;
    for (const p of group) {
      if (p.r === origin.r) {
        if (p.c < minC) minC = p.c;
        if (p.c > maxC) maxC = p.c;
      }
    }
    for (let c = minC - 1; c <= maxC + 1; c++) add(c, origin.r);
  }
  return { cells: [...map.values()], kind, origin, rad };
}

function chooseType(c, r) {
  const opts = [0, 1, 2];
  for (let i = opts.length - 1; i > 0; i--) {
    const j = (Math.random() * (i + 1)) | 0;
    const tmp = opts[i]; opts[i] = opts[j]; opts[j] = tmp;
  }
  let best = opts[0];
  let bestN = 99;
  for (const t of opts) {
    board[r][c] = { type: t, yOff: 0, shake: 0 };
    const n = flood(c, r).length;
    if (n < bestN) { bestN = n; best = t; }
    if (n < 4) return t;
  }
  board[r][c].type = best;
  return best;
}

function generateBoard() {
  emptyBoard();
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      board[r][c] = { type: (Math.random() * 3) | 0, yOff: 0, shake: 0 };
    }
  }
  for (let n = 0; n < 48; n++) {
    const big = findGroups(4);
    if (!big.length) break;
    const g = big[0];
    const p = g[(Math.random() * g.length) | 0];
    board[p.r][p.c].type = (board[p.r][p.c].type + 1 + ((Math.random() * 2) | 0)) % 3;
  }
  if (findGroups(3).length < 3) forceMove();
  for (let n = 0; n < 24; n++) {
    const big = findGroups(4);
    if (!big.length) break;
    const p = big[0][0];
    board[p.r][p.c].type = (board[p.r][p.c].type + 1) % 3;
  }
  if (!findGroups(3).length) forceMove();
}

function forceMove() {
  const startC = Math.max(0, Math.floor(beamFrac * COLS) - 1);
  for (let r = 0; r < ROWS; r++) {
    for (let c = startC; c <= COLS - 3; c++) {
      if (board[r][c] && board[r][c + 1] && board[r][c + 2]) {
        const t = board[r][c].type;
        board[r][c + 1].type = t;
        board[r][c + 2].type = t;
        return;
      }
    }
  }
}

function canRefill(c) {
  return (c + 0.5) / COLS > beamFrac + 0.02;
}

function columnHasRock(c) {
  const x0 = L.boardX + c * L.cell;
  const x1 = x0 + L.cell;
  const y0 = L.boardY - 6;
  const y1 = L.boardY + L.boardH + 10;
  for (const rk of rocks) {
    if (!rk.dead && rk.x >= x0 && rk.x < x1 && rk.y >= y0 && rk.y <= y1) return true;
  }
  return false;
}

function healExposed() {
  if (state !== 'play' || flowT > 0) return;
  for (let c = 0; c < COLS; c++) {
    if (!canRefill(c) || columnHasRock(c)) continue;
    let empty = false;
    for (let r = 0; r < ROWS; r++) if (!board[r][c]) empty = true;
    if (!empty) continue;
    const items = [];
    for (let r = ROWS - 1; r >= 0; r--) {
      if (board[r][c]) items.push({ tile: board[r][c], from: r });
      board[r][c] = null;
    }
    let write = ROWS - 1;
    for (const item of items) {
      const dest = write--;
      item.tile.yOff = (item.tile.yOff || 0) + (item.from - dest) * L.cell;
      board[dest][c] = item.tile;
    }
    for (let r = write; r >= 0; r--) {
      chooseType(c, r);
      board[r][c].yOff = -((write - r) + 1) * L.cell;
    }
  }
}

function settle(cells) {
  const kill = Array.from({ length: ROWS }, () => Array(COLS).fill(false));
  for (const p of cells) if (p.r >= 0 && p.c >= 0 && p.r < ROWS && p.c < COLS) kill[p.r][p.c] = true;
  for (let c = 0; c < COLS; c++) {
    const items = [];
    for (let r = ROWS - 1; r >= 0; r--) {
      const t = board[r][c];
      board[r][c] = null;
      if (t && !kill[r][c]) items.push({ tile: t, from: r });
    }
    let write = ROWS - 1;
    for (const item of items) {
      const dest = write--;
      item.tile.yOff = (item.tile.yOff || 0) + (item.from - dest) * L.cell;
      board[dest][c] = item.tile;
    }
    if (canRefill(c)) {
      for (let r = write; r >= 0; r--) {
        chooseType(c, r);
        board[r][c].yOff = -((write - r) + 1) * L.cell;
      }
    }
  }
}

function cellCenter(c, r) {
  return {
    x: L.boardX + (c + 0.5) * L.cell,
    y: L.boardY + (r + 0.5) * L.cell,
  };
}

function burst(x, y, color, n, speed, kind) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = speed * (0.4 + Math.random());
    particles.push({
      x, y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp - speed * 0.3,
      life: 0.4 + Math.random() * 0.35,
      age: 0,
      color,
      s: 3 + Math.random() * 4,
      g: kind === 'dust' ? 220 : 700,
      kind: kind || 'dot',
    });
  }
  if (particles.length > 240) particles.splice(0, particles.length - 240);
}

function floatText(text, x, y, color) {
  floats.push({ text, x, y, life: 0.75, age: 0, color: color || '#fff6d8' });
}

function commit(cells, kind) {
  if (state !== 'play' || !cells.length) return;
  for (const p of cells) {
    const t = board[p.r][p.c];
    if (!t) continue;
    const xy = cellCenter(p.c, p.r);
    ghosts.push({ type: t.type, x: xy.x, y: xy.y + (t.yOff || 0), life: 0.22, max: 0.22 });
    burst(xy.x, xy.y, COLORS[t.type], kind === 'bomb' ? 12 : 8, kind === 'bomb' ? 180 : 120, 'spark');
  }
  const origin = cells[0];
  const oc = cellCenter(origin.c, origin.r);
  settle(cells);
  if (kind === 'bomb') {
    sfx.boom();
    shake = Math.max(shake, 12);
    floatText('BOOM', oc.x, oc.y, '#ffe08a');
  } else if (kind === 'line') {
    sfx.line();
    shake = Math.max(shake, 7);
    floatText('ROW', oc.x, oc.y, '#fff');
  } else {
    sfx.pop(cells.length);
    shake = Math.max(shake, 3.5);
  }
  try { if (navigator.vibrate) navigator.vibrate(kind === 'bomb' ? 22 : 8); } catch (e) {}
  chainPending = true;
  flowT = 0.32;
  idleT = 0;
  hint = null;
  preview = null;
}

function spawnRocks() {
  rocks = [];
  const beam = beamX();
  const base = L.cell * (level.size || 0.36);
  let row = 0;
  while (row < 40) {
    const r = base * (0.9 + ((row * 3) % 5) * 0.025);
    const y = L.chamberBot - r - 1 - row * base * 1.72;
    if (y - r < L.chamberTop + 1) break;
    const stagger = (row % 2) * r * 0.95;
    for (let x = L.boardX + r + 2 + stagger; x + r < beam - 3; x += r * 2.02) {
      rocks.push({
        x: x + (Math.random() - 0.5),
        y: y + (Math.random() - 0.5),
        r: r * (0.92 + Math.random() * 0.1),
        vx: 0,
        vy: 0,
        rot: Math.random() * 6.28,
        seed: (Math.random() * 1e9) | 0,
        gold: Math.random() < (level.gold || 0.4),
        dead: false,
      });
    }
    row++;
  }
}

function startLevel(index) {
  levelIndex = clamp(index, 0, LEVELS.length - 1);
  level = LEVELS[levelIndex];
  progress.current = levelIndex + 1;
  save();
  beamFrac = level.beam;
  generateBoard();
  spawnRocks();
  escaped = 0;
  total = Math.max(1, rocks.length);
  snakeT = 0;
  animT = 0;
  introT = 1.7;
  flowT = 0;
  chain = 0;
  chainPending = false;
  idleT = 0;
  hint = null;
  preview = null;
  hissed = false;
  ghosts.length = 0;
  floats.length = 0;
  state = 'play';
  startEl.classList.add('hidden');
  endEl.classList.add('hidden');
}

function startTitle() {
  state = 'title';
  level = { name: '', gold: 0.46, seconds: 80, beam: 0.5, size: 0.36 };
  beamFrac = 0.5;
  generateBoard();
  spawnRocks();
  escaped = 0;
  total = Math.max(1, rocks.length);
  snakeT = 0.3;
  animT = 0;
  introT = 0;
  flowT = 0;
  preview = null;
  hint = null;
  ghosts.length = 0;
  floats.length = 0;
  showStart();
  endEl.classList.add('hidden');
}

function showStart() {
  startEl.classList.remove('hidden');
  const n = progress.current;
  playBtn.textContent = progress.unlocked > 1 ? ('Continue · ' + LEVELS[n - 1].name) : 'Play';
  dotsEl.innerHTML = '';
  LEVELS.forEach((lv, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = String(i + 1);
    const open = i + 1 <= progress.unlocked;
    b.disabled = !open;
    if (i + 1 === progress.current) b.classList.add('on');
    b.setAttribute('aria-label', (open ? 'Play ' : 'Locked ') + lv.name);
    b.addEventListener('click', () => {
      if (!open) return;
      unlockAudio();
      sfx.click();
      startLevel(i);
    });
    dotsEl.appendChild(b);
  });
}

function showEnd(kind) {
  endEl.classList.remove('hidden');
  startEl.classList.add('hidden');
  if (kind === 'win') {
    const last = levelIndex >= LEVELS.length - 1;
    endTitle.textContent = last ? 'The kingdom is safe!' : 'The gate holds!';
    endSub.textContent = last
      ? 'You shut every gate. The snake never got through.'
      : level.name + ' is sealed.';
    nextBtn.textContent = last ? 'Replay' : 'Next level';
    nextBtn.onclick = () => {
      sfx.click();
      startLevel(last ? levelIndex : levelIndex + 1);
    };
  } else {
    endTitle.textContent = 'The snake got in!';
    endSub.textContent = 'The gate did not reach the green in time.';
    nextBtn.textContent = 'Retry';
    nextBtn.onclick = () => {
      sfx.click();
      startLevel(levelIndex);
    };
  }
}

function beginWin() {
  if (state !== 'play') return;
  state = 'winning';
  animT = 0;
  preview = null;
  sfx.win();
  const next = levelIndex + 2;
  progress.unlocked = Math.max(progress.unlocked, Math.min(LEVELS.length, next));
  progress.current = Math.min(LEVELS.length, levelIndex + 2);
  if (levelIndex >= LEVELS.length - 1) progress.current = LEVELS.length;
  save();
  try { if (navigator.vibrate) navigator.vibrate([12, 40, 18]); } catch (e) {}
}

function beginLose() {
  if (state !== 'play') return;
  state = 'losing';
  animT = 0;
  preview = null;
  sfx.lose();
  try { if (navigator.vibrate) navigator.vibrate([20, 50, 30]); } catch (e) {}
}

function targetBeam() {
  const p = total ? clamp(escaped / total / WIN_RATIO, 0, 1) : 0;
  return level.beam + (0.16 - level.beam) * p;
}

function resolveCircleAABB(rk, l, t, r, b) {
  const cx = clamp(rk.x, l, r);
  const cy = clamp(rk.y, t, b);
  let dx = rk.x - cx;
  let dy = rk.y - cy;
  const r2 = rk.r * rk.r;
  let d2 = dx * dx + dy * dy;
  if (d2 > r2) return;
  if (d2 < 1e-6) {
    const pl = rk.x - l;
    const pr = r - rk.x;
    const pt = rk.y - t;
    const pb = b - rk.y;
    const m = Math.min(pl, pr, pt, pb);
    if (m === pt) { rk.y = t - rk.r; if (rk.vy > 0) rk.vy = 0; rk.vx *= 0.86; }
    else if (m === pb) { rk.y = b + rk.r; if (rk.vy < 0) rk.vy = 0; }
    else if (m === pl) { rk.x = l - rk.r; if (rk.vx > 0) rk.vx = 0; }
    else { rk.x = r + rk.r; if (rk.vx < 0) rk.vx = 0; }
    return;
  }
  const d = Math.sqrt(d2);
  const nx = dx / d;
  const ny = dy / d;
  const overlap = rk.r - d;
  rk.x += nx * overlap;
  rk.y += ny * overlap;
  const vn = rk.vx * nx + rk.vy * ny;
  if (vn < 0) {
    rk.vx -= nx * vn;
    rk.vy -= ny * vn;
    if (ny < -0.4) rk.vx *= 0.9;
  }
}

function constrainWalls(rk) {
  const left = L.boardX + rk.r;
  const right = L.boardX + L.boardW - rk.r;
  if (rk.x < left) { rk.x = left; if (rk.vx < 0) rk.vx = 0; }
  if (rk.x > right) { rk.x = right; if (rk.vx > 0) rk.vx = 0; }
  if (rk.y < L.boardY + rk.r) {
    const beam = beamX();
    if (rk.x > beam - rk.r) {
      rk.x = beam - rk.r;
      if (rk.vx > 0) rk.vx = 0;
    }
    if (rk.y < L.chamberTop + rk.r) {
      rk.y = L.chamberTop + rk.r;
      if (rk.vy < 0) rk.vy = 0;
    }
  }
}

function collideTiles(rk) {
  if (!board.length) return;
  const c0 = clamp(Math.floor((rk.x - rk.r - L.boardX) / L.cell), 0, COLS - 1);
  const c1 = clamp(Math.floor((rk.x + rk.r - L.boardX) / L.cell), 0, COLS - 1);
  const r0 = clamp(Math.floor((rk.y - rk.r - L.boardY) / L.cell), 0, ROWS - 1);
  const r1 = clamp(Math.floor((rk.y + rk.r - L.boardY) / L.cell), 0, ROWS - 1);
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      if (!board[r][c]) continue;
      const lip = L.cell * 0.16;
      const l = L.boardX + c * L.cell + 1 - lip;
      const t = L.boardY + r * L.cell + 1;
      resolveCircleAABB(rk, l, t, l + lip + L.cell - 2 + lip, t + L.cell - 2);
    }
  }
}

function collidePairs() {
  for (let i = 0; i < rocks.length; i++) {
    const a = rocks[i];
    if (a.dead) continue;
    for (let j = i + 1; j < rocks.length; j++) {
      const b = rocks[j];
      if (b.dead) continue;
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      const min = a.r + b.r;
      const d2 = dx * dx + dy * dy;
      if (d2 >= min * min || d2 < 1e-6) continue;
      const d = Math.sqrt(d2);
      const nx = dx / d;
      const ny = dy / d;
      const overlap = (min - d) * 0.5;
      a.x -= nx * overlap;
      a.y -= ny * overlap;
      b.x += nx * overlap;
      b.y += ny * overlap;
      const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (rv < 0) {
        const jimp = rv * 0.22;
        a.vx += nx * jimp;
        a.vy += ny * jimp;
        b.vx -= nx * jimp;
        b.vy -= ny * jimp;
      }
    }
  }
}

function onEscape(rk) {
  if (state !== 'play') {
    rk.x = L.boardX + rk.r + 6 + Math.random() * 20;
    rk.y = L.chamberTop + rk.r + 4;
    rk.vx = 0;
    rk.vy = 0;
    return;
  }
  rk.dead = true;
  escaped++;
  sfx.thud();
  burst(rk.x, L.boardY + L.boardH - 6, rk.gold ? '#ffd56a' : '#aeb4bc', 6, 80, 'dust');
}

function nudgeHoles() {
  if (!board[0]) return;
  const maxC = clamp(Math.floor((beamX() - L.boardX) / L.cell), 0, COLS);
  const holes = [];
  for (let c = 0; c < maxC - 1; c++) {
    if (!board[0][c] && !board[0][c + 1]) holes.push(L.boardX + (c + 1) * L.cell);
  }
  if (!holes.length) return;
  for (const rk of rocks) {
    if (rk.dead || rk.y > L.boardY - 1) continue;
    let best = holes[0];
    let bd = 1e9;
    for (const hx of holes) {
      const d = Math.abs(rk.x - hx);
      if (d < bd) { bd = d; best = hx; }
    }
    if (bd < L.cell * 3 && bd > 4) rk.vx += Math.sign(best - rk.x) * 26;
  }
}

function stepPhysics(dt) {
  const steps = 3;
  const h = dt / steps;
  for (let s = 0; s < steps; s++) {
    for (const rk of rocks) {
      if (rk.dead) continue;
      rk.vy += 1750 * h;
      rk.vx *= 0.995;
      const sp = Math.hypot(rk.vx, rk.vy);
      const max = 640;
      if (sp > max) { rk.vx = rk.vx / sp * max; rk.vy = rk.vy / sp * max; }
      rk.x += rk.vx * h;
      rk.y += rk.vy * h;
      rk.rot += rk.vx * h * 0.02;
    }
    for (let k = 0; k < 4; k++) {
      for (const rk of rocks) {
        if (rk.dead) continue;
        constrainWalls(rk);
        collideTiles(rk);
      }
      collidePairs();
    }
    for (const rk of rocks) {
      if (rk.dead) continue;
      if (rk.y - rk.r > L.boardY + L.boardH + 2) onEscape(rk);
    }
  }
  if (state === 'play') nudgeHoles();
  if (rocks.some((rk) => rk.dead)) rocks = rocks.filter((rk) => !rk.dead);
}

function pickHint(groups) {
  let best = groups[0];
  let score = -1;
  for (const g of groups) {
    let s = g.length * 3;
    for (const p of g) {
      if (p.r === 0) s += 6;
      else if (p.r === 1) s += 3;
      if ((p.c + 0.5) / COLS < beamFrac) s += 5;
    }
    if (s > score) { score = s; best = g; }
  }
  return best;
}

function update(dt) {
  time += dt;
  if (state === 'title') {
    beamFrac = 0.5 + Math.sin(time * 0.7) * 0.008;
  } else if (state === 'play') {
    const before = beamFrac;
    snakeT += dt / level.seconds;
    const target = targetBeam();
    beamFrac += (target - beamFrac) * Math.min(1, dt * 2.4);
    if (Math.abs(beamFrac - before) > 0.004) sfx.creak();
    if (!hissed && snakeT > 0.82) { hissed = true; sfx.hiss(); }
    const ratio = escaped / total;
    if (ratio >= WIN_RATIO && beamFrac <= GREEN + 0.012) beginWin();
    else if (snakeT >= 1) beginLose();
    if (introT > 0) introT -= dt;
    idleT += dt;
    if (idleT > 3.2 && !hint && flowT <= 0) {
      const gs = findGroups(3);
      if (gs.length) hint = pickHint(gs);
    }
    if (flowT > 0) {
      flowT -= dt;
      if (flowT <= 0 && chainPending) {
        chainPending = false;
        const bigs = findGroups(4);
        if (bigs.length && chain < 2) {
          bigs.sort((a, b) => b.length - a.length);
          const g = bigs[0];
          const pl = plan(g, groupOrigin(g));
          chain++;
          if (chain > 1) floatText('CHAIN x' + chain, L.w / 2, L.boardY + 28, '#ffe08a');
          commit(pl.cells, pl.kind);
        } else {
          chain = 0;
          if (!findGroups(3).length) forceMove();
          healExposed();
        }
      }
    }
    if (flowT <= 0 && Math.floor(time * 2) !== Math.floor((time - dt) * 2)) healExposed();
  } else if (state === 'winning') {
    animT += dt;
    beamFrac += (0.035 - beamFrac) * Math.min(1, dt * 7);
    if (beamFrac < 0.1) {
      for (const rk of rocks) {
        if (!rk.dead && rk.y < L.boardY) {
          burst(rk.x, rk.y, rk.gold ? '#ffd56a' : '#c8ccd2', 5, 90, 'dust');
          rk.dead = true;
        }
      }
      rocks = rocks.filter((rk) => !rk.dead);
    }
    if (animT > 1.35) { state = 'won'; showEnd('win'); }
  } else if (state === 'losing') {
    animT += dt;
    if (animT > 1.2) { state = 'lost'; showEnd('lose'); }
  }

  if (state !== 'won' && state !== 'lost') stepPhysics(state === 'title' ? Math.min(dt, 0.02) : dt);

  for (const row of board) {
    for (const t of row) {
      if (!t) continue;
      if (t.yOff) {
        t.yOff *= Math.exp(-dt * 11);
        if (Math.abs(t.yOff) < 0.4) t.yOff = 0;
      }
      if (t.shake) t.shake = Math.max(0, t.shake - dt * 2.4);
    }
  }
  for (const p of particles) {
    p.age += dt;
    p.vy += p.g * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
  for (let i = particles.length - 1; i >= 0; i--) if (particles[i].age >= particles[i].life) particles.splice(i, 1);
  for (const g of ghosts) g.life -= dt;
  for (let i = ghosts.length - 1; i >= 0; i--) if (ghosts[i].life <= 0) ghosts.splice(i, 1);
  for (const f of floats) { f.age += dt; f.y -= dt * 28; }
  for (let i = floats.length - 1; i >= 0; i--) if (floats[i].age >= floats[i].life) floats.splice(i, 1);
  shake *= Math.exp(-dt * 6);
  if (shake < 0.15) shake = 0;
}

function rr(x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function hash(x, y) {
  let n = (x * 374761393 + y * 668265263) | 0;
  n = (n ^ (n >> 13)) * 1274126177;
  return (n ^ (n >> 16)) >>> 0;
}

function drawBricks(x, y, w, h, colors, bh, bw) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = colors[colors.length - 1];
  ctx.fillRect(x, y, w, h);
  const gap = 2;
  let row = 0;
  for (let yy = y - bh; yy < y + h; yy += bh + gap, row++) {
    const off = (row % 2) * (bw * 0.5);
    for (let xx = x - bw + off; xx < x + w; xx += bw + gap) {
      const n = hash(Math.round(xx), row);
      ctx.fillStyle = colors[n % (colors.length - 1)];
      ctx.fillRect(xx, yy, bw, bh);
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fillRect(xx, yy, bw, 3);
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      ctx.fillRect(xx, yy + bh - 3, bw, 3);
    }
  }
  ctx.restore();
}

const SAND = ['#e2c088', '#d2aa68', '#c4924e', '#b8834a', '#8d6438'];
const DARKB = ['#5a4036', '#4a322b', '#3d2924', '#2e1e1a', '#1a100e'];

function roundIn(g, x, y, w, h, r) {
  if (!(w > 1) || !(h > 1)) return;
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  g.beginPath();
  g.moveTo(x + rad, y);
  g.arcTo(x + w, y, x + w, y + h, rad);
  g.arcTo(x + w, y + h, x, y + h, rad);
  g.arcTo(x, y + h, x, y, rad);
  g.arcTo(x, y, x + w, y, rad);
  g.closePath();
}

function drawTileGraphic(g, size, type) {
  if (window.Look) { Look.tile(g, size, type); return; }
  const s = size;
  g.clearRect(0, 0, s, s);
  g.save();
  g.shadowColor = 'rgba(40, 20, 10, 0.35)';
  g.shadowBlur = s * 0.08;
  g.shadowOffsetY = s * 0.06;
  const body = g.createLinearGradient(0, 0, 0, s);
  body.addColorStop(0, '#ffffff');
  body.addColorStop(0.42, '#f3f0f6');
  body.addColorStop(1, '#b7b0c0');
  g.fillStyle = body;
  roundIn(g, 1.2, 1.2, s - 2.4, s - 2.8, s * 0.2);
  g.fill();
  g.restore();
  g.strokeStyle = 'rgba(255,255,255,0.85)';
  g.lineWidth = Math.max(1, s * 0.035);
  roundIn(g, 1.2, 1.2, s - 2.4, s - 2.8, s * 0.2);
  g.stroke();
  g.fillStyle = 'rgba(90, 70, 100, 0.14)';
  g.fillRect(s * 0.12, s * 0.78, s * 0.76, s * 0.08);
  g.fillStyle = 'rgba(255,255,255,0.62)';
  g.beginPath();
  g.ellipse(s * 0.36, s * 0.24, s * 0.2, s * 0.08, -0.55, 0, Math.PI * 2);
  g.fill();
  g.save();
  g.translate(s / 2, s * 0.54);
  const u = s * 0.31;
  if (type === 0) {
    g.beginPath();
    g.moveTo(0, -u * 1.38);
    g.lineTo(u * 1.05, -u * 0.32);
    g.lineTo(u * 0.62, u * 0.22);
    g.lineTo(0, u * 1.18);
    g.lineTo(-u * 0.62, u * 0.22);
    g.lineTo(-u * 1.05, -u * 0.32);
    g.closePath();
    const cg = g.createLinearGradient(-u, -u, u, u * 1.2);
    cg.addColorStop(0, '#ffe4e8');
    cg.addColorStop(0.28, '#ff4d62');
    cg.addColorStop(0.62, '#d10f32');
    cg.addColorStop(1, '#6d0618');
    g.fillStyle = cg;
    g.fill();
    g.beginPath();
    g.moveTo(0, -u * 1.38);
    g.lineTo(u * 0.55, -u * 0.28);
    g.lineTo(0, -u * 0.02);
    g.lineTo(-u * 0.42, -u * 0.3);
    g.closePath();
    g.fillStyle = 'rgba(255,255,255,0.55)';
    g.fill();
    g.beginPath();
    g.moveTo(0, -u * 0.02);
    g.lineTo(u * 0.62, u * 0.22);
    g.lineTo(0, u * 1.18);
    g.closePath();
    g.fillStyle = 'rgba(255,180,190,0.35)';
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.55)';
    g.lineWidth = Math.max(1, s * 0.025);
    g.beginPath();
    g.moveTo(0, -u * 1.2);
    g.lineTo(0, u * 0.9);
    g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.92)';
    g.beginPath();
    g.ellipse(-u * 0.28, -u * 0.78, u * 0.14, u * 0.32, -0.5, 0, Math.PI * 2);
    g.fill();
  } else if (type === 1) {
    const leaf = (ox, oy, rot, light) => {
      g.save();
      g.translate(ox, oy);
      g.rotate(rot);
      const lg = g.createRadialGradient(-u * 0.1, -u * 0.25, u * 0.05, 0, 0, u * 0.7);
      lg.addColorStop(0, light);
      lg.addColorStop(0.55, '#1ea83a');
      lg.addColorStop(1, '#0c6a22');
      g.fillStyle = lg;
      g.beginPath();
      g.ellipse(0, -u * 0.12, u * 0.4, u * 0.52, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.45)';
      g.beginPath();
      g.ellipse(-u * 0.08, -u * 0.28, u * 0.12, u * 0.2, -0.4, 0, Math.PI * 2);
      g.fill();
      g.restore();
    };
    leaf(0, -u * 0.42, 0, '#b6ff9a');
    leaf(-u * 0.48, u * 0.12, -0.55, '#8ef06a');
    leaf(u * 0.48, u * 0.12, 0.55, '#7ad85a');
    const stem = g.createLinearGradient(0, 0, 0, u);
    stem.addColorStop(0, '#3d9a32');
    stem.addColorStop(1, '#145c18');
    g.strokeStyle = stem;
    g.lineWidth = Math.max(2, s * 0.055);
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(0, u * 0.05);
    g.quadraticCurveTo(u * 0.05, u * 0.45, 0, u * 0.9);
    g.stroke();
  } else {
    const bg = g.createLinearGradient(-u, -u, u, u);
    bg.addColorStop(0, '#fff6c4');
    bg.addColorStop(0.35, '#ffd34a');
    bg.addColorStop(0.7, '#e39a12');
    bg.addColorStop(1, '#8a5606');
    g.fillStyle = bg;
    g.beginPath();
    g.moveTo(-u * 0.28, -u * 0.82);
    g.quadraticCurveTo(0, -u * 1.32, u * 0.28, -u * 0.82);
    g.bezierCurveTo(u * 0.7, -u * 0.35, u * 1.05, u * 0.05, u * 0.95, u * 0.28);
    g.quadraticCurveTo(u * 0.4, u * 0.62, 0, u * 0.48);
    g.quadraticCurveTo(-u * 0.4, u * 0.62, -u * 0.95, u * 0.28);
    g.bezierCurveTo(-u * 1.05, u * 0.05, -u * 0.7, -u * 0.35, -u * 0.28, -u * 0.82);
    g.closePath();
    g.fill();
    g.fillStyle = '#a86a08';
    roundIn(g, -u * 1.02, u * 0.16, u * 2.04, u * 0.22, u * 0.08);
    g.fill();
    g.fillStyle = '#ffe9a0';
    g.fillRect(-u * 0.9, u * 0.18, u * 1.8, u * 0.06);
    g.fillStyle = '#7a4a06';
    g.beginPath();
    g.arc(0, u * 0.62, u * 0.16, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.8)';
    g.beginPath();
    g.ellipse(-u * 0.16, -u * 0.55, u * 0.12, u * 0.28, -0.45, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

function paintStone(g, S, seed) {
  g.clearRect(0, 0, S, S);
  g.save();
  g.translate(S / 2, S / 2);
  g.beginPath();
  const n = 8;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 - 0.2;
    const mag = S * (0.34 + ((seed * 13 + i * 7) % 5) * 0.012);
    const x = Math.cos(a) * mag;
    const y = Math.sin(a) * mag * 0.9;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.closePath();
  const shades = [
    ['#f2f5f8', '#9aa6b4', '#3e4854'],
    ['#e7ebf0', '#808c9c', '#2f3844'],
    ['#d5dde6', '#6e7c8c', '#2a323c'],
    ['#ece4d8', '#8d8478', '#3a342e'],
  ][seed % 4];
  const grd = g.createLinearGradient(-S * 0.3, -S * 0.35, S * 0.3, S * 0.4);
  grd.addColorStop(0, shades[0]);
  grd.addColorStop(0.45, shades[1]);
  grd.addColorStop(1, shades[2]);
  g.fillStyle = grd;
  g.fill();
  g.fillStyle = 'rgba(255,255,255,0.45)';
  g.beginPath();
  g.ellipse(-S * 0.1, -S * 0.12, S * 0.12, S * 0.07, -0.6, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

function paintNugget(g, S, seed) {
  g.clearRect(0, 0, S, S);
  g.save();
  g.translate(S / 2, S / 2);
  g.rotate(seed);
  g.beginPath();
  g.moveTo(-S * 0.22, -S * 0.08);
  g.bezierCurveTo(-S * 0.34, -S * 0.28, S * 0.05, -S * 0.32, S * 0.22, -S * 0.12);
  g.bezierCurveTo(S * 0.38, S * 0.02, S * 0.28, S * 0.22, S * 0.05, S * 0.24);
  g.bezierCurveTo(-S * 0.16, S * 0.3, -S * 0.32, S * 0.12, -S * 0.22, -S * 0.08);
  g.closePath();
  const grd = g.createRadialGradient(-S * 0.08, -S * 0.1, S * 0.04, 0, 0, S * 0.36);
  grd.addColorStop(0, '#fff7c8');
  grd.addColorStop(0.35, '#ffd24a');
  grd.addColorStop(0.75, '#e39a10');
  grd.addColorStop(1, '#8a5604');
  g.fillStyle = grd;
  g.fill();
  g.fillStyle = 'rgba(255,255,255,0.75)';
  g.beginPath();
  g.ellipse(-S * 0.06, -S * 0.08, S * 0.07, S * 0.035, -0.5, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

function bakeTiles() {
  const key = L.cell + 'x' + DPR;
  if (key === bakedKey) return;
  tileSprites = [0, 1, 2].map((type) => {
    const c = document.createElement('canvas');
    c.width = Math.ceil(L.cell * DPR);
    c.height = Math.ceil(L.cell * DPR);
    const g = c.getContext('2d');
    g.scale(DPR, DPR);
    drawTileGraphic(g, L.cell, type);
    return c;
  });
  const S = 72;
  rockSprites = [];
  for (let i = 0; i < 4; i++) {
    const c = document.createElement('canvas');
    c.width = c.height = Math.ceil(S * DPR);
    const g = c.getContext('2d');
    g.scale(DPR, DPR);
    paintStone(g, S, i + 1);
    rockSprites.push(c);
  }
  for (let i = 0; i < 2; i++) {
    const c = document.createElement('canvas');
    c.width = c.height = Math.ceil(S * DPR);
    const g = c.getContext('2d');
    g.scale(DPR, DPR);
    paintNugget(g, S, i + 1);
    rockSprites.push(c);
  }
  bakedKey = key;
  if (window.Look) Look.bake(DPR);
}

function snakeRad() {
  const tunnel = Math.max(48, L.ledgeY - L.tunnelTop - 6);
  return clamp(tunnel * 0.3, 30, 64);
}

function snakePoint(dist) {
  const x0 = L.boardX - 20;
  const x1 = L.dropX;
  const rad = snakeRad();
  const y = L.ledgeY - rad * 0.72;
  const ledgeLen = Math.max(40, x1 - x0);
  if (dist <= ledgeLen) {
    return {
      x: x0 + dist,
      y: y + Math.sin(dist * 0.045 + time * 6) * 3.2,
      a: 0,
    };
  }
  const down = dist - ledgeLen;
  return {
    x: x1 + Math.min(18, down * 0.08),
    y: y + down,
    a: Math.min(1.15, down / 90),
  };
}

function headDist() {
  const x0 = L.boardX - 20;
  const ledgeLen = Math.max(40, L.dropX - x0);
  let t = snakeT;
  if (state === 'title') t = 0.22 + Math.sin(time * 0.35) * 0.05;
  if (state === 'winning' || state === 'won') t = Math.min(t, 0.86);
  const along = ledgeLen * (0.36 + 0.64 * clamp(t, 0, 1));
  if (state === 'losing' || state === 'lost') {
    const drop = Math.min(1, animT / 0.55) * Math.min(160, (L.chamberBot - L.ledgeY) * 0.5);
    return along + drop;
  }
  return along;
}

function drawSnake(which) {
  if (window.Look && Look.scale && Look.head) {
    const hd = headDist();
    const rad = snakeRad();
    const n = 28;
    const gap = rad * 0.58;
    const pts = [];
    for (let i = n - 1; i >= 0; i--) pts.push(snakePoint(hd - i * gap));
    const ledgeCut = L.dropX - 6;
    pts.forEach((p, i) => {
      const past = p.x >= ledgeCut - 4 && p.y > L.ledgeY - 4;
      if (which === 'tunnel' && past) return;
      if (which === 'drop' && !past) return;
      const u = i / (n - 1);
      const s = rad * (1.35 + u * 0.85);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.a || 0);
      ctx.drawImage(Look.scale, -s * 0.55, -s * 0.48, s * 1.1, s * 0.95);
      ctx.restore();
      if (i === n - 1) {
        const tongue = (state === 'losing' || state === 'lost') && Math.sin(time * 10) > 0;
        const head = tongue && Look.headTongue ? Look.headTongue : Look.head;
        const hw = rad * 2.35;
        const hh = rad * 1.45;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.a || 0);
        ctx.drawImage(head, -hw * 0.2, -hh * 0.72, hw, hh);
        ctx.restore();
      }
    });
    return;
  }
  const hd = headDist();
  const n = 16;
  const gap = snakeRad() * 1.15;
  const pts = [];
  for (let i = n - 1; i >= 0; i--) pts.push(snakePoint(hd - i * gap));
  const ledgeCut = L.dropX - 6;
  pts.forEach((p, i) => {
    const past = p.x >= ledgeCut - 4 && p.y > L.ledgeY - 4;
    if (which === 'tunnel' && past) return;
    if (which === 'drop' && !past) return;
    const u = i / (n - 1);
    const rad = snakeRad() * (0.72 + u * 0.38);
    ctx.fillStyle = u > 0.9 ? '#9be06a' : '#74c84e';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + rad * 0.15, rad * 1.05, rad * 0.78, p.a * 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = u > 0.9 ? '#3ea338' : '#2f8f2c';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y - rad * 0.12, rad * 0.92, rad * 0.62, p.a * 0.4, Math.PI * 1.05, Math.PI * 1.95);
    ctx.fill();
    ctx.strokeStyle = 'rgba(12,70,16,0.45)';
    ctx.lineWidth = Math.max(1.5, rad * 0.12);
    ctx.beginPath();
    ctx.arc(p.x - rad * 0.15, p.y - rad * 0.05, rad * 0.55, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
    if (i === n - 1) drawSnakeHead(p, rad);
  });
}

function drawSnakeHead(p, rad) {
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.a);
  const fear = state === 'losing' || state === 'lost' || snakeT > 0.75;
  ctx.fillStyle = '#8fd45f';
  ctx.beginPath();
  ctx.ellipse(rad * 0.35, rad * 0.05, rad * 1.15, rad * 0.82, 0, 0, 7);
  ctx.fill();
  ctx.fillStyle = '#2f8a2c';
  ctx.beginPath();
  ctx.ellipse(rad * 0.2, -rad * 0.15, rad * 0.9, rad * 0.5, 0, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = '#d8f5a8';
  ctx.beginPath();
  ctx.ellipse(rad * 0.7, rad * 0.15, rad * 0.45, rad * 0.28, 0.2, 0, 7);
  ctx.fill();
  if (fear && (state === 'losing' || state === 'lost')) {
    ctx.fillStyle = '#3a1020';
    ctx.beginPath();
    ctx.ellipse(rad * 0.95, rad * 0.22, rad * 0.34, rad * 0.22, 0.4, 0, 7);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.moveTo(rad * 0.7, rad * 0.12);
    ctx.lineTo(rad * 1.15, rad * 0.22);
    ctx.lineTo(rad * 0.72, rad * 0.32);
    ctx.fill();
  }
  ctx.fillStyle = '#fffef6';
  ctx.beginPath();
  ctx.ellipse(rad * 0.15, -rad * 0.12, rad * 0.32, rad * 0.36, 0, 0, 7);
  ctx.fill();
  ctx.fillStyle = '#1c140e';
  ctx.beginPath();
  ctx.arc(rad * 0.22, -rad * 0.1, rad * 0.16, 0, 7);
  ctx.fill();
  ctx.fillStyle = '#5cff6a';
  ctx.beginPath();
  ctx.moveTo(rad * 0.15, -rad * 0.85);
  ctx.lineTo(rad * 0.45, -rad * 0.35);
  ctx.lineTo(-rad * 0.05, -rad * 0.4);
  ctx.fill();
  ctx.restore();
}

function drawKing(footX, footY, h, pose) {
  if (window.Look && Look.king && Look.king.strain) {
    Look.blitKing(ctx, footX, footY, h, pose);
    return;
  }
  const s = h / 170;
  ctx.save();
  ctx.translate(footX, footY - (pose.hop || 0));
  const avail = L.boardX + L.boardW - footX - 4;
  const fit = Math.min(1, avail / (96 * s));
  ctx.scale(s * fit, s * fit);
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(42, 2, 34, 8, 0, 0, 7);
  ctx.fill();
  ctx.translate((pose.lean || 0) * -7, 0);
  ctx.rotate((pose.lean || 0) * -0.1 + (pose.fear || 0) * 0.2);

  ctx.fillStyle = '#1d3f88';
  rr(40, -38, 18, 34, 8); ctx.fill();
  ctx.fillStyle = '#5a3216';
  rr(36, -14, 28, 15, 6); ctx.fill();
  ctx.fillStyle = '#2b58b4';
  rr(16, -42, 18, 36, 8); ctx.fill();
  ctx.fillStyle = '#7a4a22';
  rr(10, -16, 30, 16, 6); ctx.fill();
  ctx.fillStyle = '#f0c56a';
  ctx.fillRect(12, -14, 24, 4);

  const rg = ctx.createLinearGradient(10, -150, 50, -20);
  rg.addColorStop(0, '#ff747c');
  rg.addColorStop(0.55, '#e22636');
  rg.addColorStop(1, '#9a101c');
  ctx.fillStyle = rg;
  rr(8, -122, 74, 92, 24); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath();
  ctx.ellipse(30, -96, 18, 26, -0.5, 0, 7);
  ctx.fill();
  ctx.fillStyle = 'rgba(80,0,10,0.18)';
  ctx.beginPath();
  ctx.ellipse(48, -70, 16, 28, 0.4, 0, 7);
  ctx.fill();
  ctx.fillStyle = '#f8f4ec';
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.arc(16 + i * 12, -36, 8, 0, 7);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.ellipse(34, -112, 18, 11, -0.35, 0, 7);
  ctx.fill();
  ctx.fillStyle = '#f0c14a';
  rr(12, -66, 66, 11, 4); ctx.fill();
  ctx.fillStyle = '#d42030';
  ctx.beginPath();
  ctx.arc(44, -60, 5.5, 0, 7);
  ctx.fill();
  ctx.fillStyle = '#fff6d0';
  ctx.beginPath();
  ctx.arc(44, -60, 2.2, 0, 7);
  ctx.fill();

  const hy = pose.win ? -62 : 0;
  const sleeve = (x0, y0, x1, y1) => {
    const yb = y1 + hy;
    ctx.strokeStyle = '#f0cc6e';
    ctx.lineWidth = 18;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, yb);
    ctx.stroke();
    ctx.strokeStyle = '#fffaf2';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(x0 * 0.7 + x1 * 0.3, y0 * 0.7 + yb * 0.3);
    ctx.lineTo(x0 * 0.42 + x1 * 0.58, y0 * 0.42 + yb * 0.58);
    ctx.stroke();
    ctx.fillStyle = '#f3c4a0';
    ctx.beginPath();
    ctx.arc(x1, yb, 8, 0, 7);
    ctx.fill();
    ctx.strokeStyle = '#d09a78';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  };
  sleeve(32, -100, 0, -82);
  sleeve(40, -88, 4, -62);

  ctx.fillStyle = '#f6c9a6';
  ctx.beginPath();
  ctx.arc(40, -138, 23, 0, 7);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(58, -136, 6, 8, 0.3, 0, 7);
  ctx.fill();
  ctx.strokeStyle = '#e4ae8c';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.fillStyle = '#7a4a28';
  ctx.beginPath();
  ctx.moveTo(22, -132);
  ctx.quadraticCurveTo(6, -118, 14, -104);
  ctx.quadraticCurveTo(28, -94, 46, -112);
  ctx.quadraticCurveTo(34, -124, 26, -148);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#8d5a34';
  ctx.beginPath();
  ctx.ellipse(24, -126, 11, 5.5, -0.35, 0, 7);
  ctx.fill();
  ctx.fillStyle = '#f0b48e';
  ctx.beginPath();
  ctx.ellipse(16, -132, 8, 5.5, 0.15, 0, 7);
  ctx.fill();
  const es = pose.fear ? 1.28 : 1;
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.ellipse(26, -142, 6.2, 6.6 * es, 0, 0, 7);
  ctx.fill();
  ctx.fillStyle = '#1a120c';
  ctx.beginPath();
  ctx.arc(24, -142, 3.1, 0, 7);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(23, -143.4, 1.2, 0, 7);
  ctx.fill();
  ctx.strokeStyle = '#5a3216';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(16, -150);
  ctx.quadraticCurveTo(24, pose.fear ? -156 : -148, 34, -148);
  ctx.stroke();
  if (pose.win) {
    ctx.strokeStyle = '#6a3a1c';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(22, -124, 6, 0.2, Math.PI - 0.2);
    ctx.stroke();
  }
  ctx.fillStyle = '#f2c44e';
  ctx.beginPath();
  ctx.moveTo(18, -156);
  ctx.lineTo(20, -176);
  ctx.lineTo(30, -158);
  ctx.lineTo(38, -182);
  ctx.lineTo(46, -158);
  ctx.lineTo(56, -174);
  ctx.lineTo(58, -154);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#b88616';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.fillStyle = '#e23b3b';
  ctx.beginPath();
  ctx.arc(38, -168, 3.2, 0, 7);
  ctx.fill();
  ctx.fillStyle = '#3b7de2';
  ctx.beginPath();
  ctx.arc(26, -164, 2.2, 0, 7);
  ctx.fill();
  ctx.restore();
}

function drawRock(rk) {
  if (window.Look && Look.rocks && Look.rocks.length) {
    const spr = rk.gold
      ? Look.gold[(Math.floor(time * 7 + rk.seed) % Look.gold.length + Look.gold.length) % Look.gold.length]
      : Look.rocks[(rk.seed >>> 0) % Look.rocks.length];
    const d = Math.max(8, rk.r * 2.85);
    ctx.save();
    ctx.translate(rk.x, rk.y);
    ctx.rotate(rk.rot * 0.2);
    ctx.drawImage(spr, -d / 2, -d / 2, d, d);
    ctx.restore();
    return;
  }
  const sprs = rockSprites;
  if (!sprs.length) return;
  const idx = rk.gold ? 4 + ((rk.seed >>> 0) % 2) : ((rk.seed >>> 0) % 4);
  const spr = sprs[idx] || sprs[0];
  const d = Math.max(4, rk.r * 2.25);
  ctx.save();
  ctx.translate(rk.x, rk.y);
  ctx.rotate(rk.rot * 0.15);
  if (rk.gold) ctx.scale(0.72 + 0.28 * Math.abs(Math.sin(time * 2.2 + rk.seed)), 1);
  ctx.drawImage(spr, -d / 2, -d / 2, d, d);
  ctx.restore();
}

function drawMeter() {
  const x = L.boardX;
  const w = Math.max(40, L.dropX - L.boardX - 12);
  const y = L.meterY;
  const h = 16;
  rr(x, y, w, h, 8);
  const g = ctx.createLinearGradient(x, y, x + w, y);
  g.addColorStop(0, '#3dce4a');
  g.addColorStop(GREEN, '#7adf45');
  g.addColorStop(0.48, '#f0d040');
  g.addColorStop(0.62, '#f07828');
  g.addColorStop(1, '#e23b32');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = '#a87418';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.fillRect(x + 6, y + 3, w * GREEN - 8, 3);
  const kx = clamp(beamX(), x + 8, x + w - 8);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath();
  ctx.arc(kx, y + h / 2 + 1, 9, 0, 7);
  ctx.fill();
  const kg = ctx.createRadialGradient(kx - 2, y + 4, 1, kx, y + h / 2, 9);
  kg.addColorStop(0, '#ffffff');
  kg.addColorStop(1, '#d5d8e0');
  ctx.fillStyle = kg;
  ctx.beginPath();
  ctx.arc(kx, y + h / 2, 8, 0, 7);
  ctx.fill();
  ctx.strokeStyle = '#f0c14a';
  ctx.lineWidth = 2;
  ctx.stroke();
}

function drawBeam() {
  const x = beamX();
  const y0 = L.meterY + 14;
  const h = Math.max(8, L.boardY - y0);
  const w = Math.max(18, L.cell * 0.38);
  if (window.Look && Look.wood) {
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(x + 3, y0 + 6, w, h);
    ctx.drawImage(Look.wood, x - w * 0.08, y0, w, h);
    ctx.fillStyle = '#f0c14a';
    rr(x - w * 0.18, y0, w * 1.25, 8, 2); ctx.fill();
    rr(x - w * 0.18, y0 + h - 8, w * 1.25, 8, 2); ctx.fill();
  }
}

function drawBoard() {
  ctx.fillStyle = '#6a4328';
  rr(L.boardX - 8, L.boardY - 8, L.boardW + 16, L.boardH + 16, 12);
  ctx.fill();
  const frame = ctx.createLinearGradient(0, L.boardY - 8, 0, L.boardY + 10);
  frame.addColorStop(0, '#f0c56a');
  frame.addColorStop(1, '#c48a32');
  ctx.fillStyle = frame;
  rr(L.boardX - 5, L.boardY - 5, L.boardW + 10, L.boardH + 10, 10);
  ctx.fill();
  const hi = preview ? new Set(preview.cells.map((p) => p.r * COLS + p.c)) : null;
  const hinted = hint ? new Set(hint.map((p) => p.r * COLS + p.c)) : null;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const x = L.boardX + c * L.cell;
      const y = L.boardY + r * L.cell;
      const slot = ctx.createLinearGradient(x, y, x, y + L.cell);
      slot.addColorStop(0, '#b7b1c0');
      slot.addColorStop(0.2, '#f4f1f7');
      slot.addColorStop(1, '#ddd8e4');
      ctx.fillStyle = slot;
      rr(x + 1.5, y + 1.5, L.cell - 3, L.cell - 3, L.cell * 0.22);
      ctx.fill();
      ctx.fillStyle = 'rgba(50,40,60,0.18)';
      rr(x + 4, y + 3, L.cell - 8, L.cell * 0.22, 6);
      ctx.fill();
      const t = board[r][c];
      if (!t || !tileSprites[t.type]) continue;
      const pulse = hinted && hinted.has(r * COLS + c) ? 1 + Math.sin(time * 6 + c) * 0.045 : 1;
      const sh = t.shake ? Math.sin(t.shake * 36) * t.shake * 4 : 0;
      ctx.save();
      ctx.translate(x + L.cell / 2 + sh, y + L.cell / 2 + (t.yOff || 0));
      ctx.scale(pulse, pulse);
      ctx.drawImage(tileSprites[t.type], -L.cell / 2, -L.cell / 2, L.cell, L.cell);
      if (hi && hi.has(r * COLS + c)) {
        ctx.fillStyle = 'rgba(255,255,255,0.38)';
        rr(-L.cell / 2 + 4, -L.cell / 2 + 4, L.cell - 8, L.cell - 8, 8);
        ctx.fill();
      }
      ctx.restore();
    }
  }
  if (preview && preview.kind === 'bomb') {
    const o = cellCenter(preview.origin.c, preview.origin.r);
    ctx.strokeStyle = 'rgba(255,220,80,0.9)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(o.x, o.y, preview.rad * L.cell + L.cell * 0.2, 0, 7);
    ctx.stroke();
  }
  if (preview && preview.kind === 'line') {
    const y = L.boardY + preview.origin.r * L.cell;
    ctx.fillStyle = 'rgba(255,220,80,0.22)';
    ctx.fillRect(L.boardX, y, L.boardW, L.cell);
  }
}

function drawTrim(x, y, w) {
  const g = ctx.createLinearGradient(x, y, x, y + 12);
  g.addColorStop(0, '#ffe09a');
  g.addColorStop(0.5, '#e09a28');
  g.addColorStop(1, '#a86810');
  ctx.fillStyle = g;
  rr(x, y, w, 12, 4);
  ctx.fill();
  const gems = ['#e23b3b', '#2db84a', '#3b7de2', '#f0c14a'];
  for (let i = 12; i < w - 8; i += 16) {
    ctx.fillStyle = gems[((i / 16) | 0) % gems.length];
    ctx.beginPath();
    ctx.arc(x + i, y + 6, 3, 0, 7);
    ctx.fill();
  }
}

function bricksOn(g, x, y, w, h, colors, bh, bw) {
  if (!(w > 1) || !(h > 1)) return;
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.fillStyle = colors[colors.length - 1];
  g.fillRect(x, y, w, h);
  const gap = 3;
  let row = 0;
  for (let yy = y - bh; yy < y + h; yy += bh + gap, row++) {
    const off = (row % 2) * (bw * 0.5);
    for (let xx = x - bw + off; xx < x + w; xx += bw + gap) {
      const n = hash(Math.round(xx), row);
      g.fillStyle = colors[n % (colors.length - 1)];
      g.fillRect(xx + 1, yy + 1, bw - 1, bh - 1);
      g.fillStyle = 'rgba(255,255,255,0.2)';
      g.fillRect(xx + 1, yy + 1, bw - 1, 3);
      g.fillStyle = 'rgba(0,0,0,0.18)';
      g.fillRect(xx + 1, yy + bh - 4, bw - 1, 3);
    }
  }
  g.restore();
}

function ensureBackdrop() {
  if (!L) return;
  const key = [L.w, L.h, DPR, L.boardX, L.boardY, L.ledgeY, L.dropX, L.chamberTop, L.cell].join('|');
  if (key === backdropKey && backdrop) return;
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(L.w * DPR));
  c.height = Math.max(1, Math.ceil(L.h * DPR));
  const g = c.getContext('2d');
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  bricksOn(g, 0, 0, L.w, L.h, SAND, 18, 40);
  bricksOn(g, L.side, L.tunnelTop, L.w - L.side * 2, Math.max(1, L.ledgeY - L.tunnelTop), SAND, 16, 36);
  bricksOn(g, L.dropX, L.tunnelTop, Math.max(1, L.w - L.side - L.dropX), Math.max(1, L.chamberTop - L.tunnelTop), DARKB, 16, 32);
  bricksOn(g, L.boardX, L.chamberTop, L.boardW, Math.max(1, L.boardY - L.chamberTop), DARKB, 15, 32);
  g.fillStyle = '#b88848';
  g.fillRect(L.boardX, L.ledgeY, Math.max(0, L.dropX - L.boardX), 18);
  bricksOn(g, L.boardX, L.ledgeY, Math.max(1, L.dropX - L.boardX), 14, SAND, 12, 28);
  const wash = g.createLinearGradient(0, 0, L.w * 0.8, L.h * 0.45);
  wash.addColorStop(0, 'rgba(255, 226, 170, 0.18)');
  wash.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = wash;
  g.fillRect(0, 0, L.w, L.h * 0.6);
  const lintelH = Math.max(22, (L.ledgeY - L.tunnelTop) * 0.28);
  bricksOn(g, L.side, L.tunnelTop, L.w - L.side * 2, lintelH, ['#c9965c', '#b07d42', '#8d5e30', '#6a4522', '#4a3018'], 20, 46);
  const shade = g.createLinearGradient(0, L.tunnelTop + lintelH, 0, L.ledgeY);
  shade.addColorStop(0, 'rgba(40,18,8,0.28)');
  shade.addColorStop(1, 'rgba(40,18,8,0)');
  g.fillStyle = shade;
  g.fillRect(L.side, L.tunnelTop + lintelH, L.w - L.side * 2, Math.max(1, L.ledgeY - L.tunnelTop - lintelH));
  backdrop = c;
  backdropKey = key;
}

function draw() {
  if (!L) return;
  bakeTiles();
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.clearRect(0, 0, L.w, L.h);
  if (shake) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);

  ensureBackdrop();
  if (backdrop) ctx.drawImage(backdrop, 0, 0, L.w, L.h);

  drawSnake('tunnel');

  ctx.fillStyle = '#e8b45a';
  ctx.fillRect(L.boardX, L.ledgeY + 10, L.dropX - L.boardX, 6);

  const roomH = L.chamberBot - L.chamberTop;
  const pose = {
    lean: state === 'play' ? 0.35 + Math.sin(time * 5) * 0.12 : (state === 'title' ? 0.4 : 0.15),
    hop: (state === 'winning' || state === 'won') ? Math.abs(Math.sin(animT * 9)) * 16 : 0,
    fear: (state === 'losing' || state === 'lost' || (state === 'play' && snakeT > 0.8)) ? 1 : 0,
    win: state === 'winning' || state === 'won' ? 1 : 0,
  };
  if (state === 'losing' || state === 'lost') pose.lean = -0.2;

  for (const rk of rocks) {
    if (rk.y < L.boardY) {
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.beginPath();
      ctx.ellipse(rk.x + 2, rk.y + rk.r * 0.75, rk.r * 0.8, rk.r * 0.35, 0, 0, 7);
      ctx.fill();
      drawRock(rk);
    }
  }

  drawBeam();
  const bx = beamX();
  let anchor = bx + Math.max(16, L.cell * 0.36);
  if (state === 'winning' || state === 'won') {
    anchor = L.boardX + L.boardW * 0.4;
    pose.lean = 0;
  } else if (state === 'losing' || state === 'lost') {
    anchor = Math.min(L.boardX + L.boardW - 70, bx + L.cell * 1.1);
  }
  let kh = Math.min(roomH * 0.98, 210);
  const roomW = L.boardX + L.boardW - anchor - 6;
  if (kh * 0.55 > roomW) kh *= roomW / (kh * 0.55);
  kh = Math.max(80, kh);
  drawKing(anchor, L.chamberBot + 2, kh, pose);
  drawSnake('drop');

  if (state === 'winning' || state === 'won') {
    const drop = Math.min(1, animT / 0.4);
    const x = L.dropX - 2;
    const y1 = L.tunnelTop + 8 + drop * (L.ledgeY - L.tunnelTop);
    ctx.fillStyle = '#9aa3b2';
    for (let i = 0; i < 5; i++) ctx.fillRect(x + i * 7, L.tunnelTop, 4, y1 - L.tunnelTop);
    ctx.fillStyle = '#e6ebf2';
    ctx.fillRect(x - 3, y1 - 8, 40, 8);
  }

  drawTrim(L.boardX, L.boardY - 18, L.boardW);
  drawMeter();
  drawBoard();

  for (const rk of rocks) {
    if (rk.y >= L.boardY) drawRock(rk);
  }
  for (const g of ghosts) {
    const a = Math.max(0, g.life / g.max);
    const spr = tileSprites[g.type];
    if (!spr) continue;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(g.x, g.y);
    const sc = 1 + (1 - a) * 0.45;
    ctx.scale(sc, sc);
    ctx.drawImage(spr, -L.cell / 2, -L.cell / 2, L.cell, L.cell);
    ctx.restore();
  }
  for (const p of particles) {
    const a = 1 - p.age / p.life;
    if (!(a > 0) || !(p.s > 0)) continue;
    ctx.globalAlpha = Math.min(1, a);
    if (p.kind === 'spark' && window.Look && Look.spark) {
      const d = Math.max(6, p.s * a * 3.2);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.age * 6);
      ctx.drawImage(Look.spark, -d / 2, -d / 2, d, d);
      ctx.restore();
    } else if (p.kind === 'dust' && window.Look && Look.dust) {
      const d = Math.max(8, p.s * (1.2 + p.age * 4));
      ctx.drawImage(Look.dust, p.x - d / 2, p.y - d / 2, d, d);
    } else {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(0.4, p.s * a), 0, 7);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;

  ctx.textAlign = 'center';
  ctx.font = '900 18px "Arial Black", "Trebuchet MS", sans-serif';
  for (const f of floats) {
    ctx.globalAlpha = Math.max(0, 1 - f.age / f.life);
    ctx.fillStyle = '#3a2208';
    ctx.fillText(f.text, f.x + 1, f.y + 1);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;

  const vig = ctx.createRadialGradient(L.w / 2, L.h * 0.42, L.h * 0.2, L.w / 2, L.h * 0.5, L.h * 0.72);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(18,8,2,0.38)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, L.w, L.h);

  const danger = state === 'play'
    ? clamp((snakeT - 0.68) / 0.32, 0, 1)
    : (state === 'losing' || state === 'lost' ? 1 : 0);
  if (danger > 0) {
    const g = ctx.createRadialGradient(L.w / 2, L.h * 0.4, L.h * 0.2, L.w / 2, L.h * 0.45, L.h * 0.72);
    g.addColorStop(0, 'rgba(80,0,0,0)');
    g.addColorStop(1, 'rgba(120,10,8,' + (0.5 * danger) + ')');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, L.w, L.h);
  }

  if (state === 'play' || state === 'winning' || state === 'losing') {
    ctx.textAlign = 'left';
    ctx.font = '800 14px "Trebuchet MS", Verdana, sans-serif';
    ctx.fillStyle = 'rgba(255,236,200,0.92)';
    ctx.fillText('Lv ' + (levelIndex + 1), 12, sat + 24);
    if (introT > 0 && state === 'play') {
      ctx.globalAlpha = introT < 0.45 ? introT / 0.45 : 1;
      ctx.textAlign = 'center';
      ctx.font = '900 22px "Arial Black", "Trebuchet MS", sans-serif';
      ctx.fillStyle = '#3a2208';
      ctx.fillText('Level ' + (levelIndex + 1), L.w / 2 + 1, L.tunnelTop + 27);
      ctx.fillStyle = '#ffe08a';
      ctx.fillText('Level ' + (levelIndex + 1), L.w / 2, L.tunnelTop + 26);
      ctx.font = '700 15px "Trebuchet MS", Verdana, sans-serif';
      ctx.fillStyle = '#fff6e4';
      ctx.fillText(level.name, L.w / 2, L.tunnelTop + 46);
      ctx.globalAlpha = 1;
    }
  }
}

function guard(err) {
  console.error(err);
}

function frame(now) {
  const dt = Math.min(0.033, (now - frame.last) / 1000 || 0);
  frame.last = now;
  try {
    if (!document.hidden && L) update(dt);
  } catch (err) { guard(err); }
  try {
    draw();
  } catch (err) { guard(err); }
  requestAnimationFrame(frame);
}
frame.last = performance.now();

function eventPos(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (e.clientX - rect.left) * L.w / rect.width,
    y: (e.clientY - rect.top) * L.h / rect.height,
  };
}

function cellAt(x, y) {
  const c = Math.floor((x - L.boardX) / L.cell);
  const r = Math.floor((y - L.boardY) / L.cell);
  if (c < 0 || r < 0 || c >= COLS || r >= ROWS) return null;
  return { c, r };
}

canvas.addEventListener('pointerdown', (e) => {
  if (!L) return;
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* Android Chrome throws NotFoundError when the touch pointer is not active yet */ }
  try {
    unlockAudio();
    const p = eventPos(e);
    if (state !== 'play') { preview = null; return; }
    const cell = cellAt(p.x, p.y);
    if (!cell || !board[cell.r] || !board[cell.r][cell.c]) { preview = null; return; }
    const g = flood(cell.c, cell.r);
    if (g.length < 3) {
      board[cell.r][cell.c].shake = 1;
      sfx.no();
      preview = null;
      return;
    }
    const planned = plan(g, cell);
    preview = planned;
    commit(planned.cells, planned.kind);
    preview = null;
  } catch (err) { guard(err); }
});

canvas.addEventListener('pointerup', () => { preview = null; });
canvas.addEventListener('pointercancel', () => { preview = null; });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
stage.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });

muteBtn.addEventListener('click', () => {
  progress.sound = !progress.sound;
  save();
  renderMute();
  if (progress.sound) { unlockAudio(); sfx.click(); }
});

playBtn.addEventListener('click', () => {
  unlockAudio();
  sfx.click();
  startLevel(progress.current - 1);
});

menuBtn.addEventListener('click', () => {
  sfx.click();
  startTitle();
});

window.addEventListener('resize', fit);
if (window.visualViewport) window.visualViewport.addEventListener('resize', fit);
document.addEventListener('visibilitychange', () => { frame.last = performance.now(); });

window.addEventListener('error', (e) => { guard(e.error || e.message); });
window.addEventListener('unhandledrejection', (e) => { guard(e.reason); });

window.game = {
  stats() {
    return {
      state, beamFrac, snakeT, escaped, total,
      level: levelIndex + 1,
      unlocked: progress.unlocked,
      current: progress.current,
      flowT, rocks: rocks.length,
      inBoard: rocks.filter((rk) => rk.y >= L.boardY).length,
      name: level && level.name,
    };
  },
  groups() { return findGroups(3); },
  center(c, r) {
    const rect = canvas.getBoundingClientRect();
    const x = L.boardX + (c + 0.5) * L.cell;
    const y = L.boardY + (r + 0.5) * L.cell;
    return {
      x: rect.left + (x / L.w) * rect.width,
      y: rect.top + (y / L.h) * rect.height,
    };
  },
  debugSnake(t) { snakeT = t; },
};

load();
renderMute();
fit();
startTitle();
requestAnimationFrame(frame);
