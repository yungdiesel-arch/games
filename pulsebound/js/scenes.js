// Pulsebound — scenes, flow, HUD, main loop.
'use strict';
const SPEAKER = { HALCYON: '#ffd23d', KIRO: '#3dd8ff', MARA: '#ff6bf0', CONDUCTOR: '#ff4a3d', QUIETUS: '#ff4f6b', GATEKEEPER: '#ff3d9a', SIREN: '#3dffb5' };
const TAPE_ORDER = ['t1', 't8', 't2', 't3', 't4', 't5', 't6', 't7'];
let GOD = false;
let gtime = 0;

function setMusic(mode) {
  if (mode === 'title') { SND.setBpm(92); SND.setProgression(DATA.titleProg); SND.layers = new Set(['sub', 'rhodes', 'hats', 'snare']); SND.setMuffle(18000); }
  else if (mode === 'hub') { SND.setBpm(84); SND.setProgression(DATA.hubProg); SND.layers = new Set(['rhodes', 'snare', 'sub', 'shaker', 'vox']); SND.setMuffle(6500); }
  else if (mode === 'tut') { SND.setBpm(90); SND.setProgression(DATA.hubProg); SND.layers = new Set(['snare']); SND.setMuffle(18000); }
  else if (mode === 'calib') { SND.layers = new Set(); SND.setMuffle(18000); }
  else if (mode === 'run') { const D = DATA.districts[RUN.district]; SND.setBpm(D.bpm); SND.setProgression(D.prog); SND.layers = new Set(RUN.samples); }
}
function curPal() { return WORLD ? WORLD.pal : DATA.districts[0].pal; }

// ---------- generic overlay drawing ----------
function dim(a = 0.6) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = 'rgba(4,2,10,' + a + ')'; ctx.fillRect(0, 0, W, H); ctx.setTransform(U, 0, 0, U, 0, 0); }
function bgHorizon(pal, darken = 0) {
  ctx.setTransform(1, 0, 0, 1, 0, 0); drawHorizon(pal, gtime); bloom(0.5); vignette(0.6); if (darken) { ctx.fillStyle = 'rgba(4,2,10,' + darken + ')'; ctx.fillRect(0, 0, W, H); } ctx.setTransform(U, 0, 0, U, 0, 0);
}
function hint(str, y = 690) { text(str, UW / 2, y, 18, 'rgba(255,255,255,' + (0.45 + 0.35 * beatPulse()) + ')', 'center', FONT_D, 600); }
function logo(x, y, s) {
  const bp = beatPulse(), j = (Math.random() < 0.06 ? rand(-6, 6) : 0);
  ctx.save(); ctx.font = '900 ' + s + 'px ' + FONT_D; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = 'rgba(255,40,120,0.75)'; ctx.fillText('PULSEBOUND', x - 4 - bp * 5 + j, y);
  ctx.fillStyle = 'rgba(40,200,255,0.75)'; ctx.fillText('PULSEBOUND', x + 4 + bp * 5 - j, y);
  ctx.globalCompositeOperation = 'source-over'; ctx.shadowColor = '#ff3d9a'; ctx.shadowBlur = 30 + bp * 20; ctx.fillStyle = '#fff'; ctx.fillText('PULSEBOUND', x, y);
  ctx.restore();
}

// ---------- TITLE ----------
const TitleScene = { name: 'title', menu: new Menu(),
  enter() { setMusic('title'); },
  update(dt) {
    const m = this.menu; m.begin();
    if (!IN.gestured) { this.gt = null; return; }
    if (this.gt == null) this.gt = gtime; if (gtime - this.gt < 0.35) return;
    const bw = 360, x = UW / 2 - bw / 2;
    m.add({ x, y: 430, w: bw, h: 64, label: save.introSeen ? 'CONTINUE' : 'NEW GAME', act: () => fadeTo(() => {
      if (!save.introSeen) { setScene(HubScene); pushScene(TapeScene('t1', () => { save.introSeen = true; unlockTape('t1'); persist(); if (!save.tutorialDone) startTutorial(); })); }
      else setScene(HubScene); }) });
    m.add({ x, y: 504, w: (bw - 12) / 2, h: 56, label: 'HOW TO PLAY', size: 17, act: () => pushScene(HowToScene()) });
    m.add({ x: x + (bw + 12) / 2, y: 504, w: (bw - 12) / 2, h: 56, label: 'SETTINGS', size: 20, act: () => pushScene(SettingsScene()) });
    m.handle();
  },
  draw() {
    bgHorizon(DATA.districts[0].pal);
    { const g = ctx.createLinearGradient(0, 255, 0, 360); g.addColorStop(0, 'rgba(6,2,14,0)'); g.addColorStop(0.3, 'rgba(6,2,14,0.72)'); g.addColorStop(0.7, 'rgba(6,2,14,0.72)'); g.addColorStop(1, 'rgba(6,2,14,0)'); ctx.fillStyle = g; ctx.fillRect(0, 255, UW, 105); }
    logo(UW / 2, 190, Math.min(110, UW / 9));
    text('A NEON RHYTHM-ACTION ROGUELITE', UW / 2, 285, 22, '#ffd23d', 'center', FONT_D, 700);
    text('Quietus bottled every sound in Hollow Verse. You have a cracked drum machine and perfect timing.', UW / 2, 325, 23, '#ffffff', 'center', FONT_B, 700);
    if (!IN.gestured) { ctx.globalAlpha = 0.5 + 0.5 * beatPulse(); glowText(IN.touch ? 'TAP TO START' : 'PRESS ANY KEY / CLICK TO START', UW / 2, 470, 28, '#3dd8ff'); ctx.globalAlpha = 1; text('Sound on. Headphones recommended.', UW / 2, 520, 20, 'rgba(255,255,255,0.6)', 'center'); }
    else this.menu.draw('#ff3d9a');
    text('v1.0', UW - 20, 700, 16, 'rgba(255,255,255,0.35)', 'right', FONT_D, 600);
  } };

// ---------- HOW TO PLAY ----------
function HowToScene() {
  return { name: 'howto', overlay: true, menu: new Menu(),
    update() { const m = this.menu; m.begin(); m.add({ x: UW / 2 - 150, y: 612, w: 300, h: 54, label: 'GOT IT', size: 22, act: () => popScene() }); m.handle(); if (backPressed()) popScene(); },
    draw() {
      dim(0.86);
      const pw = Math.min(1040, UW - 60), px = UW / 2 - pw / 2;
      panel(px, 40, pw, 552, '#3dd8ff', 0.92);
      glowText('HOW TO PLAY', UW / 2, 82, 36, '#3dd8ff');
      const T = IN.touch;
      const rows = [
        ['1', 'WALK', T ? 'Drag your thumb on the LEFT side of the screen.' : 'Use WASD or the arrow keys.', '#3dd8ff'],
        ['2', 'HIT', T ? 'Tap the pink HIT button to swing at nearby enemies.' : 'Press J, Space, or click to swing at nearby enemies.', '#ff3d9a'],
        ['3', 'TIME IT FOR A BONUS', 'A ring closes on you every beat. Hit when it is close (NOW!) for bonus damage and combo. Missing the beat still hurts enemies.', '#ffd23d'],
        ['4', 'DASH', T ? 'Tap DASH to zip away and dodge bullets and attacks.' : 'Press K, Shift, or right-click to zip away and dodge.', '#3dffb5'],
        ['5', 'BUILD YOUR BEAT', 'After each room, pick a sample. It adds sound to the music and gives you a power.', '#ff6bf0'],
      ];
      rows.forEach((r, i) => { const y = 140 + i * 90;
        ctx.save(); ctx.fillStyle = hexA(r[3], 0.2); ctx.strokeStyle = r[3]; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(px + 58, y + 16, 26, 0, 7); ctx.fill(); ctx.stroke(); ctx.restore();
        text(r[0], px + 58, y + 17, 26, '#fff', 'center', FONT_D, 800);
        text(r[1], px + 104, y, 22, r[3], 'left', FONT_D, 800);
        wrap(r[2], pw - 140, 24).slice(0, 2).forEach((l, k) => text(l, px + 104, y + 32 + k * 27, 24, '#fff', 'left'));
      });
      this.menu.draw('#3dd8ff');
    } };
}
// ---------- TAPE (story voice memos) ----------
function TapeScene(id, onDone) {
  const T = DATA.tapes.find(t => t.id === id);
  return { name: 'tape', overlay: true, line: 0, chars: 0, t: 0, id,
    enter() { SND.tapeHiss(true); SND.sfx('tape'); SND.setMuffle(1100, 0.3); if (!save.seenTapes.includes(id)) { save.seenTapes.push(id); persist(); } },
    exit() { SND.tapeHiss(false); SND.setMuffle(topScene() === HubScene ? 6500 : 18000, 0.4); SND.sfx('tape'); },
    finish() { popScene(); onDone && onDone(); },
    update(dt) {
      this.t += dt; const L = T.lines[this.line][1];
      this.chars = Math.min(L.length, this.chars + dt * 55);
      const adv = confirmPressed() || IN.taps.length > 0;
      if (backPressed()) { this.finish(); return; }
      if (adv) { if (this.chars < L.length) this.chars = L.length; else { this.line++; this.chars = 0; SND.sfx('ui'); if (this.line >= T.lines.length) { this.finish(); return; } } }
    },
    draw() {
      dim(0.82);
      const cx = UW / 2, typing = this.chars < T.lines[Math.min(this.line, T.lines.length - 1)][1].length;
      // cassette
      const cw = 380, ch = 230, x = cx - cw / 2, y = 40;
      ctx.save(); ctx.shadowColor = '#ffd23d'; ctx.shadowBlur = 26; rr(ctx, x, y, cw, ch, 16); ctx.fillStyle = '#17110a'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#ffd23d'; ctx.stroke(); ctx.restore();
      rr(ctx, x + 24, y + 20, cw - 48, 70, 8); ctx.fillStyle = '#f2e6c9'; ctx.fill();
      { const lbl = 'TAPE ' + String(TAPE_ORDER.indexOf(id) + 1).padStart(2, '0') + ' · ' + T.title.toUpperCase(); let fs = 21; ctx.font = '800 ' + fs + 'px ' + FONT_D; while (ctx.measureText(lbl).width > cw - 70 && fs > 12) { fs--; ctx.font = '800 ' + fs + 'px ' + FONT_D; } text(lbl, cx, y + 44, fs, '#2a1a0a', 'center', FONT_D, 800); }
      text(T.from, cx, y + 72, 19, '#6a4a2a', 'center', FONT_B, 700);
      rr(ctx, x + 70, y + 110, cw - 140, 76, 30); ctx.fillStyle = '#0b0805'; ctx.fill();
      for (const s of [-1, 1]) { const rx = cx + s * 72, ry = y + 148; ctx.save(); ctx.translate(rx, ry); ctx.rotate((typing ? this.t * 4 : this.t * 0.6) * (s)); ctx.strokeStyle = '#ffd23d'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, 26, 0, 7); ctx.stroke(); for (let i = 0; i < 6; i++) { ctx.rotate(Math.PI / 3); ctx.fillStyle = '#ffd23d'; ctx.fillRect(10, -2, 12, 4); } ctx.restore(); }
      ctx.fillStyle = '#3a2410'; ctx.fillRect(cx - 40, y + 140, 80, 18);
      // REC light
      ctx.fillStyle = Math.floor(this.t * 2) % 2 ? '#ff2050' : '#5a1020'; ctx.beginPath(); ctx.arc(x + cw - 30, y + ch - 24, 7, 0, 7); ctx.fill();
      text('▶ PLAY', x + 30, y + ch - 24, 18, '#ffd23d', 'left', FONT_D, 700);
      // transcript
      const pw = Math.min(1000, UW - 80), px = cx - pw / 2, py = 300, ph = 330;
      panel(px, py, pw, ph, '#ffd23d', 0.85);
      let yy = py + 34; const start = Math.max(0, this.line - 2);
      for (let i = start; i <= Math.min(this.line, T.lines.length - 1); i++) {
        const [sp, str] = T.lines[i]; const cur = i === this.line; const s = cur ? str.slice(0, Math.floor(this.chars)) : str;
        const col = SPEAKER[sp] || '#fff';
        ctx.globalAlpha = cur ? 1 : 0.55;
        text(sp, px + 28, yy, 20, col, 'left', FONT_D, 800);
        const lines = wrap(s, pw - 70, 25); for (const ln of lines) { yy += 31; text(ln, px + 28, yy, 25, '#fff', 'left', FONT_B, 600); }
        yy += 42; ctx.globalAlpha = 1;
      }
      text((this.line + 1) + ' / ' + T.lines.length, px + pw - 24, py + ph - 22, 18, 'rgba(255,255,255,0.5)', 'right', FONT_D, 600);
      hint(IN.touch ? 'TAP TO CONTINUE' : 'ENTER / CLICK TO CONTINUE  ·  ESC TO SKIP', 676);
    } };
}

