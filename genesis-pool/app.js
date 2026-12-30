/* Genesis Pool phone app */
"use strict";
(() => {
const $ = (id) => document.getElementById(id);
const canvas = $("c");
const stage = $("stage");
const APP_VERSION = "1.0.0";

let world = null;
let speed = 1;
let selected = -1;
let hidden = document.hidden;
let catching = false;
let dpr = 1;
const CHART_H = 54;
const toastQueue = [];
let toastShown = null, toastT = 0;
let deferredInstall = null;
let lastSave = 0;
let saveTimer = 0;

// ---------------------------------------------------------------- storage
const DB_NAME = "genesis-pool", STORE = "saves", KEY = "world", LS_KEY = "genesis-pool-save";
function idb() {
  return new Promise((res, rej) => {
    if (!window.indexedDB) return rej(new Error("no idb"));
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => { r.result.createObjectStore(STORE); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function idbGet() {
  const db = await idb();
  return new Promise((res, rej) => {
    const tx = db.transaction(STORE, "readonly");
    const q = tx.objectStore(STORE).get(KEY);
    q.onsuccess = () => res(q.result || null);
    q.onerror = () => rej(q.error);
  });
}
async function idbPut(v) {
  const db = await idb();
  return new Promise((res, rej) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(v, KEY);
    tx.oncomplete = () => res(true);
    tx.onerror = () => rej(tx.error);
  });
}
async function loadSave() {
  let a = null, b = null;
  try { a = await idbGet(); } catch (e) { a = null; }
  try { const s = localStorage.getItem(LS_KEY); if (s) b = JSON.parse(s); } catch (e) { b = null; }
  if (a && b) return (b.savedAt || 0) > (a.savedAt || 0) ? b : a;
  return a || b;
}
let saving = false;
async function saveNow() {
  if (!world || catching || saving) return;
  saving = true;
  try {
    world.realCursor = Date.now();
    const data = serialize(world);
    data.savedAt = Date.now();
    try { await idbPut(data); } catch (e) { /* fall through to localStorage */ }
    try { localStorage.setItem(LS_KEY, JSON.stringify(data)); } catch (e) { /* quota */ }
    lastSave = Date.now();
  } finally { saving = false; }
}

// ---------------------------------------------------------------- sizing
function stageSize() {
  const r = stage.getBoundingClientRect();
  return { w: Math.max(1, Math.floor(r.width)), h: Math.max(1, Math.floor(r.height)) };
}
function fitCanvas() {
  dpr = Math.min(2, window.devicePixelRatio || 1);
  const { w, h } = stageSize();
  canvas.width = Math.floor(w * dpr);
  canvas.height = Math.floor(h * dpr);
  if (world && (Math.abs(world.W - w) > 1 || Math.abs(world.H - h) > 1)) resizeWorld(world, w, h);
}

// ---------------------------------------------------------------- boot
async function boot() {
  fitCanvas();
  const { w, h } = stageSize();
  let save = null;
  try { save = await loadSave(); } catch (e) { save = null; }
  let elapsed = 0;
  if (save) {
    try {
      world = deserialize(save, w, h);
      elapsed = Date.now() - (save.savedAt || Date.now());
    } catch (e) {
      console.warn("save could not be read", e);
      world = null;
    }
  }
  if (!world) {
    world = newWorld(Math.floor(Math.random() * 900000) + 100000, w, h);
    logEvent(world, "start", {});
    classify(world, false);
  }
  window.__gp = { get world() { return world; }, saveNow, serialize: () => serialize(world), version: APP_VERSION };
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if (elapsed > 60000 && owedSimSeconds(elapsed) >= 1) {
    await runCatchUp(elapsed);
  } else {
    world.realCursor = Date.now();
  }
  computeEnv(world);
  updateHud();
  await saveNow();
  maybeShowInstallHint();
}
window.__gpReady = boot();

async function runCatchUp(elapsed) {
  catching = true;
  const box = $("catch");
  box.hidden = false;
  $("catchTitle").textContent = "Your pool evolved for " + formatDuration(elapsed) + "…";
  $("catchSub").textContent = "Fast-forwarding " + Math.round(owedSimSeconds(elapsed) / 60) + " minutes of life";
  const orb = $("catchCanvas").getContext("2d");
  let p = 0;
  const anim = setInterval(() => {
    p += 0.05;
    orb.clearRect(0, 0, 180, 180);
    for (let i = 0; i < 9; i++) {
      const a = p * (0.6 + i * 0.13) + i;
      const rr = 30 + i * 6;
      orb.fillStyle = hueColor((i * 40 + p * 30) % 360, 65, 0.85);
      orb.beginPath();
      orb.arc(90 + Math.cos(a) * rr, 90 + Math.sin(a * 1.3) * rr * 0.8, 4 + (i % 3), 0, Math.PI * 2);
      orb.fill();
    }
  }, 40);
  const recap = await catchUp(world, elapsed, (f) => { $("catchBar").style.width = Math.round(f * 100) + "%"; });
  clearInterval(anim);
  box.hidden = true;
  catching = false;
  world.realCursor = Date.now();
  if (recap) showRecap(recap);
}

// ---------------------------------------------------------------- loop
let last = performance.now();
let acc = 0, hudT = 0, fpsSlow = 0, frameMs = 16;
function frame(now) {
  requestAnimationFrame(frame);
  if (hidden || catching || !world) { last = now; return; }
  const dtReal = Math.min(0.05, (now - last) / 1000);
  frameMs = frameMs * 0.9 + (now - last) * 0.1;
  last = now;
  acc += dtReal * 75 * speed;
  let maxSteps = speed >= 16 ? 22 : speed >= 4 ? 10 : 4;
  if (speed >= 16 && frameMs > 24) maxSteps = 10; // adaptive throttle
  if (speed >= 4 && frameMs > 34) maxSteps = Math.min(maxSteps, 5);
  const steps = Math.min(Math.floor(acc), maxSteps);
  acc = Math.max(0, Math.min(acc - steps, 30));
  const sdt = 1 / 30;
  world.pendingBorn = [];
  for (let i = 0; i < steps; i++) {
    world.realCursor = Date.now();
    const born = simulate(world, sdt);
    for (const b of born) toastQueue.push(b);
  }
  if (steps === 0) world.realCursor = Date.now();
  if (toastQueue.length > 4) toastQueue.splice(0, toastQueue.length - 4);
  const ctx = canvas.getContext("2d");
  if (ctx) renderWorld(ctx, now / 1000);
  hudT += dtReal;
  if (hudT > 0.25) { hudT = 0; updateHud(); updateCard(); }
  tickToast(dtReal);
  if (Date.now() - lastSave > 20000) saveNow();
}
requestAnimationFrame(frame);

function updateHud() {
  if (!world) return;
  let pop = 0;
  for (const c of world.creatures) if (c.alive) pop++;
  $("sGen").textContent = Math.max(world.maxGen, Math.floor(world.lineage || 1));
  $("sSp").textContent = world.species.filter((s) => !s.extinct && s.count > 0).length;
  $("sExt").textContent = world.extinctions;
  $("sPop").textContent = pop;
  const age = worldAgeDays(world);
  const se = seasonAt(world, Date.now());
  const day = Math.floor(age) + 1;
  $("worldline").textContent = "Day " + day + " · " + se.name + "";
  const light = daylightAt(Date.now());
  const hr = new Date().getHours();
  $("sClock").textContent = (light > 0.55 ? "☀ Day" : light > 0.25 ? "◐ Twilight" : "☾ Night");
  document.querySelectorAll(".spd").forEach((b) => b.classList.toggle("on", +b.dataset.speed === speed));
  const fp = $("followPill");
  if (world.followId > 0) {
    const c = world.creatures.find((k) => k.id === world.followId && k.alive);
    if (c) { fp.hidden = false; fp.textContent = "◎ Following " + (c.nick || speciesName(world.species.find((s) => s.id === c.sp))); }
    else { world.followId = -1; fp.hidden = true; }
  } else fp.hidden = true;
  const act = (world.active || []).filter((a) => world.time < a.until);
  const eb = $("eventBanner");
  if (act.length) { eb.hidden = false; const k = act[act.length - 1].kind; eb.textContent = EVENT_INFO[k].icon + " " + EVENT_INFO[k].name; }
  else eb.hidden = true;
}

function tickToast(dt) {
  const el = $("toast");
  if (toastShown === null && toastQueue.length) {
    toastShown = toastQueue.shift();
    toastT = 0;
    el.hidden = false;
    el.innerHTML = "New species: <b></b>";
    el.querySelector("b").textContent = toastShown;
    if (navigator.vibrate) try { navigator.vibrate([30, 40, 30]); } catch (e) {}
  } else if (toastShown !== null) {
    toastT += dt;
    if (toastT > 3.2) { toastShown = null; el.hidden = true; }
  }
}

// ---------------------------------------------------------------- rendering
const cam = { x: 0, y: 0, on: false };
function renderWorld(ctx, t) {
  const w = world;
  const follow = w.followId > 0 ? w.creatures.find((c) => c.id === w.followId && c.alive) : null;
  if (follow) {
    if (!cam.on) { cam.x = follow.x; cam.y = follow.y; cam.on = true; }
    let dx = follow.x - cam.x, dy = follow.y - cam.y;
    if (dx > w.W / 2) dx -= w.W; if (dx < -w.W / 2) dx += w.W;
    if (dy > w.H / 2) dy -= w.H; if (dy < -w.H / 2) dy += w.H;
    cam.x = (cam.x + dx * 0.08 + w.W) % w.W;
    cam.y = (cam.y + dy * 0.08 + w.H) % w.H;
  } else cam.on = false;
  const ox = cam.on ? w.W / 2 - cam.x : 0;
  const oy = cam.on ? w.H / 2 - cam.y : 0;
  const shift = (o) => { let v = o % (arguments[1]); return v; };
  // draw with wrapped offsets
  const offs = cam.on ? [[0, 0], [w.W, 0], [-w.W, 0], [0, w.H], [0, -w.H], [w.W, w.H], [-w.W, w.H], [w.W, -w.H], [-w.W, -w.H]] : [[0, 0]];
  drawWorldThemed(ctx, w, t, ox, oy, offs);
}

function drawWorldThemed(ctx, w, t, ox, oy, offs) {
  const W = w.W, H = w.H;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const se = w.season || seasonAt(w, Date.now());
  const light = w.light ?? daylightAt(Date.now());
  const tint = se.tint;
  const lift = 0.55 + 0.45 * light; // day/night brightness
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  const c1 = tint.map((v) => Math.round(v * 0.10 * lift + 2));
  const c2 = tint.map((v) => Math.round(v * 0.05 * lift + 1));
  bg.addColorStop(0, "rgb(" + c1.join(",") + ")");
  bg.addColorStop(0.45, "rgb(" + c2.join(",") + ")");
  bg.addColorStop(1, "#01040a");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // light shafts, stronger by day
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < 3; i++) {
    const x = ((i * 0.37 + 0.15) * W + Math.sin(t * 0.05 + i) * 30);
    const sh = ctx.createLinearGradient(x, 0, x + 60, H * 0.8);
    sh.addColorStop(0, "rgba(" + tint.map((v) => Math.round(v * 0.8)).join(",") + "," + (0.025 + 0.07 * light) + ")");
    sh.addColorStop(1, "rgba(60, 140, 200, 0)");
    ctx.fillStyle = sh;
    ctx.beginPath();
    ctx.moveTo(x - 20, 0); ctx.lineTo(x + 50, 0); ctx.lineTo(x + 140, H * 0.85); ctx.lineTo(x - 10, H * 0.85);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  for (const p of w.particles) {
    const px = (p.x + Math.sin(t * 0.1 + p.ph) * 8 * p.z + W) % W;
    const py = (p.y + t * 4 * p.z) % H;
    ctx.fillStyle = "rgba(170, 210, 240, " + (0.05 + p.z * 0.15) * (0.7 + 0.3 * light) + ")";
    ctx.beginPath();
    ctx.arc(px, py, p.r * p.z, 0, Math.PI * 2);
    ctx.fill();
  }

  // volcanic vent glow
  if (w.vent && w.time < w.vent.until) {
    for (const [dx] of offs) {
      const vx = w.vent.x + ox + dx;
      if (vx < -100 || vx > W + 100) continue;
      const g = ctx.createRadialGradient(vx, H - CHART_H, 4, vx, H - CHART_H - 40, 190);
      g.addColorStop(0, "rgba(255, 140, 60, 0.55)");
      g.addColorStop(0.4, "rgba(255, 80, 40, 0.18)");
      g.addColorStop(1, "rgba(255, 60, 20, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(vx - 200, H - 300, 400, 300);
      ctx.fillStyle = "rgba(40, 20, 20, 0.95)";
      ctx.beginPath();
      ctx.moveTo(vx - 46, H - CHART_H); ctx.lineTo(vx - 14, H - CHART_H - 52); ctx.lineTo(vx + 12, H - CHART_H - 50); ctx.lineTo(vx + 48, H - CHART_H);
      ctx.closePath(); ctx.fill();
    }
  }

  ctx.fillStyle = "rgba(3, 10, 22, 0.9)";
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let x = 0; x <= W; x += 12) {
    const y = H - CHART_H - 18 - Math.sin(x * 0.013 + 1.3) * 14 - Math.sin(x * 0.031) * 7;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(W, H); ctx.closePath(); ctx.fill();

  const fc = se.foodCol.map((v) => Math.round(v));
  const bloom = (w.active || []).some((a) => a.kind === "bloom" && w.time < a.until);
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (const f of w.food) {
    if (!f.alive) continue;
    const pulse = 0.7 + 0.3 * Math.sin(f.ph * 2 + t);
    const r = 5.5 * f.v * pulse * (bloom ? 1.25 : 1);
    for (const [dx, dy] of offs) {
      const fx = f.x + ox + dx, fy = f.y + oy + dy;
      if (fx < -10 || fx > W + 10 || fy < -10 || fy > H + 10) continue;
      const grd = ctx.createRadialGradient(fx, fy, 0, fx, fy, r);
      grd.addColorStop(0, "rgba(" + fc.join(",") + ", 0.95)");
      grd.addColorStop(0.35, "rgba(" + fc.join(",") + ", 0.45)");
      grd.addColorStop(1, "rgba(" + fc.join(",") + ", 0)");
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.arc(fx, fy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  const scale = clamp(W / 420, 0.8, 1.25) * 1.55;
  for (const c of w.creatures) {
    if (!c.alive) continue;
    for (const [dx, dy] of offs) {
      const cx = c.x + ox + dx, cy = c.y + oy + dy;
      if (cx < -60 || cx > W + 60 || cy < -60 || cy > H + 60) continue;
      ctx.save();
      ctx.translate(cx - c.x, cy - c.y);
      drawCreature(ctx, c, t, scale);
      ctx.restore();
      if (c.id === selected || c.fav || c.nick) {
        ctx.strokeStyle = c.fav ? "rgba(255, 220, 120, 0.9)" : "rgba(255, 255, 255, 0.75)";
        ctx.lineWidth = c.fav ? 1.6 : 1;
        ctx.beginPath();
        ctx.arc(cx - bodyLen(c.g) * scale * 0.35, cy, bodyLen(c.g) * scale * 0.9 + 6, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (c.nick) {
        ctx.fillStyle = "rgba(255, 240, 200, 0.9)";
        ctx.font = "11px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(c.nick, cx - bodyLen(c.g) * scale * 0.35, cy - bodyLen(c.g) * scale * 0.9 - 10);
      }
    }
  }

  for (const r of w.ripples) {
    const k = r.t / 1.6;
    ctx.strokeStyle = r.kind === 2 ? "rgba(255, 170, 140, " + (1 - k) * 0.5 + ")" : "rgba(150, 220, 255, " + (1 - k) * 0.6 + ")";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(r.x + ox, r.y + oy, 4 + k * (r.kind === 1 ? 90 : 26), 0, Math.PI * 2);
    ctx.stroke();
  }
  if (w.cur.on) {
    const k = (w.cur.t * 1.5) % 1;
    ctx.strokeStyle = "rgba(140, 200, 255, " + (1 - k) * 0.35 + ")";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(w.cur.x + ox, w.cur.y + oy, 20 + k * 120, 0, Math.PI * 2);
    ctx.stroke();
  }

  // cold snap tint
  if ((w.active || []).some((a) => a.kind === "cold" && w.time < a.until)) {
    ctx.fillStyle = "rgba(120, 180, 255, 0.10)";
    ctx.fillRect(0, 0, W, H);
  }
  // night tint
  if (light < 0.5) {
    ctx.fillStyle = "rgba(0, 4, 16, " + (0.5 - light) * 0.35 + ")";
    ctx.fillRect(0, 0, W, H);
  }

  const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
  vg.addColorStop(0, "rgba(0,0,0,0)");
  vg.addColorStop(1, "rgba(0,0,0,0.55)");
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);

  drawChart(ctx, w, CHART_H, 0);
}

// screen -> world coordinates (inverse of camera)
function toWorld(x, y) {
  const w = world;
  if (!cam.on) return { x, y };
  return { x: ((x - (w.W / 2 - cam.x)) % w.W + w.W) % w.W, y: ((y - (w.H / 2 - cam.y)) % w.H + w.H) % w.H };
}

// ---------------------------------------------------------------- portraits
function portrait(cv, g, px) {
  const d = Math.min(2, window.devicePixelRatio || 1);
  const W = cv.clientWidth || px || 72, H = cv.clientHeight || 54;
  cv.width = W * d; cv.height = H * d;
  const ctx = cv.getContext("2d");
  ctx.setTransform(d, 0, 0, d, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const fake = { x: W * 0.62, y: H * 0.5, a: 0, vx: 20, vy: 0, ph: 1.2, flash: 0, g };
  const L = bodyLen(g);
  const scale = Math.min(1.6, (W * 0.62) / (L * 1.6));
  drawCreature(ctx, fake, 0.4, scale);
}

// ---------------------------------------------------------------- touch
let press = null;
canvas.addEventListener("contextmenu", (e) => e.preventDefault());
stage.addEventListener("contextmenu", (e) => e.preventDefault());
function localXY(e) {
  const r = canvas.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}
canvas.addEventListener("pointerdown", (e) => {
  if (catching) return;
  e.preventDefault();
  try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
  const p = localXY(e);
  const timer = setTimeout(() => {
    if (!press || press.moved || !world) return;
    press.long = true;
    const wp = toWorld(press.x, press.y);
    world.cur = { x: wp.x, y: wp.y, t: 0, on: true };
    world.ripples.push({ x: wp.x, y: wp.y, t: 0, kind: 1 });
    if (navigator.vibrate) try { navigator.vibrate(20); } catch (err) {}
    window.__gpLong = (window.__gpLong || 0) + 1;
  }, 450);
  press = { x: p.x, y: p.y, timer, long: false, moved: false, id: e.pointerId };
});
canvas.addEventListener("pointermove", (e) => {
  if (!press) return;
  const p = localXY(e);
  if (Math.hypot(p.x - press.x, p.y - press.y) > 14 && !press.long) press.moved = true;
  if (press.long && world) { const wp = toWorld(p.x, p.y); world.cur.x = wp.x; world.cur.y = wp.y; }
});
function endPress(e, cancelled) {
  const pr = press;
  press = null;
  if (!pr) return;
  clearTimeout(pr.timer);
  const w = world;
  if (!w) return;
  if (pr.long) { w.cur.on = false; return; }
  if (cancelled || pr.moved) return;
  const p = localXY(e);
  if (p.y > w.H - CHART_H) return;
  const wp = toWorld(p.x, p.y);
  let best = null, bd = 26;
  const scale = clamp(w.W / 420, 0.8, 1.25) * 1.55;
  for (const c of w.creatures) {
    if (!c.alive) continue;
    let dx = c.x - bodyLen(c.g) * scale * 0.35 - wp.x, dy = c.y - wp.y;
    if (dx > w.W / 2) dx -= w.W; if (dx < -w.W / 2) dx += w.W;
    if (dy > w.H / 2) dy -= w.H; if (dy < -w.H / 2) dy += w.H;
    const d = Math.hypot(dx, dy);
    if (d < bd + bodyLen(c.g) * scale * 0.3) { bd = d; best = c; }
  }
  if (best) { selected = best.id; showCard(best); return; }
  selected = -1;
  $("card").hidden = true;
  for (let i = 0; i < 7; i++) {
    const a = w.rng() * Math.PI * 2;
    const d = w.rng() * 16;
    addFood(w, (wp.x + Math.cos(a) * d + w.W) % w.W, (wp.y + Math.sin(a) * d + w.H) % w.H);
  }
  w.ripples.push({ x: wp.x, y: wp.y, t: 0, kind: 0 });
}
canvas.addEventListener("pointerup", (e) => endPress(e, false));
canvas.addEventListener("pointercancel", (e) => endPress(e, true));

// ---------------------------------------------------------------- creature card
function showCard(c) {
  const card = $("card");
  const sp = world.species.find((s) => s.id === c.sp);
  card.hidden = false;
  card.innerHTML = "";
  const row = document.createElement("div");
  row.className = "row";
  const cv = document.createElement("canvas");
  row.appendChild(cv);
  const info = document.createElement("div");
  info.style.flex = "1";
  const nm = document.createElement("div");
  nm.className = "nm";
  nm.style.color = sp ? sp.color : "#fff";
  nm.textContent = (c.nick ? c.nick + " · " : "") + speciesName(sp) + (c.fav ? " ★" : "");
  info.appendChild(nm);
  const l1 = document.createElement("div");
  l1.className = "muted";
  l1.textContent = "Generation " + c.gen + " · " + dietLabel(c.g.diet) + " · " + (c.kids || 0) + " offspring";
  info.appendChild(l1);
  const l2 = document.createElement("div");
  l2.className = "muted";
  l2.dataset.live = "1";
  info.appendChild(l2);
  row.appendChild(info);
  card.appendChild(row);
  const bc = document.createElement("div");
  bc.className = "barcode";
  for (const k of GENES) {
    let v = norm(c.g, k);
    if (k === "hue") v = c.g.hue / 360;
    const hue = k === "hue" ? c.g.hue : 190 + v * 120;
    const d = document.createElement("div");
    d.title = k;
    d.style.background = hueColor(hue, 35 + v * 45, 0.35 + v * 0.65);
    bc.appendChild(d);
  }
  card.appendChild(bc);
  const gl = document.createElement("div");
  gl.style.cssText = "margin-top:3px;font-size:10px;color:rgba(190,215,235,.6)";
  gl.textContent = "Genome";
  card.appendChild(gl);
  const acts = document.createElement("div");
  acts.className = "actions";
  const mk = (label, fn) => { const b = document.createElement("button"); b.textContent = label; b.onclick = fn; acts.appendChild(b); return b; };
  mk("Name", () => askName("Name this creature", c.nick || "", (v) => { c.nick = v; showCard(c); saveNow(); }));
  mk("Name species", () => askName("Name the species " + (sp ? sp.name : ""), sp ? (sp.nick || "") : "", (v) => { if (sp) sp.nick = v; showCard(c); saveNow(); }));
  mk(c.fav ? "★ Favorite" : "☆ Favorite", () => { c.fav = !c.fav; showCard(c); saveNow(); });
  mk(world.followId === c.id ? "Stop following" : "Follow", () => { world.followId = world.followId === c.id ? -1 : c.id; showCard(c); });
  mk("Close", () => { selected = -1; card.hidden = true; });
  card.appendChild(acts);
  requestAnimationFrame(() => portrait(cv, c.g));
  updateCard();
}
function updateCard() {
  if (selected < 0 || !world) return;
  const c = world.creatures.find((k) => k.id === selected && k.alive);
  if (!c) { selected = -1; $("card").hidden = true; return; }
  const live = $("card").querySelector("[data-live]");
  if (live) live.textContent = "Energy " + Math.max(0, Math.round(c.e)) + " · Age " + Math.round(c.age) + "s · Size " + bodyLen(c.g).toFixed(1);
}

function askName(title, initial, cb) {
  const m = $("modal"), box = $("modalBox");
  m.hidden = false;
  box.innerHTML = "";
  const h = document.createElement("h2"); h.textContent = title; box.appendChild(h);
  const inp = document.createElement("input"); inp.type = "text"; inp.maxLength = 22; inp.value = initial; box.appendChild(inp);
  const acts = document.createElement("div"); acts.className = "actions";
  const ok = document.createElement("button"); ok.className = "btn primary"; ok.textContent = "Save";
  const cancel = document.createElement("button"); cancel.className = "btn"; cancel.textContent = "Cancel";
  ok.onclick = () => { m.hidden = true; cb(inp.value.trim()); };
  cancel.onclick = () => { m.hidden = true; };
  acts.appendChild(ok); acts.appendChild(cancel); box.appendChild(acts);
  setTimeout(() => inp.focus(), 50);
}

// ---------------------------------------------------------------- panels
const panel = $("panel");
function openPanel(title) {
  panel.hidden = false;
  $("panelTitle").textContent = title;
  $("panelBody").innerHTML = "";
  $("panelBody").scrollTop = 0;
  return $("panelBody");
}
$("panelClose").onclick = () => { panel.hidden = true; };
document.querySelectorAll(".nav").forEach((b) => b.onclick = () => {
  const p = b.dataset.panel;
  if (p === "tree") showTree(); else if (p === "fame") showFame(); else showLog();
});
document.querySelectorAll(".spd").forEach((b) => b.onclick = () => { speed = +b.dataset.speed; updateHud(); });
$("menuBtn").onclick = showMenu;

function fmtDate(ms) {
  const d = new Date(ms);
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" }) + " " + d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}
function dayOf(ms) { return Math.floor(Math.max(0, ms - world.createdReal) / DAY_MS) + 1; }

function established(s) { return s.announced || s.peak >= 3 || s.nick; }

function showTree() {
  const body = openPanel("Tree of Life");
  const all = world.species;
  const show = all.filter(established);
  const ids = new Set(show.map((s) => s.id));
  // include ancestors of shown species
  const byId = new Map(all.map((s) => [s.id, s]));
  for (const s of show.slice()) {
    let p = s.parent;
    while (p && byId.has(p) && !ids.has(p)) { ids.add(p); p = byId.get(p).parent; }
  }
  const nodes = all.filter((s) => ids.has(s.id));
  const legend = document.createElement("div");
  legend.className = "legend";
  legend.innerHTML = "<span>" + nodes.length + " lineages</span><span>" + nodes.filter((s) => !s.extinct && s.count > 0).length + " alive now</span><span>Grey = extinct</span><span>" + (all.length - nodes.length) + " short-lived offshoots hidden</span>";
  body.appendChild(legend);
  const wrap = document.createElement("div");
  wrap.id = "treeWrap";
  const cv = document.createElement("canvas");
  wrap.appendChild(cv);
  body.appendChild(wrap);
  const hint = document.createElement("div");
  hint.className = "hint";
  hint.textContent = "Time runs left to right, from the day your pool began until today. Each branch starts when a species split off and ends when it died out. Names, dates and portraits are listed below.";
  body.appendChild(hint);

  // layout
  const children = new Map();
  const roots = [];
  for (const s of nodes) {
    if (s.parent && ids.has(s.parent) && s.parent !== s.id) {
      if (!children.has(s.parent)) children.set(s.parent, []);
      children.get(s.parent).push(s);
    } else roots.push(s);
  }
  let row = 0;
  const rowOf = new Map();
  const order = [];
  const visit = (s, depth) => {
    const kids = (children.get(s.id) || []).sort((a, b) => a.born - b.born);
    order.push({ s, depth });
    if (!kids.length) { rowOf.set(s.id, row++); return; }
    for (const k of kids) visit(k, depth + 1);
    const rs = kids.map((k) => rowOf.get(k.id));
    rowOf.set(s.id, (Math.min(...rs) + Math.max(...rs)) / 2);
  };
  roots.sort((a, b) => a.born - b.born).forEach((r) => { visit(r, 0); row++; });
  const rowH = 30, left = 12, right = 70, top = 26;
  const width = Math.max(stageSize().w - 30, 380);
  const height = top + (row + 1) * rowH + 10;
  const t0 = world.createdReal, t1 = Math.max(Date.now(), t0 + 3600000);
  const X = (ms) => left + (Math.max(t0, Math.min(t1, ms)) - t0) / (t1 - t0) * (width - left - right);
  const d = Math.min(2, window.devicePixelRatio || 1);
  cv.style.width = width + "px"; cv.style.height = height + "px";
  cv.width = width * d; cv.height = height * d;
  const ctx = cv.getContext("2d");
  ctx.setTransform(d, 0, 0, d, 0, 0);
  // day gridlines
  const days = Math.ceil((t1 - t0) / DAY_MS);
  const pxPerDay = (width - left - right) / Math.max(1, (t1 - t0) / DAY_MS);
  const stepD = [1, 2, 5, 7, 10, 14, 28, 56].find((k) => k * pxPerDay >= 30) || 56;
  ctx.font = "10px system-ui, sans-serif";
  for (let dd = 0; dd <= days; dd += stepD) {
    const x = X(t0 + dd * DAY_MS);
    ctx.strokeStyle = "rgba(150,210,255,0.08)";
    ctx.beginPath(); ctx.moveTo(x, top - 8); ctx.lineTo(x, height); ctx.stroke();
    ctx.fillStyle = "rgba(180,210,235,0.7)";
    ctx.fillText("D" + (dd + 1), x + 2, 14);
  }
  const endReal = (s) => s.extinct ? (s.diedReal || t1) : t1;
  const labelBoxes = [];
  for (const s of nodes) {
    const y = top + rowOf.get(s.id) * rowH;
    const x0 = X(s.bornReal || t0), x1 = X(endReal(s));
    const dead = s.extinct;
    ctx.strokeStyle = dead ? "rgba(140,150,165,0.55)" : s.color;
    ctx.lineWidth = dead ? 2 : 3;
    ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(Math.max(x1, x0 + 2), y); ctx.stroke();
    const p = byId.get(s.parent);
    if (p && ids.has(p.id)) {
      const py = top + rowOf.get(p.id) * rowH;
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(x0, py); ctx.lineTo(x0, y); ctx.stroke();
    }
    ctx.fillStyle = dead ? "rgba(170,180,195,0.8)" : "#fff";
    ctx.beginPath(); ctx.arc(x0, y, 3, 0, Math.PI * 2); ctx.fill();
    if (dead) { ctx.fillStyle = "rgba(150,160,175,0.9)"; ctx.fillRect(x1 - 2, y - 4, 4, 8); }
    else { ctx.fillStyle = s.color; ctx.beginPath(); ctx.arc(x1, y, 4, 0, Math.PI * 2); ctx.fill(); }
    ctx.font = (dead ? "" : "600 ") + "11px system-ui, sans-serif";
    const label = speciesName(s) + (dead ? " †" : "");
    const lw = ctx.measureText(label).width;
    const cands = [[Math.min(x1 + 7, width - lw - 2), y - 6], [Math.max(2, x0 - lw - 6), y - 6], [Math.min(x1 + 7, width - lw - 2), y + 12], [Math.max(2, x0 - lw - 6), y + 12]];
    let pick = null;
    for (const [cx, cy] of cands) {
      const box = [cx - 2, cy - 10, cx + lw + 2, cy + 3];
      if (!labelBoxes.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) { pick = [cx, cy, box]; break; }
    }
    if (pick && !dead) {
      labelBoxes.push(pick[2]);
      ctx.fillStyle = "rgba(2,8,20,0.7)";
      ctx.fillRect(pick[2][0], pick[2][1], pick[2][2] - pick[2][0], pick[2][3] - pick[2][1]);
      ctx.fillStyle = dead ? "rgba(170,180,195,0.9)" : "#eaf6ff";
      ctx.fillText(label, pick[0], pick[1]);
    }
  }
  const detail = document.createElement("div");
  body.appendChild(detail);
  const list = document.createElement("div");
  body.appendChild(list);
  const sorted = nodes.slice().sort((a, b) => (a.bornReal || 0) - (b.bornReal || 0));
  for (const s of sorted) {
    const it = document.createElement("div");
    it.className = "logItem";
    const cvp = document.createElement("canvas");
    cvp.style.cssText = "width:52px;height:38px;flex:none" + (s.extinct ? ";filter:grayscale(.85);opacity:.6" : "");
    it.appendChild(cvp);
    const tx = document.createElement("div");
    const par = byId.get(s.parent);
    tx.innerHTML = "<b></b><div class='when'></div>";
    tx.querySelector("b").textContent = speciesName(s) + (s.extinct ? " (extinct)" : " · " + s.count + " alive");
    tx.querySelector("b").style.color = s.extinct ? "rgba(180,190,200,.8)" : s.color;
    tx.querySelector(".when").textContent = "Born day " + dayOf(s.bornReal || t0) + (s.extinct ? " · died day " + dayOf(s.diedReal || t1) : "") + (par && par.id !== s.id ? " · split from " + speciesName(par) : "") + " · peak " + s.peak + " · " + dietLabel(s.c.diet);
    it.appendChild(tx);
    list.appendChild(it);
    requestAnimationFrame(() => portrait(cvp, s.c));
  }
  wrap.scrollLeft = wrap.scrollWidth;
}

function showFame() {
  const body = openPanel("Hall of Fame");
  const r = world.records || {};
  const add = (k, v, g, sub) => {
    const row = document.createElement("div");
    row.className = "fameRow";
    const cv = document.createElement("canvas");
    row.appendChild(cv);
    const tx = document.createElement("div");
    tx.innerHTML = "<div class='k'></div><div class='v'></div><div class='when muted'></div>";
    tx.querySelector(".k").textContent = k;
    tx.querySelector(".v").textContent = v;
    tx.querySelector(".muted").textContent = sub || "";
    row.appendChild(tx);
    body.appendChild(row);
    if (g) requestAnimationFrame(() => portrait(cv, g));
  };
  if (r.oldest) add("Oldest creature ever", r.oldest.label, r.oldest.g, "Lived " + Math.round(r.oldest.age) + "s of pool time · generation " + r.oldest.gen);
  if (r.largest) add("Largest creature", r.largest.label, r.largest.g, "Body length " + r.largest.len.toFixed(1) + " · generation " + r.largest.gen);
  if (r.offspring) add("Most offspring", r.offspring.label, r.offspring.g, r.offspring.kids + " children · generation " + r.offspring.gen);
  const ls = longestSpecies(world);
  if (ls) add("Longest-lived species", speciesName(ls.s) + (ls.s.extinct ? " †" : ""), ls.s.c, "From day " + dayOf(ls.s.bornReal || world.createdReal) + (ls.s.extinct ? " to day " + dayOf(ls.s.diedReal || Date.now()) : " until now") + " · " + Math.round(ls.span / 60) + " min of pool time");
  const favs = world.creatures.filter((c) => c.alive && (c.fav || c.nick));
  const sec = document.createElement("div"); sec.className = "sec"; sec.textContent = "Favorites & named creatures"; body.appendChild(sec);
  if (!favs.length) { const p = document.createElement("div"); p.className = "hint"; p.textContent = "Tap a creature in the pool, then star it as a favorite or give it a name."; body.appendChild(p); }
  for (const c of favs) add(c.fav ? "★ Favorite" : "Named", (c.nick || "") + (c.nick ? " · " : "") + speciesName(world.species.find((s) => s.id === c.sp)), c.g, "Generation " + c.gen + " · " + (c.kids || 0) + " offspring");
  const stats = document.createElement("div");
  stats.className = "grid2";
  const tot = world.species.length;
  stats.innerHTML = "<div class='stat'><b>" + (Math.floor(worldAgeDays(world)) + 1) + "</b>world day</div><div class='stat'><b>" + world.maxGen + "</b>highest generation</div><div class='stat'><b>" + tot + "</b>species ever</div><div class='stat'><b>" + (world.totalBirths || 0) + "</b>births</div>";
  body.appendChild(stats);
}

function logText(e) {
  switch (e.kind) {
    case "start": return ["✦", "The pool was seeded"];
    case "species": return ["❋", "New species " + e.name + (e.from ? " split from " + e.from : "")];
    case "extinct": return ["†", speciesName(e) + " went extinct"];
    case "bloom": return ["✿", "Plankton bloom: food everywhere"];
    case "cold": return ["❄", "Cold snap: scarce food, harder living"];
    case "vent": return ["▲", "A volcanic vent opened on the sea floor"];
    case "meteor": return ["☄", "A meteor brought creatures with new genes"];
    case "immigrant": return ["≈", "Drifters arrived from beyond the pool"];
    case "reseed": return ["✦", "Life was rekindled after a collapse"];
    case "newworld": return ["✦", "A new world was seeded"];
    default: return ["•", e.kind];
  }
}
function showLog() {
  const body = openPanel("Timeline");
  const items = world.timeline.slice().reverse();
  if (!items.length) body.textContent = "Nothing has happened yet.";
  for (const e of items) {
    const [ic, txt] = logText(e);
    const it = document.createElement("div");
    it.className = "logItem";
    it.innerHTML = "<div class='ic'></div><div><div class='t'></div><div class='when'></div></div>";
    it.querySelector(".ic").textContent = ic;
    it.querySelector(".t").textContent = txt;
    it.querySelector(".when").textContent = "Day " + dayOf(e.real) + " · " + fmtDate(e.real);
    body.appendChild(it);
  }
}

// ---------------------------------------------------------------- recap
function showRecap(rc) {
  const m = $("modal"), box = $("modalBox");
  m.hidden = false;
  box.innerHTML = "";
  const h = document.createElement("h2"); h.textContent = "While you were away"; box.appendChild(h);
  const sub = document.createElement("div"); sub.className = "muted"; sub.textContent = "Your pool kept living for " + formatDuration(rc.elapsedMs) + "."; box.appendChild(sub);
  const g = document.createElement("div"); g.className = "grid2";
  g.innerHTML = "<div class='stat'><b>" + rc.generations + "</b>generations passed</div><div class='stat'><b>" + rc.births + "</b>births</div><div class='stat'><b>" + rc.newSpecies.length + "</b>new species</div><div class='stat'><b>" + rc.extinct.length + "</b>extinctions</div>";
  box.appendChild(g);
  const portraits = [];
  const chips = (title, arr, dead) => {
    if (!arr.length) return;
    const s = document.createElement("div"); s.className = "sec"; s.textContent = title; box.appendChild(s);
    const c = document.createElement("div"); c.className = "chips";
    for (const sp of arr.slice(0, 12)) {
      const ch = document.createElement("div"); ch.className = "chip" + (dead ? " dead" : "");
      const cv = document.createElement("canvas"); ch.appendChild(cv);
      const t = document.createElement("span"); t.textContent = sp.name; ch.appendChild(t);
      c.appendChild(ch);
      portraits.push([cv, sp.g]);
    }
    if (arr.length > 12) { const more = document.createElement("div"); more.className = "chip"; more.textContent = "+" + (arr.length - 12) + " more"; c.appendChild(more); }
    box.appendChild(c);
  };
  chips("New species born", rc.newSpecies, false);
  chips("Went extinct", rc.extinct, true);
  if (rc.dominant) {
    const s = document.createElement("div"); s.className = "sec"; s.textContent = "Dominant species now"; box.appendChild(s);
    const row = document.createElement("div"); row.className = "fameRow";
    const cv = document.createElement("canvas"); row.appendChild(cv);
    const tx = document.createElement("div");
    tx.innerHTML = "<div class='v'></div><div class='muted'></div>";
    tx.querySelector(".v").textContent = rc.dominant.name;
    tx.querySelector(".muted").textContent = rc.dominant.count + " alive · " + rc.dominant.diet + " · " + rc.liveSpecies + " species in the pool · " + rc.pop + " creatures";
    row.appendChild(tx); box.appendChild(row);
    portraits.push([cv, rc.dominant.g]);
  }
  if (rc.events.length) {
    const s = document.createElement("div"); s.className = "sec"; s.textContent = "World events"; box.appendChild(s);
    for (const e of rc.events) { const d = document.createElement("div"); d.style.marginTop = "4px"; d.textContent = e.icon + " " + e.name; box.appendChild(d); }
  }
  const r = rc.records || {};
  if (r.largest || r.oldest) {
    const s = document.createElement("div"); s.className = "sec"; s.textContent = "Record holders"; box.appendChild(s);
    if (r.largest) { const d = document.createElement("div"); d.style.marginTop = "4px"; d.textContent = "Largest: " + r.largest.label + " (" + r.largest.len.toFixed(1) + ")"; box.appendChild(d); }
    if (r.oldest) { const d = document.createElement("div"); d.style.marginTop = "4px"; d.textContent = "Oldest ever: " + r.oldest.label + " (" + Math.round(r.oldest.age) + "s)"; box.appendChild(d); }
    if (r.offspring) { const d = document.createElement("div"); d.style.marginTop = "4px"; d.textContent = "Most offspring: " + r.offspring.label + " (" + r.offspring.kids + ")"; box.appendChild(d); }
  }
  const acts = document.createElement("div"); acts.className = "actions";
  const ok = document.createElement("button"); ok.className = "btn primary"; ok.textContent = "See the pool"; ok.onclick = () => { m.hidden = true; };
  const tr = document.createElement("button"); tr.className = "btn"; tr.textContent = "Tree of Life"; tr.onclick = () => { m.hidden = true; showTree(); };
  acts.appendChild(ok); acts.appendChild(tr); box.appendChild(acts);
  requestAnimationFrame(() => { for (const [cv, gg] of portraits) portrait(cv, gg); });
  window.__gpRecap = rc;
}

// ---------------------------------------------------------------- menu, install, backup
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferredInstall = e; });
window.addEventListener("appinstalled", () => { deferredInstall = null; });
function isStandalone() { return matchMedia("(display-mode: standalone)").matches || matchMedia("(display-mode: fullscreen)").matches || navigator.standalone; }

function showMenu() {
  const body = openPanel("Menu");
  const list = document.createElement("div"); list.className = "menuList"; body.appendChild(list);
  const btn = (label, fn) => { const b = document.createElement("button"); b.textContent = label; b.onclick = fn; list.appendChild(b); return b; };
  if (!isStandalone()) btn("Install on home screen", doInstall);
  btn("Export world backup", exportSave);
  btn("Import world backup", () => $("importFile").click());
  btn("Tree of Life", showTree);
  btn("Hall of Fame", showFame);
  btn("Timeline", showLog);
  btn("Seed new world", confirmNewWorld);
  const hint = document.createElement("div"); hint.className = "hint";
  const se = seasonAt(world, Date.now());
  hint.innerHTML = "<b>How to play</b><br>Tap the water to drop food. Long-press to stir a current. Tap a creature to inspect, name, star or follow it.<br><br>Your pool is saved automatically and keeps evolving while you're away. Season: " + se.name + " (day " + se.day + " of " + SEASON_LEN_DAYS + "). World age: day " + (Math.floor(worldAgeDays(world)) + 1) + ".";
  body.appendChild(hint);
  const st = document.createElement("div"); st.className = "hint"; st.id = "storageState"; st.textContent = "Checking storage…"; body.appendChild(st);
  if (navigator.storage && navigator.storage.persisted) navigator.storage.persisted().then((p) => { st.textContent = p ? "Storage: protected, the world won't be cleared automatically." : "Storage: standard. Export a backup now and then to be safe."; }).catch(() => { st.textContent = ""; });
  const v = document.createElement("div"); v.className = "muted"; v.style.marginTop = "10px"; v.style.fontSize = "11px"; v.textContent = "Genesis Pool " + APP_VERSION; body.appendChild(v);
}

async function doInstall() {
  if (deferredInstall) {
    deferredInstall.prompt();
    try { await deferredInstall.userChoice; } catch (e) {}
    deferredInstall = null;
    return;
  }
  const m = $("modal"), box = $("modalBox");
  m.hidden = false;
  box.innerHTML = "<h2>Add to home screen</h2><div class='hint'>In Chrome, tap the <b>⋮</b> menu at the top right, then tap <b>Add to Home screen</b> (or <b>Install app</b>) and confirm. Genesis Pool will open full screen from its own icon, and your world stays saved.</div>";
  const acts = document.createElement("div"); acts.className = "actions";
  const ok = document.createElement("button"); ok.className = "btn primary"; ok.textContent = "Got it"; ok.onclick = () => { m.hidden = true; };
  acts.appendChild(ok); box.appendChild(acts);
}

function maybeShowInstallHint() {
  if (isStandalone()) return;
  try { if (localStorage.getItem("gp-install-hint")) return; localStorage.setItem("gp-install-hint", "1"); } catch (e) {}
  const t = $("toast");
  // small non-blocking hint via event banner
  const eb = $("eventBanner");
  eb.hidden = false;
  eb.textContent = "Tip: Menu ☰ → Install to keep it on your home screen";
  setTimeout(() => { if (eb.textContent.startsWith("Tip:")) eb.hidden = true; }, 7000);
}

function exportSave() {
  world.realCursor = Date.now();
  const data = serialize(world);
  const blob = new Blob([JSON.stringify(data)], { type: "application/json" });
  const a = document.createElement("a");
  const d = new Date();
  a.href = URL.createObjectURL(blob);
  a.download = "genesis-pool-backup-" + d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0") + ".json";
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
const fileInput = document.createElement("input");
fileInput.type = "file"; fileInput.accept = "application/json,.json"; fileInput.id = "importFile"; fileInput.hidden = true;
document.body.appendChild(fileInput);
fileInput.onchange = async () => {
  const f = fileInput.files && fileInput.files[0];
  fileInput.value = "";
  if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    if (!data || !Array.isArray(data.creatures) || !Array.isArray(data.species)) throw new Error("bad");
    const { w, h } = stageSize();
    const imported = deserialize(data, w, h);
    world = imported;
    selected = -1;
    panel.hidden = true;
    const elapsed = Date.now() - (data.savedAt || Date.now());
    if (elapsed > 60000) await runCatchUp(elapsed);
    await saveNow();
  } catch (e) {
    alert("That file isn't a Genesis Pool backup.");
  }
};

function confirmNewWorld() {
  const m = $("modal"), box = $("modalBox");
  m.hidden = false;
  box.innerHTML = "<h2>Seed a new world?</h2><div class='hint'>This replaces your current pool and its history. Export a backup first if you want to keep it.</div>";
  const acts = document.createElement("div"); acts.className = "actions";
  const ok = document.createElement("button"); ok.className = "btn"; ok.textContent = "Seed new world";
  const cancel = document.createElement("button"); cancel.className = "btn primary"; cancel.textContent = "Keep my world";
  ok.onclick = async () => {
    m.hidden = true; panel.hidden = true;
    const { w, h } = stageSize();
    world = newWorld(Math.floor(Math.random() * 900000) + 100000, w, h);
    logEvent(world, "start", {});
    selected = -1; $("card").hidden = true;
    await saveNow();
  };
  cancel.onclick = () => { m.hidden = true; };
  acts.appendChild(cancel); acts.appendChild(ok); box.appendChild(acts);
}

// ---------------------------------------------------------------- lifecycle
function onHide() {
  hidden = true;
  if (world) world.realCursor = Date.now();
  saveNow();
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) onHide();
  else {
    hidden = false;
    last = performance.now();
    if (world && !catching) {
      const elapsed = Date.now() - (lastSave || Date.now());
      if (elapsed > 60000) runCatchUp(elapsed).then(() => saveNow());
      else world.realCursor = Date.now();
    }
  }
});
window.addEventListener("pagehide", onHide);
window.addEventListener("resize", () => { fitCanvas(); });
setInterval(() => { if (!document.hidden) saveNow(); }, 20000);

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => { navigator.serviceWorker.register("sw.js").catch(() => {}); });
}
})();
