// Pulsebound — core: canvas, utils, save, input, UI helpers, FX, backgrounds.
'use strict';
const cv = document.getElementById('game');
const ctx = cv.getContext('2d', { alpha: false });
const glowA = document.createElement('canvas'), gA = glowA.getContext('2d');
const glowB = document.createElement('canvas'), gB = glowB.getContext('2d');
let W = 0, H = 0, DPR = 1, U = 1, UW = 1280; // UI space: 720 tall, UW wide
const DEV = /[?&]dev/.test(location.search);
const FONT_D = "'Orbitron', 'Segoe UI', Roboto, Arial, sans-serif";
const FONT_B = "'Rajdhani', 'Segoe UI', Roboto, Arial, sans-serif";

function resize() {
  const w = Math.max(320, window.innerWidth), h = Math.max(200, window.innerHeight);
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  if (w * h * DPR * DPR > 2.4e6) DPR = Math.sqrt(2.4e6 / (w * h));
  W = cv.width = Math.round(w * DPR); H = cv.height = Math.round(h * DPR);
  cv.style.width = w + 'px'; cv.style.height = h + 'px';
  glowA.width = Math.max(1, W >> 2); glowA.height = Math.max(1, H >> 2);
  glowB.width = Math.max(1, W >> 3); glowB.height = Math.max(1, H >> 3);
  U = H / 720; UW = W / U;
}
window.addEventListener('resize', resize);
resize();

// ---------- utils ----------
const rand = (a, b) => a + Math.random() * (b - a);
const randi = (a, b) => Math.floor(rand(a, b + 1));
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const angTo = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
const easeOut = t => 1 - Math.pow(1 - t, 3);
const frac = x => x - Math.floor(x);
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
function hexA(hex, a) { const n = parseInt(hex.slice(1), 16); return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')'; }
function segDist(px, py, x1, y1, x2, y2) { const dx = x2 - x1, dy = y2 - y1, l = dx * dx + dy * dy || 1; const t = clamp(((px - x1) * dx + (py - y1) * dy) / l, 0, 1); return Math.hypot(px - (x1 + dx * t), py - (y1 + dy * t)); }
function angDiff(a, b) { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; }

// ---------- save ----------
const SAVE_KEY = 'pulsebound-v1';
function defaultSave() {
  return { v: 1, vinyl: 0, meta: { heart: 0, metro: 0, magnet: 0, reroll: 0, second: 0 }, kits: { basic: true }, kit: 'basic',
    tapes: [], seenTapes: [], best: { district: 0, room: 0, score: 0, combo: 0 }, runs: 0, wins: 0, deaths: 0, tutorialDone: false, introSeen: false,
    settings: { music: 0.8, sfx: 0.9, offset: 0, assist: false, shake: true, glow: true } };
}
function loadSave() {
  const d = defaultSave();
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
    if (!s) return d;
    return Object.assign(d, s, { meta: Object.assign(d.meta, s.meta || {}), kits: Object.assign(d.kits, s.kits || {}), best: Object.assign(d.best, s.best || {}), settings: Object.assign(d.settings, s.settings || {}) });
  } catch (e) { return d; }
}
let save = loadSave();
function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {} }
function applySettings() { SND.setVolumes(save.settings.music, save.settings.sfx); SND.offsetMs = save.settings.offset; }
applySettings();
function unlockTape(id) { if (!save.tapes.includes(id)) { save.tapes.push(id); persist(); return true; } return false; }

// ---------- input ----------
const IN = { keys: new Set(), pressed: new Set(), actions: [], taps: [], mouse: { x: 0, y: 0, wx: 0, wy: 0, aimT: -9, moved: false }, touch: false,
  joy: { id: null, cx: 0, cy: 0, x: 0, y: 0, dx: 0, dy: 0 }, btnDown: { attack: null, dash: null }, gestured: false, anyKey: false };