// ---------- DIALOGUE (in-run) ----------
function DialogueScene(lines, onDone) {
  return { name: 'dialogue', overlay: true, line: 0, chars: 0,
    finish() { popScene(); onDone && onDone(); },
    update(dt) {
      const L = lines[this.line][1]; this.chars = Math.min(L.length, this.chars + dt * 60);
      if (backPressed()) { this.finish(); return; }
      if (confirmPressed() || IN.taps.length) { if (this.chars < L.length) this.chars = L.length; else { this.line++; this.chars = 0; SND.sfx('ui'); if (this.line >= lines.length) { this.finish(); return; } } }
    },
    draw() {
      dim(0.45);
      const [sp, str] = lines[this.line], col = SPEAKER[sp] || '#fff';
      const pw = Math.min(1060, UW - 60), px = UW / 2 - pw / 2, py = 470, ph = 190;
      panel(px, py, pw, ph, col, 0.9);
      // portrait
      ctx.save(); ctx.translate(px + 85, py + ph / 2); ctx.shadowColor = col; ctx.shadowBlur = 22; ctx.fillStyle = '#0b0618'; ctx.strokeStyle = col; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, 0, 54, 0, 7); ctx.fill(); ctx.stroke(); ctx.restore();
      drawPortrait(sp, px + 85, py + ph / 2, col);
      text(sp, px + 165, py + 38, 24, col, 'left', FONT_D, 800);
      const ls = wrap(str.slice(0, Math.floor(this.chars)), pw - 200, 28); ls.forEach((l, i) => text(l, px + 165, py + 80 + i * 34, 28, '#fff', 'left', FONT_B, 600));
      hint(IN.touch ? 'TAP' : 'ENTER / CLICK', py + ph - 18);
    } };
}
function drawPortrait(sp, x, y, col) {
  ctx.save(); ctx.translate(x, y); ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 4; ctx.lineCap = 'round';
  if (sp === 'KIRO') { ctx.beginPath(); ctx.arc(0, 4, 24, 0, 7); ctx.stroke(); ctx.strokeStyle = '#fff'; ctx.beginPath(); ctx.arc(0, 2, 30, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke(); ctx.fillStyle = '#ff3d9a'; ctx.fillRect(-34, -4, 10, 18); ctx.fillRect(24, -4, 10, 18); ctx.fillStyle = '#fff'; ctx.fillRect(-14, 0, 28, 5); }
  else if (sp === 'HALCYON') { ctx.beginPath(); ctx.arc(0, 6, 24, 0, 7); ctx.stroke(); ctx.fillRect(-26, -20, 52, 8); ctx.fillRect(-14, -30, 28, 12); ctx.fillStyle = '#111'; ctx.fillRect(-16, 0, 13, 7); ctx.fillRect(3, 0, 13, 7); ctx.strokeStyle = col; ctx.beginPath(); ctx.moveTo(-10, 18); ctx.lineTo(10, 18); ctx.stroke(); }
  else if (sp === 'MARA') { ctx.beginPath(); ctx.arc(0, 4, 22, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-24, -6); ctx.quadraticCurveTo(-30, 34, -14, 38); ctx.moveTo(24, -6); ctx.quadraticCurveTo(30, 34, 14, 38); ctx.stroke(); ctx.beginPath(); ctx.arc(-8, 2, 2.5, 0, 7); ctx.arc(8, 2, 2.5, 0, 7); ctx.fill(); }
  else if (sp === 'CONDUCTOR') { ctx.fillStyle = '#f4efe6'; ctx.beginPath(); ctx.arc(0, 0, 26, -Math.PI / 2, Math.PI / 2); ctx.closePath(); ctx.fill(); ctx.beginPath(); ctx.arc(0, 0, 26, 0, 7); ctx.stroke(); ctx.fillStyle = col; ctx.fillRect(6, -6, 12, 4); }
  else if (sp === 'QUIETUS') { ctx.beginPath(); ctx.arc(0, 0, 28, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-20, -20); ctx.lineTo(20, 20); ctx.stroke(); }
  else { ctx.beginPath(); ctx.arc(0, 0, 26, 0, 7); ctx.stroke(); ctx.rotate(gtime); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -20); ctx.stroke(); }
  ctx.restore();
}

// ---------- HUB (Halcyon's studio) ----------
const HubScene = { name: 'hub', menu: new Menu(),
  enter() { setMusic('hub'); WORLD = null; },
  resume() { setMusic('hub'); },
  update(dt) {
    const m = this.menu; m.begin(); const x = 60, bw = Math.min(440, UW * 0.36);
    const newTapes = save.tapes.filter(t => !save.seenTapes.includes(t)).length;
    const kit = DATA.kits.find(k => k.id === save.kit) || DATA.kits[0];
    let y = 190;
    m.add({ x, y, w: bw, h: 70, label: 'START RUN', sub: 'Free Hollow Verse · Kit: ' + kit.name, align: 'left', act: () => fadeTo(startRun) }); y += 82;
    m.add({ x, y, w: bw, h: 58, label: 'CRATES', sub: null, right: 'UPGRADES', rightColor: '#ffd23d', align: 'left', size: 22, act: () => pushScene(CrateScene()) }); y += 68;
    m.add({ x, y, w: bw, h: 58, label: 'TAPES', right: newTapes ? newTapes + ' NEW' : save.tapes.length + '/8', rightColor: newTapes ? '#ff3d9a' : 'rgba(255,255,255,0.6)', align: 'left', size: 22, act: () => pushScene(TapeListScene()) }); y += 68;
    m.add({ x, y, w: bw, h: 58, label: 'KIT', right: kit.name.toUpperCase(), rightColor: '#3dd8ff', align: 'left', size: 22, act: () => { const owned = DATA.kits.filter(k => save.kits[k.id]); const i = owned.findIndex(k => k.id === save.kit); save.kit = owned[(i + 1) % owned.length].id; persist(); } }); y += 68;
    m.add({ x, y, w: bw, h: 58, label: 'PRACTICE', right: 'TUTORIAL', rightColor: 'rgba(255,255,255,0.6)', align: 'left', size: 22, act: () => fadeTo(startTutorial) }); y += 68;
    m.add({ x, y, w: bw, h: 58, label: 'SETTINGS', align: 'left', size: 22, act: () => pushScene(SettingsScene()) });
    m.handle();
    if (backPressed()) fadeTo(() => setScene(TitleScene));
  },
  draw() {
    const pal = { bg: '#0a0614', a: '#ff8a3d', b: '#7c5cff', c: '#ffd23d', grid: '#ff8a3d', city: ['#ff8a3d', '#7c5cff', '#ffd23d'] };
    ctx.setTransform(1, 0, 0, 1, 0, 0); drawHorizon(pal, gtime, { horizon: 0.55, sunX: 0.7 });
    // studio window frame + desk
    ctx.setTransform(U, 0, 0, U, 0, 0);
    ctx.fillStyle = 'rgba(8,4,14,0.55)'; ctx.fillRect(0, 0, UW, 720);
    const bp = beatPulse(), dx = UW * 0.5, dw = UW * 0.5;
    { const dg = ctx.createLinearGradient(0, 520, 0, 720); dg.addColorStop(0, '#2a1626'); dg.addColorStop(1, '#0a0510'); ctx.fillStyle = dg; ctx.fillRect(dx - 40, 520, UW - dx + 40, 200); ctx.fillStyle = '#ff8a3d'; ctx.fillRect(dx - 40, 518, UW - dx + 40, 3);
      ctx.fillStyle = 'rgba(255,138,61,0.08)'; for (let i = 0; i < 6; i++) ctx.fillRect(dx - 40, 540 + i * 30, UW - dx + 40, 1);
      // lamp glow + record stack + poster
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; const lg = ctx.createRadialGradient(dx + 120, 520, 10, dx + 120, 520, 260); lg.addColorStop(0, 'rgba(255,170,90,' + (0.28 + bp * 0.06) + ')'); lg.addColorStop(1, 'rgba(255,170,90,0)'); ctx.fillStyle = lg; ctx.fillRect(dx - 160, 260, 560, 300); ctx.restore();
      for (let i = 0; i < 4; i++) { ctx.fillStyle = ['#111', '#1a1a1a', '#0d0d0d', '#151515'][i]; ctx.fillRect(UW - 300 + i * 4, 470 - i * 10, 120, 10); }
      vinylIcon(UW - 200, 600, 46, gtime * 1.4);
      ctx.save(); ctx.translate(dx + 170, 300); ctx.rotate(-0.05); ctx.fillStyle = '#1a0f22'; ctx.strokeStyle = '#3dd8ff'; ctx.lineWidth = 2; ctx.fillRect(0, 0, 150, 96); ctx.strokeRect(0, 0, 150, 96); text('LOUD IS', 75, 32, 20, '#3dd8ff', 'center', FONT_D, 900); text('LOVE', 75, 62, 26, '#ff3d9a', 'center', FONT_D, 900); ctx.restore(); }
    // speakers
    for (const sx of [dx + 10, UW - 120]) { ctx.save(); ctx.fillStyle = '#0c0712'; ctx.strokeStyle = '#7c5cff'; ctx.lineWidth = 3; rr(ctx, sx, 300, 110, 220, 10); ctx.fill(); ctx.stroke(); ctx.shadowColor = '#7c5cff'; ctx.shadowBlur = 10 + bp * 20; ctx.beginPath(); ctx.arc(sx + 55, 450, 34 + bp * 5, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.arc(sx + 55, 350, 18, 0, 7); ctx.stroke(); ctx.restore(); }
    // the Pulse drum machine
    const mx = dx + 160, mw = Math.max(260, UW - 300 - mx - 20 + 140), my = 430;
    const pw = Math.min(380, UW - mx - 150);
    ctx.save(); ctx.translate(mx, my); rr(ctx, 0, 0, pw, 84, 10); ctx.fillStyle = '#1b0f30'; ctx.fill(); ctx.strokeStyle = '#ff3d9a'; ctx.lineWidth = 3; ctx.shadowColor = '#ff3d9a'; ctx.shadowBlur = 16; ctx.stroke(); ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(pw * 0.62, 6); ctx.lineTo(pw * 0.55, 40); ctx.lineTo(pw * 0.66, 78); ctx.stroke();
    const step = Math.floor(SND.beat() * 2) % 8;
    for (let i = 0; i < 8; i++) { const lit = i === step; ctx.fillStyle = lit ? '#ff3d9a' : '#3a1a48'; ctx.fillRect(14 + i * ((pw - 28) / 8), 48, (pw - 28) / 8 - 6, 24); }
    text('THE PULSE', 14, 22, 16, '#ff3d9a', 'left', FONT_D, 800); ctx.restore();
    // title + stats
    glowText("HALCYON'S STUDIO", 60, 70, 40, '#ff8a3d', 'left');
    text('Lowtown basement · the light is still on', 62, 112, 22, 'rgba(255,255,255,0.7)', 'left');
    vinylIcon(78, 152, 16, gtime); text(Math.floor(save.vinyl) + ' VINYL', 104, 153, 26, '#ffd23d', 'left', FONT_D, 800);
    const sx = dx + 20; panel(sx, 150, Math.min(520, UW - sx - 40), 120, '#7c5cff', 0.7);
    const best = save.best; text('BEST RUN', sx + 22, 178, 18, '#b8a6ff', 'left', FONT_D, 700);
    text(best.district ? (DATA.districts[best.district - 1].name + ' · room ' + best.room) : 'No runs yet', sx + 22, 210, 24, '#fff', 'left', FONT_B, 700);
    text('Runs ' + save.runs + '   ·   City freed ' + save.wins + 'x   ·   Max combo ' + best.combo, sx + 22, 244, 20, 'rgba(255,255,255,0.7)', 'left', FONT_B, 600);
    this.menu.draw('#ff8a3d');
    if (topScene() === HubScene) hint(IN.touch ? '' : 'ARROWS / WASD TO CHOOSE · ENTER TO SELECT', 700);
  } };

function CrateScene() {
  return { name: 'crate', overlay: true, menu: new Menu(), flash: '',
    update() {
      const m = this.menu; m.begin(); const bw = Math.min(900, UW - 80), x = UW / 2 - bw / 2; let y = 130;
      for (const u of DATA.meta) {
        const lvl = save.meta[u.id], max = lvl >= u.costs.length, cost = u.costs[lvl];
        m.add({ x, y, w: bw, h: 58, align: 'left', size: 21, label: u.name + '  ' + '●'.repeat(lvl) + '○'.repeat(u.costs.length - lvl), sub: u.desc, right: max ? 'MAX' : cost + ' VINYL', rightColor: max ? '#3dffb5' : save.vinyl >= cost ? '#ffd23d' : '#ff6b8a',
          act: () => { if (max) return; if (save.vinyl < cost) { SND.sfx('miss'); this.flash = 'Not enough Vinyl. Runs drop Vinyl even when you fall.'; return; } save.vinyl -= cost; save.meta[u.id]++; persist(); SND.sfx('heal'); this.flash = u.name + ' upgraded!'; } }); y += 64;
      }
      for (const k of DATA.kits) { if (k.id === 'basic') continue; const own = save.kits[k.id];
        m.add({ x, y, w: bw, h: 52, align: 'left', size: 20, label: 'KIT · ' + k.name, sub: k.desc, right: own ? 'OWNED' : k.cost + ' VINYL', rightColor: own ? '#3dffb5' : save.vinyl >= k.cost ? '#ffd23d' : '#ff6b8a',
          act: () => { if (own) { save.kit = k.id; persist(); this.flash = k.name + ' equipped.'; return; } if (save.vinyl < k.cost) { SND.sfx('miss'); this.flash = 'Not enough Vinyl.'; return; } save.vinyl -= k.cost; save.kits[k.id] = true; save.kit = k.id; persist(); SND.sfx('heal'); this.flash = k.name + ' unlocked and equipped!'; } }); y += 56;
      }
      m.add({ x: UW / 2 - 120, y: y + 6, w: 240, h: 46, label: 'BACK', size: 20, act: () => popScene() });
      m.handle(); if (backPressed()) popScene();
    },
    draw() { dim(0.8); glowText("HALCYON'S CRATES", UW / 2, 52, 34, '#ffd23d'); vinylIcon(UW / 2 - 70, 96, 13, gtime); text(Math.floor(save.vinyl) + ' VINYL', UW / 2 - 50, 97, 24, '#ffd23d', 'left', FONT_D, 800);
      this.menu.draw('#ffd23d'); if (this.flash) text(this.flash, UW / 2, 708, 20, '#fff', 'center'); }
  };
}
function TapeListScene() {
  return { name: 'tapes', overlay: true, menu: new Menu(),
    update() {
      const m = this.menu; m.begin(); const bw = Math.min(820, UW - 80), x = UW / 2 - bw / 2; let y = 110;
      TAPE_ORDER.forEach((id, i) => { const T = DATA.tapes.find(t => t.id === id), got = save.tapes.includes(id), isNew = got && !save.seenTapes.includes(id);
        m.add({ x, y, w: bw, h: 56, align: 'left', size: 21, label: String(i + 1).padStart(2, '0') + '  ' + (got ? T.title : '? ? ?'), sub: got ? T.from : T.when, right: isNew ? 'NEW' : got ? '▶' : 'LOCKED', rightColor: isNew ? '#ff3d9a' : got ? '#ffd23d' : 'rgba(255,255,255,0.35)', disabled: !got,
          act: () => pushScene(TapeScene(id)) }); y += 62; });
      m.add({ x: UW / 2 - 120, y: y + 8, w: 240, h: 46, label: 'BACK', size: 20, act: () => popScene() });
      m.handle(); if (backPressed()) popScene();
    },
    draw() { dim(0.8); glowText('VOICE MEMOS', UW / 2, 56, 34, '#ffd23d'); this.menu.draw('#ffd23d'); }
  };
}

// ---------- SETTINGS ----------
function SettingsScene() {
  let confirmReset = false;
  return { name: 'settings', overlay: true, menu: new Menu(),
    update() {
      const s = save.settings, m = this.menu; m.begin(); const bw = Math.min(760, UW - 80), x = UW / 2 - bw / 2; let y = 120;
      const pct = v => Math.round(v * 100) + '%';
      const adjItem = (label, val, adj, sub) => { m.add({ x, y, w: bw, h: 56, align: 'left', size: 21, label, sub, right: '◀ ' + val + ' ▶', rightColor: '#3dd8ff', adj, act: () => adj(1) }); y += 64; };
      adjItem('MUSIC VOLUME', pct(s.music), d => { s.music = clamp(Math.round((s.music + d * 0.1) * 10) / 10, 0, 1); applySettings(); persist(); });
      adjItem('SFX VOLUME', pct(s.sfx), d => { s.sfx = clamp(Math.round((s.sfx + d * 0.1) * 10) / 10, 0, 1); applySettings(); persist(); SND.sfx('perfect'); });
      adjItem('BEAT OFFSET', (s.offset > 0 ? '+' : '') + s.offset + ' ms', d => { s.offset = clamp(s.offset + d * 10, -250, 250); applySettings(); persist(); }, 'Raise if your hits feel late (e.g. Bluetooth audio)');
      m.add({ x, y, w: bw, h: 56, align: 'left', size: 21, label: 'CALIBRATE TIMING', sub: 'Tap along to set the offset automatically', right: '▶', act: () => pushScene(CalibScene()) }); y += 64;
      adjItem('ASSIST MODE', s.assist ? 'ON' : 'OFF', () => { s.assist = !s.assist; persist(); }, 'Wider Perfect / Good timing windows');
      adjItem('SCREEN SHAKE', s.shake ? 'ON' : 'OFF', () => { s.shake = !s.shake; persist(); });
      adjItem('GLOW', s.glow ? 'HIGH' : 'LOW', () => { s.glow = !s.glow; persist(); }, 'Turn LOW if your device runs hot');
      m.add({ x: x, y: y + 4, w: bw / 2 - 8, h: 48, label: confirmReset ? 'TAP AGAIN TO ERASE' : 'RESET SAVE', size: 18, act: () => { if (!confirmReset) { confirmReset = true; return; } localStorage.removeItem(SAVE_KEY); save = loadSave(); applySettings(); confirmReset = false; setScene(TitleScene); } });
      m.add({ x: x + bw / 2 + 8, y: y + 4, w: bw / 2 - 8, h: 48, label: 'BACK', size: 20, act: () => popScene() });
      // left/right adjust on focused adj items
      const f = m.items[m.focus];
      if (f && f.adj) { if (isPressed('ArrowLeft', 'KeyA')) { f.adj(-1); SND.sfx('ui'); IN.pressed.delete('ArrowLeft'); IN.pressed.delete('KeyA'); } if (isPressed('ArrowRight', 'KeyD')) { f.adj(1); SND.sfx('ui'); IN.pressed.delete('ArrowRight'); IN.pressed.delete('KeyD'); } }
      for (const t of IN.taps) for (const it of m.items) if (it.adj && t.x > it.x && t.x < it.x + it.w && t.y > it.y && t.y < it.y + it.h && t.x < it.x + it.w * 0.75 && t.x > it.x + it.w * 0.55) { it.adj(-1); IN.taps.length = 0; SND.sfx('ui'); break; }
      m.handle(); if (backPressed()) popScene();
    },
    draw() { dim(0.85); glowText('SETTINGS', UW / 2, 60, 36, '#3dd8ff'); this.menu.draw('#3dd8ff'); }
  };
}
function CalibScene() {
  return { name: 'calib', overlay: true, errs: [], startBeat: 0, done: false, msg: '',
    enter() { this.prev = new Set(SND.layers); setMusic('calib'); this.startBeat = Math.ceil(SND.beat()); },
    exit() { SND.layers = this.prev; },
    update() {
      const tapsIn = IN.taps.length + IN.actions.filter(a => a.type === 'attack').length;
      const kp = isPressed('Space', 'KeyJ', 'Enter');
      if (backPressed()) { popScene(); return; }
      if (this.done) { if (kp || IN.taps.length) popScene(); IN.actions.length = 0; return; }
      if (tapsIn || kp) { const b = SND.beat(), n = Math.round(b); this.errs.push((b - n) * SND.spb() * 1000); SND.sfx('ui'); this.flashT = 0.15; }
      IN.actions.length = 0;
      if (this.errs.length >= 10) { const e = this.errs.slice(2).sort((a, b) => a - b); const med = e[Math.floor(e.length / 2)]; save.settings.offset = clamp(Math.round((save.settings.offset + med) / 5) * 5, -250, 250); applySettings(); persist(); this.done = true; this.msg = 'Offset set to ' + (save.settings.offset > 0 ? '+' : '') + save.settings.offset + ' ms'; SND.sfx('heal'); }
    },
    draw() {
      dim(0.92); glowText('CALIBRATE', UW / 2, 80, 36, '#3dd8ff');
      const bp = beatPulse(); ctx.save(); ctx.shadowColor = '#3dd8ff'; ctx.shadowBlur = 30 * bp; ctx.strokeStyle = '#3dd8ff'; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(UW / 2, 330, 60 + 90 * (1 - frac(SND.beat())), 0, 7); ctx.stroke(); ctx.fillStyle = hexA('#3dd8ff', 0.2 + bp * 0.7); ctx.beginPath(); ctx.arc(UW / 2, 330, 60, 0, 7); ctx.fill(); ctx.restore();
      if (this.done) { text(this.msg, UW / 2, 540, 30, '#3dffb5', 'center', FONT_D, 800); hint('TAP / ENTER TO GO BACK', 620); }
      else { text('Tap (or press Space) exactly on each kick you HEAR. ' + this.errs.length + ' / 10', UW / 2, 540, 26, '#fff', 'center'); text('Listen, do not watch: the circle is drawn with your current offset.', UW / 2, 580, 20, 'rgba(255,255,255,0.6)', 'center'); }
    }
  };
}

// ---------- TUTORIAL ----------
const TUT_GOAL = { 1: 4, 2: 2 };
const TUT_STEPS = [
  { t: 'WALK', s: () => IN.touch ? 'Put your thumb on the LEFT side of the screen and drag to walk.' : 'Press W A S D or the arrow keys to walk around.' },
  { t: 'HIT THE SPEAKERS', s: () => IN.touch ? 'Walk up to a speaker. Tap the HIT button: 4 hits. Hitting when NOW! flashes is a bonus.' : 'Walk up to a speaker. Press J or Space to hit it: 4 hits. Hitting when NOW! flashes is a bonus.' },
  { t: 'DASH', s: () => IN.touch ? 'Tap the DASH button to dash away fast: 2 dashes. Dashing when NOW! flashes goes further.' : 'Press K or Shift to dash away fast: 2 dashes. Dashing when NOW! flashes goes further.' },
  { t: 'FIGHT', s: () => IN.touch ? 'Now beat the red shapes! Walk close and tap HIT. Move away when a shape flashes.' : 'Now beat the red shapes! Walk close and press J or Space. Move away when a shape flashes.' },
  { t: 'YOU GOT IT', s: () => "That's it! Walk, hit, dash. Now go free the city." },
];
function tutSkipRect() { return { x: UW - 250, y: 22, w: 156, h: 48 }; }
function skipPractice() { save.tutorialDone = true; persist(); RUN = null; fadeTo(() => setScene(HubScene)); }
function startTutorial() {
  RUN = makeRun(true);
  setMusic('tut');
  WORLD = makeWorld(1100, 680, 'tut', DATA.districts[0].pal);
  WORLD.tut = { step: 0, count: 0, t: 0, lastB: -1, nowT: 0, advT: 0 };
  setScene(TutorialScene);
}
function tutEvent(w, ev, k, hits) {
  const T = w.tut; if (!T) return;
  if (T.step === 1 && ev === 'attack' && hits > 0) { T.count += hits; if (T.count >= TUT_GOAL[1]) tutNext(w); }
  else if (T.step === 1 && ev === 'attack' && hits === 0) { T.missT = 2; }
  if (T.step === 2 && ev === 'dash') { T.count++; if (T.count >= TUT_GOAL[2]) tutNext(w); }
}
function tutNext(w) {
  const T = w.tut; T.step++; T.count = 0; T.t = 0; SND.sfx('clear'); ringFx(w.p.x, w.p.y, 10, 300, 0.6, '#3dffb5', 6);
  if (T.step === 1) { makeEnemy(w, 'dummy', w.p.x - 110, w.p.y - 10); makeEnemy(w, 'dummy', w.p.x + 110, w.p.y - 10); SND.layers.add('808'); }
  if (T.step === 3) { w.enemies.length = 0; SND.layers.add('sub'); spawnList(w, [{ type: 'hush' }, { type: 'hush' }, { type: 'static' }], 2); }
  if (T.step === 4) { save.tutorialDone = true; persist(); SND.layers.add('rhodes'); setTimeout(() => fadeTo(() => { RUN = null; setScene(HubScene); }), 2600); }
}
function tutBeat(w) {
  const T = w.tut;
  if (T.step === 0 && w.p.moved > 400) tutNext(w);
  if (T.step === 3 && w.enemies.length === 0 && w.spawns.length === 0) tutNext(w);
}
const TutorialScene = { name: 'tutorial', gameControls: true,
  resume() { if (WORLD) WORLD.lastBeat = Math.floor(SND.beat()); },
  update(dt) {
    if (isPressed('Escape', 'KeyP')) { pushScene(PauseScene(true)); return; }
    const T0 = WORLD.tut; T0.t += dt;
    for (const tp of IN.taps) { const r = tutSkipRect(); if (tp.x > r.x && tp.x < r.x + r.w && tp.y > r.y && tp.y < r.y + r.h) { skipPractice(); return; } }
    if (T0.step < 4 && T0.t > 30) { T0.advT = 2.2; tutNext(WORLD); }
    if (T0.advT > 0) T0.advT -= dt;
    if (T0.missT > 0) T0.missT -= dt;
    { const b = Math.floor(SND.beat()); if (b !== T0.lastB) { T0.lastB = b; T0.nowT = 0.28; } if (T0.nowT > 0) T0.nowT -= dt; }
    if (GOD) WORLD.p.iframe = 1; updateWorld(WORLD, dt);
  },
  draw() {
    drawWorld(WORLD); bloom(0.6); ctx.setTransform(1, 0, 0, 1, 0, 0); vignette(0.5); drawHUD(WORLD);
    const T = WORLD.tut, st = TUT_STEPS[T.step], w = WORLD, p = w.p;
    const pw = Math.min(820, UW - 420), px = UW / 2 - pw / 2;
    const lines = wrap(st.s(), pw - 48, 24).slice(0, 3), ph = 52 + lines.length * 29;
    panel(px, 14, pw, ph, '#3dffb5', 0.88);
    text('PRACTICE ' + (Math.min(T.step + 1, 4)) + '/4 · ' + st.t, px + 24, 38, 21, '#3dffb5', 'left', FONT_D, 800);
    lines.forEach((l, i) => text(l, px + 24, 70 + i * 29, 24, '#fff', 'left'));
    if (T.step === 1 || T.step === 2) text(Math.min(T.count, TUT_GOAL[T.step]) + ' / ' + TUT_GOAL[T.step], px + pw - 24, 38, 26, '#ffd23d', 'right', FONT_D, 800);
    const sr = tutSkipRect(); rr(ctx, sr.x, sr.y, sr.w, sr.h, 12); ctx.fillStyle = 'rgba(10,6,24,0.85)'; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = '#ffd23d'; ctx.stroke();
    text('SKIP PRACTICE', sr.x + sr.w / 2, sr.y + sr.h / 2, 17, '#ffd23d', 'center', FONT_D, 800);
    if (T.advT > 0) text('Moving on to the next step!', UW / 2, 14 + ph + 26, 20, '#ffd23d', 'center', FONT_D, 700);
    const cs = H / (w.viewH || 540); ctx.save(); ctx.setTransform(cs, 0, 0, cs, W / 2 - w.cam.x * cs, H / 2 - w.cam.y * cs);
    if (T.step >= 1 && T.step <= 3) {
      const on = T.nowT > 0, sc = on ? 1 + T.nowT * 0.6 : 1;
      ctx.save(); ctx.globalAlpha = on ? 1 : 0.4; ctx.translate(p.x, p.y - 118); ctx.scale(sc, sc); ctx.font = '900 34px ' + FONT_D; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineWidth = 7; ctx.strokeStyle = 'rgba(0,0,0,0.75)'; ctx.strokeText(on ? 'NOW!' : '\u00b7 \u00b7 \u00b7', 0, 0); ctx.fillStyle = on ? '#ffe14d' : '#ffffff'; if (on) { ctx.shadowColor = '#ffd23d'; ctx.shadowBlur = 26; } ctx.fillText(on ? 'NOW!' : '\u00b7 \u00b7 \u00b7', 0, 0); ctx.restore();
    }
    if (T.step === 1 || T.step === 3) {
      for (const e of w.enemies) { if (e.pop > 0.2) continue; const bob = Math.sin(gtime * 6) * 6, ay = e.y - e.r - 34 + bob; ctx.save(); ctx.translate(e.x, ay); ctx.fillStyle = '#3dffb5'; ctx.shadowColor = '#3dffb5'; ctx.shadowBlur = 16; ctx.beginPath(); ctx.moveTo(0, 18); ctx.lineTo(-16, -8); ctx.lineTo(-6, -8); ctx.lineTo(-6, -22); ctx.lineTo(6, -22); ctx.lineTo(6, -8); ctx.lineTo(16, -8); ctx.closePath(); ctx.fill(); ctx.restore();
        ctx.font = '800 15px ' + FONT_D; ctx.textAlign = 'center'; ctx.fillStyle = '#3dffb5'; ctx.fillText('TARGET', e.x, ay - 34); }
      let best = null, bd = 1e9; for (const e of w.enemies) { const d = Math.hypot(e.x - p.x, e.y - p.y); if (d < bd) { bd = d; best = e; } }
      if (best && bd > 150) { const a = angTo(p, best); ctx.save(); ctx.strokeStyle = 'rgba(61,255,181,0.7)'; ctx.lineWidth = 4; ctx.setLineDash([10, 12]); ctx.lineDashOffset = -gtime * 40; ctx.beginPath(); ctx.moveTo(p.x + Math.cos(a) * 40, p.y + Math.sin(a) * 40); ctx.lineTo(best.x - Math.cos(a) * (best.r + 10), best.y - Math.sin(a) * (best.r + 10)); ctx.stroke(); ctx.restore(); }
      if (T.missT > 0) { ctx.font = '700 18px ' + FONT_B; ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.fillText('Get closer to the speaker!', p.x, p.y + 62); }
    }
    ctx.restore();
  } };

// ---------- RUN ----------
function startRun() {
  RUN = makeRun(false); save.runs++; persist();
  enterDistrict(0);
}
function enterDistrict(d) {
  RUN.district = d; RUN.room = 0; RUN.rerolls = save.meta.reroll;
  setMusic('run');
  startRoom(true);
}
function startRoom(first = false) {
  const d = RUN.district, D = DATA.districts[d], type = RUN.roomTypes[RUN.room];
  const size = type === 'boss' ? [1400, 860] : type === 'elite' ? [1400, 840] : (d === 0 && RUN.room === 0 ? [1250, 760] : [1500, 880]);
  WORLD = makeWorld(size[0], size[1], type, D.pal);
  if (d === 0 && type === 'boss') RUN.hp = Math.max(RUN.hp, Math.min(RUN.maxHp, 5)); // breather before the first boss
  WORLD.waves = type === 'boss' ? [] : genWaves(d, RUN.room, type);
  WORLD.muffleBase = type === 'combat' ? 2200 : 18000;
  SND.setMuffle(type === 'combat' ? 2200 : 18000, 0.3);
  WORLD.onClear = afterRoom; WORLD.onDeath = () => runOver(false);
  if (first) { WORLD.banner = D.name; WORLD.bannerSub = 'DISTRICT ' + D.id + ' · ' + D.bpm + ' BPM · ' + D.tag; WORLD.bannerT = 3; }
  else if (type === 'elite') { WORLD.banner = DATA.eliteNames[D.elite]; WORLD.bannerSub = 'MINI-BOSS'; WORLD.bannerT = 2.4; }
  WORLD.ticker = pick(DATA.pa); WORLD.tickerT = 5;
  if (RUN.lastPick) { const c = RUN.lastPick, Dd = c.kind === 'sample' ? DATA.samples[c.id] : DATA.mix[c.id]; floatText(WORLD.p.x, WORLD.p.y - 70, '+ ' + Dd.name.toUpperCase() + (c.kind === 'sample' ? ' JOINS THE TRACK' : ''), Dd.color, 20, 2.2, -30); RUN.lastPick = null; }
  setScene(RunScene);
  if (type === 'boss') {
    const bossType = D.boss;
    pushScene(DialogueScene(DATA.dialogue['boss' + (d + 1)], () => {
      WORLD.spawns.push({ type: bossType, elite: false, x: WORLD.aw / 2, y: WORLD.ah * 0.3, left: 2, total: 2 }); WORLD.total = 1;
      WORLD.banner = DATA.bossNames[bossType]; WORLD.bannerSub = 'DISTRICT BOSS'; WORLD.bannerT = 2.5;
    }));
    if (bossType === 'conductor') WORLD.onBossMid = () => pushScene(DialogueScene(DATA.dialogue.boss3mid));
  }
}
function recordBest() {
  const b = save.best, dd = RUN.district + 1, rr2 = RUN.room + 1;
  if (dd > b.district || (dd === b.district && rr2 > b.room)) { b.district = dd; b.room = rr2; }
  b.combo = Math.max(b.combo, RUN.maxCombo); b.score = Math.max(b.score, RUN.score); persist();
}
function playTapes(ids, then) { if (!ids.length) return then(); const id = ids.shift(); pushScene(TapeScene(id, () => playTapes(ids, then))); }
function afterRoom() {
  const type = RUN.roomTypes[RUN.room];
  if ((type === 'elite' || RUN.district === 0) && WORLD.p.hp < WORLD.p.maxHp) { WORLD.p.hp++; }
  RUN.hp = WORLD.p.hp; RUN.maxHp = WORLD.p.maxHp; recordBest();
  playTapes(RUN.pendingTapes.splice(0), () => {
    if (type === 'boss') districtDone();
    else pushScene(UpgradeScene(() => { RUN.room++; fadeTo(() => startRoom()); }));
  });
}
function districtDone() {
  const d = RUN.district, tape = ['t3', 't5', 't7'][d];
  if (d === 2) {
    save.wins++; RUN.won = true; unlockTape('t7');
    pushScene(DialogueScene(DATA.dialogue.ending, () => playTapes(['t7'], () => runOver(true))));
    return;
  }
  unlockTape(tape);
  playTapes([tape], () => pushScene(DialogueScene(DATA.dialogue['d' + (d + 2)], () => fadeTo(() => { RUN.hp = Math.min(RUN.maxHp, RUN.hp + 2); enterDistrict(d + 1); }))));
}
function runOver(won) {
  recordBest();
  const bonus = Math.floor(RUN.maxCombo / 4);
  const earned = Math.floor(RUN.vinyl) + bonus;
  save.vinyl += earned; if (!won) save.deaths++;
  let newTape = null; if (!won && unlockTape('t8')) newTape = 't8';
  persist();
  RUN.earned = earned; RUN.bonus = bonus;
  setScene(won ? EndingScene() : GameOverScene(newTape));
}
const RunScene = { name: 'run', gameControls: true,
  resume() { if (WORLD) WORLD.lastBeat = Math.floor(SND.beat()); setMusic('run'); if (WORLD && WORLD.mode !== 'combat') SND.setMuffle(18000); },
  update(dt) {
    if (isPressed('Escape', 'KeyP') && !WORLD.dead) { pushScene(PauseScene(false)); return; }
    if (GOD) WORLD.p.iframe = 1;
    updateWorld(WORLD, dt);
  },
  draw() {
    drawWorld(WORLD); bloom(0.6); ctx.setTransform(1, 0, 0, 1, 0, 0); vignette(0.5);
    if (WORLD.flash > 0) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = WORLD.flash * 0.35; ctx.drawImage(cv, 7 * DPR, 0); ctx.drawImage(cv, -7 * DPR, 0); ctx.restore(); ctx.fillStyle = hexA(WORLD.flashColor, WORLD.flash * 0.25); ctx.fillRect(0, 0, W, H); }
    if (WORLD.dead) { ctx.fillStyle = 'rgba(40,0,10,' + Math.min(0.6, WORLD.deadT * 0.5) + ')'; ctx.fillRect(0, 0, W, H); }
    drawHUD(WORLD);
    if (WORLD.dead) { ctx.setTransform(U, 0, 0, U, 0, 0); glowText('THE BEAT DROPS', UW / 2, 330, 52, '#ff2050'); }
  } };