const GAME_KEYS = { KeyJ: 'attack', Space: 'attack', KeyK: 'dash', ShiftLeft: 'dash', ShiftRight: 'dash', KeyL: 'dash' };
function firstGesture() {
  SND.init();
  if (!IN.gestured) {
    IN.gestured = true;
    if (IN.touch) { try { const el = document.documentElement; if (el.requestFullscreen && !DEV) el.requestFullscreen({ navigationUI: 'hide' }).then(() => { try { screen.orientation.lock('landscape').catch(() => {}); } catch (e) {} }).catch(() => {}); } catch (e) {} }
  }
}
window.addEventListener('keydown', e => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
  firstGesture(); IN.anyKey = true;
  if (!e.repeat) { IN.pressed.add(e.code); const a = GAME_KEYS[e.code]; if (a) IN.actions.push({ type: a, t: e.timeStamp }); }
  IN.keys.add(e.code);
});
window.addEventListener('keyup', e => IN.keys.delete(e.code));
window.addEventListener('blur', () => IN.keys.clear());
cv.addEventListener('contextmenu', e => e.preventDefault());
function toUI(e) { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * DPR / U, y: (e.clientY - r.top) * DPR / U }; }
function touchLayout() { // in UI coords
  const s = 1;
  return { attack: { x: UW - 150 * s, y: 560, r: 78 }, dash: { x: UW - 300 * s, y: 625, r: 56 }, pause: { x: UW - 50, y: 46, r: 34 } };
}
cv.addEventListener('pointerdown', e => {
  e.preventDefault(); firstGesture();
  if (e.pointerType === 'touch') IN.touch = true; else if (e.pointerType === 'mouse') IN.touch = IN.touch && false;
  const p = toUI(e); const sc = topScene();
  try { cv.setPointerCapture(e.pointerId); } catch (er) {}
  if (sc && sc.gameControls) {
    const L = touchLayout();
    if (sc === TutorialScene && p.x > tutSkipRect().x && p.x < tutSkipRect().x + tutSkipRect().w && p.y > tutSkipRect().y && p.y < tutSkipRect().y + tutSkipRect().h) { IN.taps.push(p); return; }
    if (Math.hypot(p.x - L.pause.x, p.y - L.pause.y) < L.pause.r + 10) { IN.pressed.add('Escape'); return; }
    if (e.pointerType === 'touch') {
      if (Math.hypot(p.x - L.attack.x, p.y - L.attack.y) < L.attack.r + 30) { IN.actions.push({ type: 'attack', t: e.timeStamp }); IN.btnDown.attack = e.pointerId; return; }
      if (Math.hypot(p.x - L.dash.x, p.y - L.dash.y) < L.dash.r + 24) { IN.actions.push({ type: 'dash', t: e.timeStamp }); IN.btnDown.dash = e.pointerId; return; }
      if (p.x < UW * 0.5 && IN.joy.id === null) { IN.joy.id = e.pointerId; IN.joy.cx = p.x; IN.joy.cy = p.y; IN.joy.x = p.x; IN.joy.y = p.y; IN.joy.dx = IN.joy.dy = 0; return; }
      if (p.x >= UW * 0.5) { IN.actions.push({ type: 'attack', t: e.timeStamp }); IN.btnDown.attack = e.pointerId; return; }
      return;
    } else {
      IN.actions.push({ type: e.button === 2 ? 'dash' : 'attack', t: e.timeStamp }); IN.mouse.aimT = performance.now(); return;
    }
  }
  IN.taps.push(p);
});
cv.addEventListener('pointermove', e => {
  const p = toUI(e);
  if (e.pointerType === 'mouse') { IN.mouse.x = p.x; IN.mouse.y = p.y; IN.mouse.moved = true; IN.mouse.aimT = performance.now(); }
  if (e.pointerId === IN.joy.id) {
    let dx = p.x - IN.joy.cx, dy = p.y - IN.joy.cy; const m = Math.hypot(dx, dy), R = 70;
    if (m > R) { IN.joy.cx += dx - dx / m * R; IN.joy.cy += dy - dy / m * R; dx = dx / m * R; dy = dy / m * R; }
    IN.joy.x = p.x; IN.joy.y = p.y; IN.joy.dx = dx / R; IN.joy.dy = dy / R;
  }
});
function ptrUp(e) { if (e.pointerId === IN.joy.id) { IN.joy.id = null; IN.joy.dx = IN.joy.dy = 0; } if (IN.btnDown.attack === e.pointerId) IN.btnDown.attack = null; if (IN.btnDown.dash === e.pointerId) IN.btnDown.dash = null; }
cv.addEventListener('pointerup', ptrUp); cv.addEventListener('pointercancel', ptrUp);
document.addEventListener('touchmove', e => e.preventDefault(), { passive: false });
document.addEventListener('gesturestart', e => e.preventDefault());
function moveInput() {
  let x = 0, y = 0; const k = IN.keys;
  if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1; if (k.has('KeyD') || k.has('ArrowRight')) x += 1;
  if (k.has('KeyW') || k.has('ArrowUp')) y -= 1; if (k.has('KeyS') || k.has('ArrowDown')) y += 1;
  if (IN.joy.id !== null) { x += IN.joy.dx; y += IN.joy.dy; }
  const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; }
  if (m < 0.18) return { x: 0, y: 0 };
  return { x, y };
}
const isPressed = (...codes) => codes.some(c => IN.pressed.has(c));
const confirmPressed = () => isPressed('Enter', 'Space', 'KeyJ', 'NumpadEnter');
const backPressed = () => isPressed('Escape', 'Backspace');