function PauseScene(tut) {
  return { name: 'pause', overlay: true, menu: new Menu(),
    enter() { SND.setMuffle(900, 0.2); },
    update() {
      const m = this.menu; m.begin(); const bw = 380, x = UW / 2 - bw / 2;
      m.add({ x, y: 260, w: bw, h: 62, label: 'RESUME', act: () => popScene() });
      m.add({ x, y: 334, w: bw, h: 56, label: 'SETTINGS', size: 22, act: () => pushScene(SettingsScene()) });
      m.add({ x, y: 402, w: bw, h: 56, label: tut ? 'SKIP PRACTICE' : 'ABANDON RUN', size: 22, act: () => { popScene(); if (tut) { save.tutorialDone = true; persist(); RUN = null; fadeTo(() => setScene(HubScene)); } else runOver(false); } });
      m.handle(); if (isPressed('Escape', 'KeyP')) popScene();
    },
    draw() { dim(0.6); glowText('PAUSED', UW / 2, 180, 48, '#3dd8ff'); if (RUN && !tut) text('Samples: ' + (RUN.samples.map(s => DATA.samples[s].name).join(', ') || 'none yet'), UW / 2, 500, 20, 'rgba(255,255,255,0.7)', 'center'); this.menu.draw('#3dd8ff'); }
  };
}

// ---------- UPGRADE PICK ----------
function genChoices() {
  const avail = shuffle(Object.keys(DATA.samples).filter(k => !RUN.samples.includes(k)));
  const ch = avail.slice(0, 3).map(k => ({ kind: 'sample', id: k }));
  const mixes = shuffle(Object.keys(DATA.mix).slice());
  if (WORLD && WORLD.p.hp <= 2) mixes.unshift('chain');
  while (ch.length < 3) ch.push({ kind: 'mix', id: mixes.shift() || 'comp' });
  if (Math.random() < 0.35 || (WORLD && WORLD.p.hp <= 2)) ch[2] = { kind: 'mix', id: mixes[0] };
  return ch;
}
function applyChoice(c) {
  RUN.lastPick = c;
  if (c.kind === 'sample') { RUN.samples.push(c.id); SND.layers.add(c.id); }
  else { RUN.mixes.push(c.id);
    if (c.id === 'gain') { RUN.maxHp++; RUN.hp++; } if (c.id === 'comp') RUN.dmgMul *= 1.25; if (c.id === 'chain') RUN.hp = Math.min(RUN.maxHp, RUN.hp + 2); if (c.id === 'swing') RUN.timing += 0.015; }
}
function UpgradeScene(onDone) {
  let choices = genChoices(); let t = 0;
  return { name: 'upgrade', overlay: true, menu: new Menu(),
    exit() { SND.preview = null; },
    update(dt) {
      t += dt; const m = this.menu; m.begin();
      const n = choices.length, cw = Math.min(340, (UW - 120) / 3 - 20), chh = 400, gap = 24, x0 = UW / 2 - (n * cw + (n - 1) * gap) / 2;
      choices.forEach((c, i) => m.add({ x: x0 + i * (cw + gap), y: 170, w: cw, h: chh, tapFocusFirst: true, choice: c, custom: (it, f) => drawCard(it, f, t), act: () => { applyChoice(c); SND.sfx('heal'); popScene(); onDone && onDone(); } }));
      if (RUN.rerolls > 0) m.add({ x: UW / 2 - 140, y: 572, w: 280, h: 48, label: 'DIG DEEPER (' + RUN.rerolls + ')', size: 18, act: () => { RUN.rerolls--; choices = genChoices(); } });
      m.handle();
      const f = m.items[m.focus]; SND.preview = f && f.choice && f.choice.kind === 'sample' ? f.choice.id : null;
    },
    draw() {
      dim(0.84);
      glowText('BUILD YOUR BEAT', UW / 2, 62, 40, '#ffd23d');
      text('The city remembers a sound. Pick a sample: it joins the track AND gives you a power.', UW / 2, 112, 23, 'rgba(255,255,255,0.8)', 'center');
      this.menu.draw('#ffd23d');
      // current track
      const s = RUN.samples; const ps = 34, tx = UW / 2 - (s.length * (ps + 8)) / 2;
      text('YOUR TRACK', UW / 2, 645, 16, 'rgba(255,255,255,0.55)', 'center', FONT_D, 700);
      s.forEach((k, i) => drawPad(tx + i * (ps + 8), 662, ps, DATA.samples[k].code, DATA.samples[k].color, 0.2));
      if (!s.length) text('(just the Pulse)', UW / 2, 680, 18, 'rgba(255,255,255,0.4)', 'center');
      hint(IN.touch ? 'TAP A CARD TO PREVIEW IT · TAP AGAIN TO ADD IT' : 'HOVER / ARROWS TO PREVIEW · ENTER OR CLICK TO ADD', 150);
    } };
}
function drawCard(it, f, t) {
  const c = it.choice, isS = c.kind === 'sample', D = isS ? DATA.samples[c.id] : DATA.mix[c.id], col = D.color;
  const lift = f ? -10 : 0, x = it.x, y = it.y + lift, w = it.w, h = it.h, bp = beatPulse();
  ctx.save(); rr(ctx, x, y, w, h, 18);
  const g = ctx.createLinearGradient(x, y, x, y + h); g.addColorStop(0, hexA(col, f ? 0.3 : 0.16)); g.addColorStop(1, 'rgba(8,4,20,0.95)'); ctx.fillStyle = g; ctx.fill();
  ctx.lineWidth = f ? 4 : 2; ctx.strokeStyle = f ? col : hexA(col, 0.5); ctx.shadowColor = col; ctx.shadowBlur = f ? 30 + bp * 15 : 6; ctx.stroke(); ctx.restore();
  text(isS ? 'SAMPLE' : 'MIX UPGRADE', x + w / 2, y + 30, 16, hexA(col, 0.9), 'center', FONT_D, 800);
  const ps = Math.min(120, w * 0.42); drawPad(x + w / 2 - ps / 2, y + 52, ps, D.code, col, f ? bp : 0.2);
  text(D.name.toUpperCase(), x + w / 2, y + 52 + ps + 34, Math.min(26, w / 11), '#fff', 'center', FONT_D, 800);
  let yy = y + 52 + ps + 74;
  if (isS) { text('♪ ADDS TO TRACK', x + 22, yy, 15, hexA(col, 0.9), 'left', FONT_D, 700); yy += 24; wrap(D.layer, w - 44, 21).forEach(l => { text(l, x + 22, yy, 21, 'rgba(255,255,255,0.85)', 'left'); yy += 24; }); yy += 8; }
  text('⚡ POWER', x + 22, yy, 15, hexA(col, 0.9), 'left', FONT_D, 700); yy += 24;
  wrap(D.power, w - 44, 21).forEach(l => { text(l, x + 22, yy, 21, '#fff', 'left', FONT_B, 700); yy += 24; });
  if (f && isS) { for (let i = 0; i < 5; i++) { const lv = SND.freq ? SND.freq[4 + i * 4] / 255 : 0.3; ctx.fillStyle = hexA(col, 0.9); ctx.fillRect(x + w - 70 + i * 10, y + 40 - lv * 24, 6, lv * 24 + 2); } text('♪ LIVE', x + 20, y + 30, 14, col, 'left', FONT_D, 800); }
}