// ---------- scenes ----------
const sceneStack = [];
function topScene() { return sceneStack[sceneStack.length - 1]; }
function setScene(s) { IN.pressed.clear(); IN.taps.length = 0; while (sceneStack.length) { const o = sceneStack.pop(); o.exit && o.exit(); } sceneStack.push(s); s.enter && s.enter(); IN.actions.length = 0; }
function pushScene(s) { IN.pressed.clear(); IN.taps.length = 0; const t = topScene(); t && t.pause && t.pause(); sceneStack.push(s); s.enter && s.enter(); IN.actions.length = 0; }
function popScene() { const o = sceneStack.pop(); o && o.exit && o.exit(); const t = topScene(); t && t.resume && t.resume(); IN.actions.length = 0; IN.taps.length = 0; }
let fade = { a: 0, target: 0, cb: null };
function fadeTo(cb) { if (fade.cb) return; fade.target = 1; fade.cb = cb; }

// ---------- UI helpers ----------
function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
function text(str, x, y, size, color, align = 'left', font = FONT_B, weight = 700) {
  ctx.font = weight + ' ' + size + 'px ' + font; ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillText(str, x, y);
}
function glowText(str, x, y, size, color, align = 'center', font = FONT_D, blur = 18, weight = 800) {
  ctx.save(); ctx.font = weight + ' ' + size + 'px ' + font; ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.shadowColor = color; ctx.shadowBlur = blur; ctx.fillStyle = color; ctx.fillText(str, x, y);
  ctx.shadowBlur = 0; ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fillText(str, x, y); ctx.restore();
}
function wrap(str, maxW, size, font = FONT_B, weight = 600) {
  ctx.font = weight + ' ' + size + 'px ' + font; const words = str.split(' '), lines = []; let cur = '';
  for (const w of words) { const t = cur ? cur + ' ' + w : w; if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; }
  if (cur) lines.push(cur); return lines;
}
function panel(x, y, w, h, color = '#ff3d9a', alpha = 0.82, r = 14) {
  ctx.save(); rr(ctx, x, y, w, h, r); ctx.fillStyle = 'rgba(8,4,20,' + alpha + ')'; ctx.fill();
  ctx.lineWidth = 2; ctx.strokeStyle = hexA(color, 0.9); ctx.shadowColor = color; ctx.shadowBlur = 14; ctx.stroke(); ctx.restore();
}
class Menu {
  constructor() { this.focus = 0; this.items = []; this.hover = -1; }
  begin() { this.items = []; }
  add(it) { this.items.push(it); return it; }
  handle() {
    const n = this.items.length; if (!n) return;
    if (this.focus >= n) this.focus = n - 1;
    const step = d => { let i = this.focus; for (let k = 0; k < n; k++) { i = (i + d + n) % n; if (!this.items[i].disabled) break; } if (i !== this.focus) SND.sfx('ui'); this.focus = i; };
    if (isPressed('ArrowDown', 'KeyS', 'ArrowRight', 'KeyD', 'Tab')) step(1);
    if (isPressed('ArrowUp', 'KeyW', 'ArrowLeft', 'KeyA')) step(-1);
    if (IN.mouse.moved) { for (let i = 0; i < n; i++) { const it = this.items[i]; if (IN.mouse.x > it.x && IN.mouse.x < it.x + it.w && IN.mouse.y > it.y && IN.mouse.y < it.y + it.h) { if (this.focus !== i && !it.disabled) { this.focus = i; } } } }
    for (const t of IN.taps) {
      for (let i = 0; i < n; i++) { const it = this.items[i]; if (t.x > it.x && t.x < it.x + it.w && t.y > it.y && t.y < it.y + it.h) {
        if (it.disabled) { SND.sfx('miss'); break; }
        if (it.tapFocusFirst && this.focus !== i) { this.focus = i; SND.sfx('ui'); break; }
        this.focus = i; SND.sfx('uiok'); it.act && it.act(); IN.taps.length = 0; return; } }
    }
    if (confirmPressed()) { const it = this.items[this.focus]; if (it && !it.disabled) { SND.sfx('uiok'); it.act && it.act(); } else SND.sfx('miss'); }
  }
  draw(color = '#ff3d9a') {
    const bp = beatPulse();
    this.items.forEach((it, i) => {
      if (it.custom) return it.custom(it, i === this.focus);
      const f = i === this.focus;
      ctx.save(); rr(ctx, it.x, it.y, it.w, it.h, 12);
      ctx.fillStyle = 'rgba(10,6,24,0.88)'; ctx.fill(); if (f) { ctx.fillStyle = hexA(color, 0.18 + bp * 0.1); ctx.fill(); }
      ctx.lineWidth = f ? 3 : 1.5; ctx.strokeStyle = it.disabled ? 'rgba(255,255,255,0.15)' : f ? color : hexA(color, 0.45);
      if (f) { ctx.shadowColor = color; ctx.shadowBlur = 18; } ctx.stroke(); ctx.restore();
      const cy = it.sub ? it.y + it.h * 0.38 : it.y + it.h / 2;
      text(it.label, it.x + (it.align === 'left' ? 22 : it.w / 2), cy, it.size || 26, it.disabled ? 'rgba(255,255,255,0.35)' : '#fff', it.align === 'left' ? 'left' : 'center', FONT_D, 700);
      if (it.sub) text(it.sub, it.x + (it.align === 'left' ? 22 : it.w / 2), it.y + it.h * 0.72, 18, it.disabled ? 'rgba(255,255,255,0.3)' : 'rgba(255,255,255,0.7)', it.align === 'left' ? 'left' : 'center', FONT_B, 600);
      if (it.right) text(it.right, it.x + it.w - 20, it.y + it.h / 2, 22, it.rightColor || '#ffd23d', 'right', FONT_D, 700);
    });
  }
}
function beatPulse() { const f = frac(SND.beat()); return Math.pow(1 - f, 3); }
function vinylIcon(x, y, r, spin = 0) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(spin);
  ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, 0, r * 0.75, 0, 7); ctx.stroke();
  ctx.fillStyle = '#ffd23d'; ctx.beginPath(); ctx.arc(0, 0, r * 0.38, 0, 7); ctx.fill();
  ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(0, 0, r * 0.1, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(r * 0.05, -r * 0.33, r * 0.1, r * 0.2); ctx.restore();
}
function drawPad(x, y, s, code, color, lit = 0, dim = false) {
  ctx.save(); rr(ctx, x, y, s, s, s * 0.18);
  const gr = ctx.createLinearGradient(x, y, x, y + s); gr.addColorStop(0, hexA(color, dim ? 0.12 : 0.35 + lit * 0.5)); gr.addColorStop(1, hexA(color, dim ? 0.05 : 0.12 + lit * 0.3));
  ctx.fillStyle = gr; ctx.fill(); ctx.lineWidth = Math.max(1.5, s * 0.04); ctx.strokeStyle = dim ? hexA(color, 0.3) : color;
  if (!dim) { ctx.shadowColor = color; ctx.shadowBlur = 8 + lit * 18; } ctx.stroke(); ctx.restore();
  text(code, x + s / 2, y + s / 2 + 1, Math.round(s * (code.length > 3 ? 0.26 : 0.32)), dim ? 'rgba(255,255,255,0.4)' : '#fff', 'center', FONT_D, 800);
}