// ---------- GAME OVER / ENDING ----------
function GameOverScene(newTape) {
  return { name: 'gameover', menu: new Menu(),
    enter() { SND.setMuffle(1400, 0.5); },
    update() {
      const m = this.menu; m.begin(); const bw = 320;
      m.add({ x: UW / 2 - bw - 10, y: 560, w: bw, h: 62, label: 'RUN IT BACK', act: () => fadeTo(startRun) });
      m.add({ x: UW / 2 + 10, y: 560, w: bw, h: 62, label: "TO THE STUDIO", size: 22, act: () => fadeTo(() => { setScene(HubScene); if (newTape) pushScene(TapeScene(newTape)); }) });
      m.handle();
    },
    draw() {
      bgHorizon(DATA.districts[RUN.district].pal, 0.6);
      glowText('THE CITY GOES QUIET', UW / 2, 110, 52, '#ff2050');
      const D = DATA.districts[RUN.district];
      text('Fell in ' + D.name + ', room ' + (RUN.room + 1) + ' of 5', UW / 2, 175, 26, '#fff', 'center', FONT_B, 700);
      const rows = [['QUIETUS UNITS FREED', RUN.kills], ['MAX COMBO', RUN.maxCombo], ['VINYL COLLECTED', Math.floor(RUN.vinyl)], ['COMBO BONUS', '+' + RUN.bonus], ['TOTAL VINYL', Math.floor(save.vinyl)]];
      const pw = 560, px = UW / 2 - pw / 2; panel(px, 210, pw, 220, '#ff2050', 0.8);
      rows.forEach((r, i) => { text(r[0], px + 30, 245 + i * 38, 22, 'rgba(255,255,255,0.75)', 'left', FONT_D, 700); text(String(r[1]), px + pw - 30, 245 + i * 38, 24, i === 4 ? '#ffd23d' : '#fff', 'right', FONT_D, 800); });
      text('YOUR TRACK', UW / 2, 462, 16, 'rgba(255,255,255,0.6)', 'center', FONT_D, 700);
      const s = RUN.samples, ps = 46, tx = UW / 2 - (s.length * (ps + 8)) / 2; s.forEach((k, i) => drawPad(tx + i * (ps + 8), 480, ps, DATA.samples[k].code, DATA.samples[k].color, 0.2));
      if (newTape) text('NEW TAPE IN THE STUDIO: "Get Up"', UW / 2, 650, 20, '#ffd23d', 'center', FONT_D, 700);
      this.menu.draw('#ff2050');
    } };
}
function EndingScene() {
  return { name: 'ending', menu: new Menu(), t: 0,
    enter() { SND.setMuffle(18000); SND.setBpm(92); SND.setProgression(DATA.titleProg); SND.layers = new Set(Object.keys(DATA.samples)); },
    update(dt) { this.t += dt; const m = this.menu; m.begin(); m.add({ x: UW / 2 - 180, y: 600, w: 360, h: 62, label: 'BACK TO THE STUDIO', size: 22, act: () => fadeTo(() => setScene(HubScene)) }); if (this.t > 2) m.handle(); },
    draw() {
      bgHorizon(DATA.districts[2].pal, 0.35);
      glowText('HOLLOW VERSE IS LOUD AGAIN', UW / 2, 110, Math.min(52, UW / 26), '#ffd23d');
      text('You freed all three districts and brought Mara home.', UW / 2, 175, 26, '#fff', 'center', FONT_B, 700);
      const pw = 620, px = UW / 2 - pw / 2; panel(px, 215, pw, 200, '#ffd23d', 0.8);
      const rows = [['QUIETUS UNITS FREED', RUN.kills], ['MAX COMBO', RUN.maxCombo], ['VINYL EARNED', RUN.earned], ['TIMES THE CITY WAS FREED', save.wins]];
      rows.forEach((r, i) => { text(r[0], px + 30, 252 + i * 42, 22, 'rgba(255,255,255,0.75)', 'left', FONT_D, 700); text(String(r[1]), px + pw - 30, 252 + i * 42, 24, '#fff', 'right', FONT_D, 800); });
      const s = RUN.samples, ps = 42, tx = UW / 2 - (s.length * (ps + 8)) / 2; s.forEach((k, i) => drawPad(tx + i * (ps + 8), 440, ps, DATA.samples[k].code, DATA.samples[k].color, beatPulse()));
      text('PULSEBOUND · story, code & music generated live in your browser · made for Laker Beat Maker', UW / 2, 530, 18, 'rgba(255,255,255,0.6)', 'center', FONT_D, 600);
      text('Some music you hear. Some you feel.', UW / 2, 565, 24, '#ff6bf0', 'center', FONT_B, 700);
      this.menu.draw('#ffd23d');
    } };
}