// ---------- FX (world space) ----------
const FX = { parts: [], rings: [], texts: [], slashes: [] };
function spark(x, y, color, n = 8, spd = 260, size = 4, life = 0.5, spread = Math.PI * 2, dir = 0) {
  for (let i = 0; i < n; i++) { if (FX.parts.length > 700) FX.parts.shift(); const a = dir + (Math.random() - 0.5) * spread, v = spd * (0.35 + Math.random() * 0.8);
    FX.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: life * (0.6 + Math.random() * 0.6), max: life, size: size * (0.6 + Math.random() * 0.8), color }); }
}
function ringFx(x, y, r0, r1, life, color, width = 4) { FX.rings.push({ x, y, r0, r1, life, max: life, color, width }); }
function floatText(x, y, str, color, size = 22, life = 0.8, vy = -70, tag) { if (tag) FX.texts = FX.texts.filter(t => t.tag !== tag); const o = { x, y, str, color, size, life, max: life, vy, tag }; FX.texts.push(o); return o; }
function updateFX(dt) {
  for (const p of FX.parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 1 - 3 * dt; p.vy *= 1 - 3 * dt; p.life -= dt; }
  FX.parts = FX.parts.filter(p => p.life > 0);
  for (const r of FX.rings) r.life -= dt; FX.rings = FX.rings.filter(r => r.life > 0);
  for (const t of FX.texts) { t.y += t.vy * dt; t.vy *= 1 - 2.5 * dt; t.life -= dt; } FX.texts = FX.texts.filter(t => t.life > 0);
  for (const s of FX.slashes) s.life -= dt; FX.slashes = FX.slashes.filter(s => s.life > 0);
}
function drawFX(c) {
  c.save(); c.globalCompositeOperation = 'lighter';
  for (const p of FX.parts) { const a = clamp(p.life / p.max, 0, 1); c.globalAlpha = a; c.fillStyle = p.color; const s = p.size * (0.5 + a * 0.5); c.fillRect(p.x - s / 2, p.y - s / 2, s, s); }
  for (const r of FX.rings) { const t = 1 - r.life / r.max; c.globalAlpha = (1 - t) * 0.9; c.strokeStyle = r.color; c.lineWidth = r.width * (1 - t * 0.6); c.beginPath(); c.arc(r.x, r.y, lerp(r.r0, r.r1, easeOut(t)), 0, Math.PI * 2); c.stroke(); }
  for (const s of FX.slashes) { const t = 1 - s.life / s.max; c.globalAlpha = (1 - t); c.strokeStyle = s.color; c.lineWidth = s.width * (1 - t * 0.5); c.lineCap = 'round';
    c.beginPath(); c.arc(s.x, s.y, s.r * (0.85 + t * 0.2), s.a - s.arc / 2, s.a + s.arc / 2); c.stroke();
    c.lineWidth = s.width * 0.35; c.strokeStyle = '#fff'; c.beginPath(); c.arc(s.x, s.y, s.r * (0.85 + t * 0.2), s.a - s.arc / 2.6, s.a + s.arc / 2.6); c.stroke(); }
  c.restore();
  for (const t of FX.texts) { const a = clamp(t.life / t.max * 1.6, 0, 1); c.globalAlpha = a; c.font = '800 ' + t.size + 'px ' + FONT_D; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.lineWidth = 4; c.strokeStyle = 'rgba(0,0,0,0.7)'; c.strokeText(t.str, t.x, t.y); c.fillStyle = t.color; c.fillText(t.str, t.x, t.y); }
  c.globalAlpha = 1;
}
function clearFX() { FX.parts.length = 0; FX.rings.length = 0; FX.texts.length = 0; FX.slashes.length = 0; }