// ---------- HUD ----------
function drawHUD(w) {
  ctx.setTransform(U, 0, 0, U, 0, 0);
  const p = w.p, pal = w.pal, bp = beatPulse(), beat = SND.beat(), tut = !!w.tut;
  // volume bars
  text('VOL', 26, 36, 16, 'rgba(255,255,255,0.7)', 'left', FONT_D, 800);
  for (let i = 0; i < p.maxHp; i++) {
    const x = 72 + i * 22, filled = i < p.hp, low = p.hp <= 2, col = low ? '#ff2050' : '#3dffb5';
    ctx.save(); rr(ctx, x, 20, 15, 32, 4); ctx.fillStyle = filled ? col : 'rgba(255,255,255,0.08)'; if (filled) { ctx.shadowColor = col; ctx.shadowBlur = 10 + (low ? bp * 14 : 0); } ctx.fill(); ctx.restore();
  }
  if (!tut && RUN) { vinylIcon(40, 78, 13, gtime * 2); text(String(Math.floor(RUN.vinyl)), 62, 79, 24, '#ffd23d', 'left', FONT_D, 800); }
  // district + rooms
  if (!tut && RUN) {
    const D = DATA.districts[RUN.district]; text(D.name, UW / 2, 28, 20, pal.a, 'center', FONT_D, 800);
    for (let i = 0; i < 5; i++) { const x = UW / 2 + (i - 2) * 30, y = 56, cur = i === RUN.room, done = i < RUN.room; ctx.fillStyle = done ? pal.a : cur ? '#fff' : 'rgba(255,255,255,0.2)';
      if (i === 4) { ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI / 4); ctx.fillRect(-6, -6, 12, 12); ctx.restore(); } else if (i === 2) { ctx.beginPath(); ctx.arc(x, y, cur ? 7 : 5.5, 0, 7); ctx.fill(); ctx.strokeStyle = '#ffd23d'; ctx.lineWidth = 2; ctx.stroke(); } else { ctx.beginPath(); ctx.arc(x, y, cur ? 7 : 5, 0, 7); ctx.fill(); } }
  }
  // boss bar
  const boss = w.enemies.find(e => e.boss || e.elite);
  if (boss) {
    const bw = Math.min(640, UW * 0.46), x = UW / 2 - bw / 2, y = 92, name = boss.boss ? DATA.bossNames[boss.type] : DATA.eliteNames[boss.type] || 'ELITE';
    text(name, UW / 2, y - 8, 18, boss.boss ? '#fff' : '#ffd23d', 'center', FONT_D, 800);
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(x, y + 6, bw, 12); ctx.save(); ctx.shadowColor = pal.enemy; ctx.shadowBlur = 12; ctx.fillStyle = boss.boss ? pal.enemy : '#ffd23d'; ctx.fillRect(x, y + 6, bw * clamp(boss.hp / boss.maxHp, 0, 1), 12); ctx.restore();
    if (boss.boss) { ctx.fillStyle = 'rgba(255,255,255,0.5)'; for (const fr of boss.type === 'conductor' ? [0.33, 0.66] : [0.5]) ctx.fillRect(x + bw * fr - 1, y + 4, 2, 16); }
  }
  // PA ticker
  if (w.tickerT > 0 && !boss) { const a = clamp(w.tickerT, 0, 1), s = w.ticker.slice(0, Math.floor((5 - w.tickerT) * 40)); ctx.globalAlpha = a; text(s, UW / 2, 92, 19, '#ff6b8a', 'center', FONT_B, 700); ctx.globalAlpha = 1; }
  // pause button
  const L = touchLayout(); ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(L.pause.x, L.pause.y, 24, 0, 7); ctx.stroke(); ctx.fillStyle = '#fff'; ctx.fillRect(L.pause.x - 8, L.pause.y - 9, 5, 18); ctx.fillRect(L.pause.x + 3, L.pause.y - 9, 5, 18); ctx.restore();
  // mixer (your track)
  if (RUN && RUN.samples.length) {
    const ps = 30, n = RUN.samples.length, cols = Math.min(n, 6), now = SND.now();
    text('YOUR TRACK', UW - 92, 92, 13, 'rgba(255,255,255,0.5)', 'right', FONT_D, 700);
    RUN.samples.forEach((k, i) => { const S = DATA.samples[k], lt = SND.lastStepPlayed[k] || -9, dt = now - lt, lit = dt >= 0 && dt < 0.25 ? 1 - dt / 0.25 : 0;
      const cx = UW - 92 - ps - (i % cols) * (ps + 6), cy = 104 + Math.floor(i / cols) * (ps + 6); drawPad(cx, cy, ps, S.code, S.color, lit); });
  }
  // beat track
  const cx = UW / 2, by = IN.touch ? 680 : 668, ppb = 150, win = windows();
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = 'rgba(255,255,255,0.06)'; ctx.fillRect(cx - ppb * 2.6, by - 2, ppb * 5.2, 4);
  ctx.fillStyle = hexA('#ffd23d', 0.18); const gw = win.good / SND.spb() * ppb; ctx.fillRect(cx - gw, by - 14, gw * 2, 28);
  for (let k = -1; k <= 3; k++) { const bi = Math.floor(beat) + k, d = bi - beat; if (d < -0.25 || d > 2.6) continue; const off = d * ppb, a = clamp(1 - Math.abs(d) / 2.6, 0, 1), down = mod(bi, 4) === 0;
    ctx.fillStyle = hexA(down ? pal.a : '#ffffff', a * (d < 0 ? 0.4 : 0.9)); const hh = down ? 30 : 20; ctx.fillRect(cx - off - 3, by - hh / 2, 6, hh); ctx.fillRect(cx + off - 3, by - hh / 2, 6, hh); }
  ctx.restore();
  ctx.save(); ctx.translate(cx, by); ctx.rotate(Math.PI / 4); ctx.shadowColor = '#ffd23d'; ctx.shadowBlur = 10 + bp * 25; ctx.strokeStyle = '#ffd23d'; ctx.lineWidth = 3; const ds = 13 + bp * 5; ctx.strokeRect(-ds, -ds, ds * 2, ds * 2); ctx.restore();
  if (w.lastJudge) { const age = (performance.now() - w.lastJudge.t) / 1000; if (age < 0.6) { const ex = clamp(w.lastJudge.err / SND.spb() * ppb, -ppb, ppb); ctx.globalAlpha = 1 - age / 0.6; ctx.fillStyle = w.lastJudge.k === 'perfect' ? '#ffd23d' : w.lastJudge.k === 'good' ? '#3dd8ff' : '#8a8aa0'; ctx.fillRect(cx + ex - 2, by - 22, 4, 44); ctx.globalAlpha = 1; } }
  // combo
  if (p.combo > 1) { const big = p.combo >= 8; text(p.combo + ' COMBO', cx - 26, by - 40, big ? 26 : 22, big ? '#ffd23d' : '#fff', 'right', FONT_D, 800); text('x' + comboMul(p).toFixed(2), cx + 26, by - 40, 22, '#ff3d9a', 'left', FONT_D, 800); }
  // banner
  if (w.bannerT > 0 && topScene() && topScene().gameControls) { const a = clamp(w.bannerT * 2, 0, 1), sc = 1 + Math.max(0, w.bannerT - 2) * 0.3; ctx.globalAlpha = a; glowText(w.banner, UW / 2, 250, Math.min(64, UW / 18) * sc, pal.a); text(w.bannerSub, UW / 2, 305, 22, '#fff', 'center', FONT_D, 700); ctx.globalAlpha = 1; }
  // touch controls
  if (IN.touch) {
    ctx.save(); ctx.globalAlpha = 0.9;
    const j = IN.joy; const jx = j.id !== null ? j.cx : 170, jy = j.id !== null ? j.cy : 560;
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(jx, jy, 70, 0, 7); ctx.stroke();
    ctx.fillStyle = 'rgba(61,216,255,0.35)'; ctx.beginPath(); ctx.arc(jx + j.dx * 70, jy + j.dy * 70, 32, 0, 7); ctx.fill();
    const A = L.attack, Dd = L.dash, bf = frac(beat);
    ctx.strokeStyle = hexA('#ffd23d', 0.3 + bf * 0.6); ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(A.x, A.y, A.r + 40 * (1 - bf), 0, 7); ctx.stroke();
    ctx.fillStyle = IN.btnDown.attack !== null ? 'rgba(255,61,154,0.55)' : 'rgba(255,61,154,0.22)'; ctx.strokeStyle = '#ff3d9a'; ctx.beginPath(); ctx.arc(A.x, A.y, A.r, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = IN.btnDown.dash !== null ? 'rgba(61,216,255,0.55)' : 'rgba(61,216,255,0.22)'; ctx.strokeStyle = '#3dd8ff'; ctx.beginPath(); ctx.arc(Dd.x, Dd.y, Dd.r, 0, 7); ctx.fill(); ctx.stroke();
    ctx.restore();
    text('HIT', A.x, A.y, 26, '#fff', 'center', FONT_D, 800); text('DASH', Dd.x, Dd.y, 18, '#fff', 'center', FONT_D, 800);
    if (p.dashCd > 0) { ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(Dd.x, Dd.y, Dd.r - 4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(p.dashCd / 0.7, 0, 1)); ctx.stroke(); }
  } else if (tut) {
    text('MOVE: WASD/ARROWS   ·   HIT: J / SPACE / CLICK   ·   DASH: K / SHIFT / RIGHT-CLICK   ·   PAUSE: ESC', UW / 2, 708, 15, 'rgba(255,255,255,0.5)', 'center', FONT_D, 600);
  }
}

// ---------- main loop ----------
let lastT = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0, (now - lastT) / 1000)); lastT = now; gtime += dt;
  SND.update(); SND.analyse();
  const top = topScene();
  const portrait = IN.touch && H > W * 1.05;
  if (top && !portrait) top.update(dt);
  let i = sceneStack.length - 1; while (i > 0 && sceneStack[i].overlay) i--;
  for (let k = Math.max(0, i); k < sceneStack.length; k++) { ctx.setTransform(U, 0, 0, U, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; sceneStack[k].draw(); }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (fade.target || fade.a > 0) {
    if (fade.target) { fade.a = Math.min(1, fade.a + dt * 5); if (fade.a >= 1) { const cb = fade.cb; fade.cb = null; fade.target = 0; cb && cb(); } }
    else fade.a = Math.max(0, fade.a - dt * 4);
    ctx.fillStyle = 'rgba(4,2,10,' + fade.a + ')'; ctx.fillRect(0, 0, W, H);
  }
  if (portrait) { ctx.fillStyle = '#08040f'; ctx.fillRect(0, 0, W, H); const ps = W / 520; ctx.setTransform(ps, 0, 0, ps, 0, 0); const cy = H / ps / 2;
    ctx.save(); ctx.translate(260, cy - 110); ctx.rotate(Math.sin(gtime * 2) * 0.6 - 0.6); ctx.strokeStyle = '#3dd8ff'; ctx.lineWidth = 5; rr(ctx, -30, -55, 60, 110, 10); ctx.stroke(); ctx.restore();
    glowText('ROTATE YOUR PHONE', 260, cy + 10, 34, '#3dd8ff'); text('Pulsebound plays in landscape.', 260, cy + 60, 24, '#fff', 'center'); }
  const t2 = topScene(); if (!t2 || !t2.gameControls) IN.actions.length = 0;
  IN.pressed.clear(); IN.taps.length = 0; IN.anyKey = false;
}
setInterval(() => SND.update(), 25);
document.addEventListener('visibilitychange', () => { const t = topScene(); if (document.hidden && t && t.gameControls && !(WORLD && WORLD.dead)) pushScene(PauseScene(t === TutorialScene)); });

// ---------- boot ----------
window.PB = {
  get scene() { const t = topScene(); return t ? t.name : null; }, get stack() { return sceneStack.map(s => s.name); },
  get save() { return save; }, get run() { return RUN; }, get world() { return WORLD; }, SND, DATA,
};
if (DEV) {
  window.PB.dev = {
    god(on = true) { GOD = on; },
    startRun(opts = {}) { RUN = makeRun(false); if (opts.samples) RUN.samples = opts.samples.slice(); RUN.district = opts.district || 0; RUN.room = opts.room || 0; if (opts.vinyl) RUN.vinyl = opts.vinyl; setMusic('run'); startRoom(!!opts.banner); },
    tutorial() { startTutorial(); },
    hub() { setScene(HubScene); },
    title() { setScene(TitleScene); },
    tape(id) { pushScene(TapeScene(id)); },
    upgrade() { pushScene(UpgradeScene(() => {})); },
    killAll() { if (WORLD) for (const e of WORLD.enemies.slice()) killEnemy(WORLD, e); },
    damageBoss(f) { if (WORLD && WORLD.boss) { const b = WORLD.boss; damageEnemy(WORLD, b, b.maxHp * f, true, 0); } },
    tapOnBeat(type = 'attack', early = 0) {
      const code = type === 'attack' ? 'KeyJ' : 'KeyK';
      const b = SND.beat(), nb = Math.ceil(b + 0.15), ms = (nb - b) * SND.spb() * 1000 - early;
      return new Promise(res => setTimeout(() => { window.dispatchEvent(new KeyboardEvent('keydown', { code, key: code })); window.dispatchEvent(new KeyboardEvent('keyup', { code, key: code })); res(nb); }, Math.max(0, ms)));
    },
    give(n) { save.vinyl += n; persist(); },
    unlockAllTapes() { DATA.tapes.forEach(t => unlockTape(t.id)); },
    setSave(obj) { Object.assign(save, obj); persist(); },
  };
}
const startGame = () => { setScene(TitleScene); requestAnimationFrame(frame); };
if (document.fonts && document.fonts.load) Promise.race([Promise.all([document.fonts.load('800 20px Orbitron'), document.fonts.load('700 20px Rajdhani'), document.fonts.load('600 20px Rajdhani')]), new Promise(r => setTimeout(r, 1500))]).then(startGame, startGame);
else startGame();