// ---------- bloom ----------
function bloom(strength = 0.55) {
  if (!save.settings.glow) return;
  gA.globalCompositeOperation = 'copy'; gA.drawImage(cv, 0, 0, glowA.width, glowA.height);
  gB.globalCompositeOperation = 'copy'; gB.drawImage(glowA, 0, 0, glowB.width, glowB.height);
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'lighter'; ctx.imageSmoothingEnabled = true;
  ctx.globalAlpha = strength * 0.55; ctx.drawImage(glowA, 0, 0, W, H);
  ctx.globalAlpha = strength * 0.7; ctx.drawImage(glowB, 0, 0, W, H);
  ctx.restore();
}

// ---------- synthwave horizon background (title, hub, story) ----------
const CITY = (() => { const b = []; let x = 0; let seed = 7; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  while (x < 1) { const w = 0.012 + r() * 0.03; b.push({ x, w, h: 0.25 + r() * 0.75, win: r(), bin: Math.floor(r() * 24) + 2 }); x += w + 0.002; } return b; })();
function drawHorizon(pal, t, opts = {}) {
  const w = W, h = H, hy = h * (opts.horizon || 0.62), f = SND.freq, bp = beatPulse();
  const sky = ctx.createLinearGradient(0, 0, 0, hy); sky.addColorStop(0, pal.bg); sky.addColorStop(0.7, hexA(pal.b, 0.35)); sky.addColorStop(1, hexA(pal.a, 0.55));
  ctx.fillStyle = sky; ctx.fillRect(0, 0, w, hy);
  // stars
  ctx.fillStyle = 'rgba(255,255,255,0.6)'; for (let i = 0; i < 70; i++) { const sx = (i * 137.5 % 1) * w, sy = ((i * 61.8) % 1) * hy * 0.7; const tw = 0.5 + 0.5 * Math.sin(t * 2 + i); ctx.globalAlpha = 0.25 + tw * 0.5; ctx.fillRect(((i * 0.6180339 * 997) % 1) * w, ((i * 0.3819 * 613) % 1) * hy * 0.75, 2 * DPR, 2 * DPR); }
  ctx.globalAlpha = 1;
  // sun
  const sr = Math.min(w, h) * 0.22 * (1 + bp * 0.03), sx = w * (opts.sunX || 0.5), sy = hy - sr * 0.35;
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, w, hy); ctx.clip();
  const sg = ctx.createLinearGradient(0, sy - sr, 0, sy + sr); sg.addColorStop(0, pal.c); sg.addColorStop(0.55, pal.a); sg.addColorStop(1, pal.b);
  ctx.shadowColor = pal.a; ctx.shadowBlur = 60 * DPR; ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(sx, sy, sr, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0;
  ctx.fillStyle = pal.bg; for (let i = 0; i < 7; i++) { const yy = sy + sr * (0.1 + i * 0.14) + ((t * 18 * DPR) % (sr * 0.14)); ctx.fillRect(sx - sr, yy, sr * 2, sr * 0.025 * (1 + i * 0.6)); }
  ctx.restore();
  // equalizer skyline
  for (const b of CITY) {
    const lvl = f ? f[b.bin] / 255 : 0.3; const bh = hy * (0.12 + b.h * 0.26 + lvl * 0.22);
    const bx = b.x * w, bw = b.w * w;
    ctx.fillStyle = '#05020c'; ctx.fillRect(bx, hy - bh, bw, bh);
    ctx.fillStyle = hexA(pal.city[b.bin % 3], 0.85); ctx.fillRect(bx, hy - bh, bw, 2 * DPR);
    if (b.win > 0.35) { ctx.fillStyle = hexA(pal.city[(b.bin + 1) % 3], 0.35 + lvl * 0.5); const rows = Math.floor(bh / (10 * DPR)); for (let r = 1; r < rows; r++) { if ((r * 7 + b.bin) % 3 === 0) continue; ctx.fillRect(bx + bw * 0.25, hy - bh + r * 10 * DPR, bw * 0.18, 4 * DPR); ctx.fillRect(bx + bw * 0.6, hy - bh + r * 10 * DPR, bw * 0.18, 4 * DPR); } }
  }
  // floor grid
  const fg = ctx.createLinearGradient(0, hy, 0, h); fg.addColorStop(0, hexA(pal.b, 0.25)); fg.addColorStop(1, pal.bg);
  ctx.fillStyle = fg; ctx.fillRect(0, hy, w, h - hy);
  ctx.strokeStyle = hexA(pal.grid, 0.3 + bp * 0.3); ctx.lineWidth = 1.5 * DPR; ctx.beginPath();
  for (let i = -20; i <= 20; i++) { ctx.moveTo(w / 2 + i * w * 0.02, hy); ctx.lineTo(w / 2 + i * w * 0.18, h); }
  const sp = (t * 0.6) % 1; for (let i = 0; i < 12; i++) { const z = Math.pow((i + sp) / 12, 2.2); const y = hy + (h - hy) * z; ctx.moveTo(0, y); ctx.lineTo(w, y); }
  ctx.stroke();
  ctx.fillStyle = hexA(pal.a, 0.6 + bp * 0.4); ctx.fillRect(0, hy - 1 * DPR, w, 2 * DPR);
}
function vignette(strength = 0.55) {
  const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,' + strength + ')'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
}
function scanlines(a = 0.06) { ctx.fillStyle = 'rgba(0,0,0,' + a + ')'; for (let y = 0; y < H; y += 3 * DPR) ctx.fillRect(0, y, W, DPR); }
