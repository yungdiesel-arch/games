// Pulsebound — live WebAudio soundtrack + SFX. Everything is synthesized; no audio files.
'use strict';
const SND = (() => {
  const S = {};
  let ctx = null, master, comp, analyser, musicBus, muffle, sfxBus, delay, delayFb, delayLP, delaySend, noiseBuf, freqData, tapeNode = null, tapeGain = null;
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
  S.layers = new Set();
  S.preview = null;
  S.vol = { music: 0.8, sfx: 0.9 };
  S.offsetMs = 0;
  S.lastStepPlayed = {}; // layer -> audio time last triggered (for mixer meters)
  let bpm = 90, anchorTime = 0, anchorBeat = 0, nextStep = 0, running = false;
  const perfBase = performance.now() / 1000;
  let prog = [[40, 52, 55, 59, 62], [36, 52, 55, 59, 64], [33, 52, 55, 60, 64], [35, 51, 54, 59, 62]];
  const rawNow = () => ctx ? ctx.currentTime : performance.now() / 1000 - perfBase;
  const latency = () => ctx ? Math.min(0.25, (ctx.outputLatency || 0) || (ctx.baseLatency || 0)) : 0;
  const beatAtRaw = t => anchorBeat + (t - anchorTime) * bpm / 60;
  const timeOfBeat = b => anchorTime + (b - anchorBeat) * 60 / bpm;
  S.started = () => !!ctx && ctx.state === 'running';
  S.bpm = () => bpm;
  S.spb = () => 60 / bpm;
  // "heard" time: the scheduled-time currently reaching the listener's ears
  S.now = () => rawNow() - latency() - S.offsetMs / 1000;
  S.beat = () => beatAtRaw(S.now());
  S.beatAt = t => beatAtRaw(t);
  // convert an input event timestamp (performance ms) to heard-time
  S.timeAtPerf = ms => S.now() - Math.max(0, (performance.now() - ms) / 1000);
  S.analyse = () => { if (analyser) analyser.getByteFrequencyData(freqData); return freqData; };
  S.freq = new Uint8Array(64);

  S.init = () => {
    if (ctx) { if (ctx.state !== 'running') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const curBeat = S.beat();
    ctx = new AC({ latencyHint: 'interactive' });
    master = ctx.createGain(); master.gain.value = 0.9;
    comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.18;
    analyser = ctx.createAnalyser(); analyser.fftSize = 128; analyser.smoothingTimeConstant = 0.75;
    freqData = new Uint8Array(analyser.frequencyBinCount); S.freq = freqData;
    musicBus = ctx.createGain(); musicBus.gain.value = S.vol.music;
    muffle = ctx.createBiquadFilter(); muffle.type = 'lowpass'; muffle.frequency.value = 18000; muffle.Q.value = 0.7;
    sfxBus = ctx.createGain(); sfxBus.gain.value = S.vol.sfx;
    delay = ctx.createDelay(1.5); delayFb = ctx.createGain(); delayFb.gain.value = 0.32;
    delayLP = ctx.createBiquadFilter(); delayLP.type = 'lowpass'; delayLP.frequency.value = 3200;
    delaySend = ctx.createGain(); delaySend.gain.value = 0.35;
    delaySend.connect(delay); delay.connect(delayLP); delayLP.connect(delayFb); delayFb.connect(delay); delayLP.connect(musicBus);
    musicBus.connect(muffle); muffle.connect(master); sfxBus.connect(master);
    master.connect(comp); comp.connect(analyser); analyser.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // re-anchor clock onto the audio clock, keep beat continuous
    anchorBeat = Math.ceil(curBeat) + 1; anchorTime = ctx.currentTime + 0.15;
    nextStep = anchorBeat * 4; running = true;
    delay.delayTime.value = 60 / bpm * 0.75;
    if (ctx.state !== 'running') ctx.resume();
  };
  S.setVolumes = (m, s) => { S.vol.music = m; S.vol.sfx = s; if (ctx) { musicBus.gain.setTargetAtTime(m, ctx.currentTime, 0.05); sfxBus.gain.setTargetAtTime(s, ctx.currentTime, 0.05); } };
  S.setMuffle = (hz, time = 0.4) => { if (ctx) muffle.frequency.setTargetAtTime(hz, ctx.currentTime, time); };
  S.setProgression = p => { prog = p; };
  S.setBpm = nb => {
    if (nb === bpm) return;
    if (!ctx) { const b = S.beat(); bpm = nb; anchorBeat = b; anchorTime = rawNow(); return; }
    const B = Math.ceil(beatAtRaw(rawNow() + 0.16));
    anchorTime = timeOfBeat(B); anchorBeat = B; bpm = nb;
    nextStep = Math.max(nextStep, B * 4);
    delay.delayTime.setTargetAtTime(60 / bpm * 0.75, ctx.currentTime, 0.1);
  };
  S.update = () => {
    if (!ctx || !running) return;
    const now = rawNow(), ahead = now + 0.13;
    let guard = 0;
    while (guard++ < 64) {
      const t = timeOfBeat(nextStep / 4);
      if (t > ahead) break;
      if (t >= now - 0.03) playStep(nextStep, t);
      nextStep++;
    }
    if (guard >= 64) nextStep = Math.ceil(beatAtRaw(now) * 4); // tab was asleep
  };

  // ---------- instruments ----------
  function g(v) { const n = ctx.createGain(); n.gain.value = v; return n; }
  function osc(type, f) { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; return o; }
  function noiseSrc() { const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; s.playbackRate.value = 0.8 + Math.random() * 0.4; return s; }
  function perc(t, gainNode, peak, dec) { gainNode.gain.setValueAtTime(0.0001, t); gainNode.gain.exponentialRampToValueAtTime(peak, t + 0.003); gainNode.gain.exponentialRampToValueAtTime(0.0001, t + dec); }
  function kick(t, v, f0, f1, dec, dest) {
    const o = osc('sine', f0), a = g(0); o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + 0.09);
    perc(t, a, v, dec); o.connect(a).connect(dest || musicBus); o.start(t); o.stop(t + dec + 0.05);
    const c = osc('triangle', 1800), cg = g(0); c.frequency.setValueAtTime(2200, t); c.frequency.exponentialRampToValueAtTime(400, t + 0.015);
    perc(t, cg, v * 0.25, 0.02); c.connect(cg).connect(dest || musicBus); c.start(t); c.stop(t + 0.04);
  }
  function boom808(t, note, v) {
    const f = mtof(note), o = osc('sine', f * 2.2), a = g(0), sh = ctx.createWaveShaper();
    const curve = new Float32Array(256); for (let i = 0; i < 256; i++) { const x = i / 128 - 1; curve[i] = Math.tanh(x * 2.2); } sh.curve = curve;
    o.frequency.setValueAtTime(f * 2.4, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.06);
    a.gain.setValueAtTime(0.0001, t); a.gain.exponentialRampToValueAtTime(v, t + 0.004); a.gain.setTargetAtTime(0.0001, t + 0.12, 0.28);
    o.connect(sh).connect(a).connect(musicBus); o.start(t); o.stop(t + 1.6);
  }
  function noiseHit(t, v, dec, type, freq, q, dest, send) {
    const s = noiseSrc(), f = ctx.createBiquadFilter(), a = g(0); f.type = type; f.frequency.value = freq; f.Q.value = q || 0.8;
    perc(t, a, v, dec); s.connect(f).connect(a).connect(dest || musicBus); if (send) a.connect(delaySend);
    s.start(t, Math.random() * 0.5); s.stop(t + dec + 0.05);
  }
  function hat(t, v, dec) { noiseHit(t, v, dec, 'highpass', 7500, 0.7); }
  function shaker(t, v) { noiseHit(t, v, 0.05, 'bandpass', 9000, 1.5); }
  function snare(t, v) {
    noiseHit(t, v, 0.18, 'bandpass', 1900, 0.6);
    noiseHit(t, v * 0.5, 0.09, 'highpass', 5000, 0.5);
    const o = osc('triangle', 210), a = g(0); o.frequency.setValueAtTime(240, t); o.frequency.exponentialRampToValueAtTime(160, t + 0.08);
    perc(t, a, v * 0.55, 0.1); o.connect(a).connect(musicBus); o.start(t); o.stop(t + 0.15);
    // vinyl crackle flecks
    for (let i = 0; i < 3; i++) noiseHit(t + Math.random() * 0.3, 0.05, 0.004, 'highpass', 3000, 1);
  }
  function clap(t, v) { for (let i = 0; i < 3; i++) noiseHit(t + i * 0.011, v * (i === 2 ? 1 : 0.6), i === 2 ? 0.16 : 0.02, 'bandpass', 1300, 1.2, null, i === 2); }
  function bass(t, note, dur, v) {
    const o = osc('sawtooth', mtof(note)), o2 = osc('square', mtof(note - 12)), f = ctx.createBiquadFilter(), a = g(0);
    f.type = 'lowpass'; f.Q.value = 6; f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(140, t + dur);
    a.gain.setValueAtTime(0.0001, t); a.gain.exponentialRampToValueAtTime(v, t + 0.008); a.gain.setValueAtTime(v, t + dur * 0.7); a.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const og = g(0.5); o2.connect(og).connect(f); o.connect(f); f.connect(a).connect(musicBus);
    o.start(t); o2.start(t); o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05);
  }
  function reese(t, note, dur, v) {
    const f = ctx.createBiquadFilter(), a = g(0); f.type = 'lowpass'; f.frequency.value = 420; f.Q.value = 3;
    const lfo = osc('sine', 0.35), lg = g(260); lfo.connect(lg).connect(f.frequency);
    a.gain.setValueAtTime(0.0001, t); a.gain.exponentialRampToValueAtTime(v, t + 0.1); a.gain.setValueAtTime(v, t + dur * 0.8); a.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    [-14, 0, 13].forEach(dt => { const o = osc('sawtooth', mtof(note)); o.detune.value = dt; o.connect(f); o.start(t); o.stop(t + dur + 0.05); });
    f.connect(a).connect(musicBus); lfo.start(t); lfo.stop(t + dur + 0.05);
  }
  function rhodes(t, notes, dur, v) {
    notes.forEach((n, i) => {
      const f = mtof(n), o = osc('sine', f), m = osc('sine', f * 2), mg = g(f * 1.2), a = g(0);
      mg.gain.setValueAtTime(f * 1.5, t); mg.gain.exponentialRampToValueAtTime(f * 0.08, t + 0.4);
      m.connect(mg).connect(o.frequency);
      const tt = t + i * 0.012;
      a.gain.setValueAtTime(0.0001, tt); a.gain.exponentialRampToValueAtTime(v, tt + 0.01); a.gain.setTargetAtTime(0.0001, tt + 0.05, dur * 0.45);
      o.connect(a); a.connect(musicBus); a.connect(delaySend);
      o.start(tt); m.start(tt); o.stop(tt + dur * 2.2); m.stop(tt + dur * 2.2);
    });
  }
  function pad(t, notes, dur, v, bright) {
    const f = ctx.createBiquadFilter(), a = g(0); f.type = 'lowpass'; f.frequency.value = bright ? 2600 : 900; f.Q.value = 0.5;
    a.gain.setValueAtTime(0.0001, t); a.gain.exponentialRampToValueAtTime(v, t + dur * 0.3); a.gain.setValueAtTime(v, t + dur * 0.75); a.gain.exponentialRampToValueAtTime(0.0001, t + dur * 1.05);
    notes.forEach(n => [-9, 9].forEach(dt => { const o = osc('sawtooth', mtof(n)); o.detune.value = dt; o.connect(f); o.start(t); o.stop(t + dur * 1.1); }));
    f.connect(a); a.connect(musicBus); if (bright) a.connect(delaySend);
  }
  function vox(t, note, dur, v) {
    const o = osc('sawtooth', mtof(note)), a = g(0), vib = osc('sine', 5.5), vg = g(6);
    vib.connect(vg).connect(o.detune);
    o.frequency.setValueAtTime(mtof(note + 2), t); o.frequency.exponentialRampToValueAtTime(mtof(note), t + 0.05);
    const vowels = [[800, 1150], [400, 1600], [600, 1040], [350, 2000]], vw = vowels[Math.floor(Math.random() * 4)];
    a.gain.setValueAtTime(0.0001, t); a.gain.exponentialRampToValueAtTime(v, t + 0.01); a.gain.setValueAtTime(v, t + dur * 0.6); a.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    vw.forEach((fr, i) => { const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = fr; bp.Q.value = 9; const bg = g(i ? 0.6 : 1); o.connect(bp).connect(bg).connect(a); });
    a.connect(musicBus); a.connect(delaySend);
    o.start(t); vib.start(t); o.stop(t + dur + 0.05); vib.stop(t + dur + 0.05);
  }
  function pluck(t, note, dur, v, type, dest) {
    const o = osc(type || 'square', mtof(note)), f = ctx.createBiquadFilter(), a = g(0);
    f.type = 'lowpass'; f.Q.value = 4; f.frequency.setValueAtTime(5000, t); f.frequency.exponentialRampToValueAtTime(600, t + dur);
    perc(t, a, v, dur); o.connect(f).connect(a); a.connect(dest || musicBus); if (!dest) a.connect(delaySend);
    o.start(t); o.stop(t + dur + 0.05);
  }
  function horn(t, note, dur, v) {
    const f = ctx.createBiquadFilter(), a = g(0); f.type = 'lowpass'; f.Q.value = 2;
    f.frequency.setValueAtTime(600, t); f.frequency.exponentialRampToValueAtTime(3800, t + 0.06); f.frequency.exponentialRampToValueAtTime(1400, t + dur);
    a.gain.setValueAtTime(0.0001, t); a.gain.exponentialRampToValueAtTime(v, t + 0.03); a.gain.setValueAtTime(v, t + dur * 0.7); a.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    [0, 7, 12].forEach(iv => [-6, 6].forEach(dt => { const o = osc('sawtooth', mtof(note + iv)); o.detune.value = dt; o.connect(f); o.start(t); o.stop(t + dur + 0.05); }));
    f.connect(a); a.connect(musicBus); a.connect(delaySend);
  }

  const has = k => S.layers.has(k) || S.preview === k;
  const mark = (k, t) => { S.lastStepPlayed[k] = t; };
  function playStep(s, t) {
    const st = ((s % 16) + 16) % 16, bar = Math.floor(s / 16), ch = prog[((bar % prog.length) + prog.length) % prog.length], sd = 60 / bpm / 4;
    const tones = ch.slice(1);
    // base: "the Pulse" — always on, so the beat is always readable
    if (st % 4 === 0) { kick(t, has('808') ? 0.45 : 0.8, 130, 48, 0.22); mark('pulse', t); }
    if (st % 4 === 2) hat(t, 0.09, 0.035);
    if (st === 0) pad(t, tones, sd * 16, 0.022, false);
    if (has('808') && (st === 0 || st === 10 || (st === 7 && bar % 2 === 1))) { boom808(t, ch[0] - 12 + (st === 7 ? 12 : 0) + (ch[0] < 36 ? 12 : 0), st === 0 ? 0.85 : 0.6); mark('808', t); }
    if (has('snare') && (st === 4 || st === 12)) { snare(t, 0.5); mark('snare', t); }
    if (has('clap') && (st === 4 || st === 12 || (st === 15 && bar % 4 === 3))) { clap(t, 0.4); mark('clap', t); }
    if (has('hats')) { if (st % 2 === 0 && st % 4 !== 2) hat(t, 0.05, 0.03); if (st % 2 === 1) hat(t, 0.035, 0.02); if (bar % 2 === 1 && st >= 12) hat(t + sd / 2, 0.03, 0.015); mark('hats', t); }
    if (has('shaker') && st % 2 === 1) { shaker(t + sd * 0.12, 0.05); mark('shaker', t); }
    if (has('sub') && [0, 3, 6, 8, 11, 14].includes(st)) { bass(t, (ch[0] < 36 ? ch[0] + 12 : ch[0]) - 0, sd * (st === 0 ? 2.6 : 1.6), 0.26); mark('sub', t); }
    if (has('reese') && st === 0) { reese(t, ch[0] < 36 ? ch[0] + 12 : ch[0], sd * 15, 0.13); mark('reese', t); }
    if (has('rhodes') && (st === 0 || st === 6 || st === 10)) { rhodes(t, tones, st === 0 ? sd * 6 : sd * 3, st === 0 ? 0.08 : 0.055); mark('rhodes', t); }
    if (has('strings') && st === 0) { pad(t, tones.map(n => n + 12), sd * 16, 0.035, true); mark('strings', t); }
    if (has('vox') && [3, 7, 10, 14].includes(st)) { vox(t, tones[[0, 2, 1, 3][(st >> 2) % 4] % tones.length] + 12, sd * 1.4, 0.16); mark('vox', t); }
    if (has('arp')) { const seq = [0, 1, 2, 3, 2, 1, 0, 2]; pluck(t, tones[seq[st % 8] % tones.length] + 12 + (st >= 8 ? 12 : 0), sd * 0.9, 0.045, 'square'); mark('arp', t); }
    if (has('horn') && st === 0 && bar % 2 === 0) { horn(t, tones[0] + 12, sd * 3, 0.07); mark('horn', t); }
    if (has('horn') && st === 3 && bar % 2 === 0) horn(t, tones[0] + 12, sd * 1.5, 0.06);
  }

  // ---------- SFX ----------
  const sfxOk = () => ctx && ctx.state === 'running';
  S.sfx = (name, p) => {
    if (!sfxOk()) return;
    const t = ctx.currentTime + 0.002, ch = prog[0];
    switch (name) {
      case 'perfect': { const n = ch[1 + Math.floor(Math.random() * 3)] + 24; pluck(t, n, 0.25, 0.22, 'square', sfxBus); pluck(t, n + 7, 0.2, 0.12, 'sawtooth', sfxBus); noiseHit(t, 0.25, 0.05, 'highpass', 4000, 0.7, sfxBus); break; }
      case 'good': { const n = ch[1] + 12; pluck(t, n, 0.18, 0.18, 'square', sfxBus); noiseHit(t, 0.18, 0.04, 'bandpass', 2500, 0.8, sfxBus); break; }
      case 'miss': { const o = osc('sawtooth', 110), a = g(0); o.frequency.exponentialRampToValueAtTime(60, t + 0.1); perc(t, a, 0.12, 0.12); const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500; o.connect(f).connect(a).connect(sfxBus); o.start(t); o.stop(t + 0.15); break; }
      case 'hit': noiseHit(t, 0.2, 0.06, 'bandpass', 1200 + Math.random() * 800, 1, sfxBus); break;
      case 'dash': { const s = noiseSrc(), f = ctx.createBiquadFilter(), a = g(0); f.type = 'bandpass'; f.Q.value = 2; f.frequency.setValueAtTime(600, t); f.frequency.exponentialRampToValueAtTime(5000, t + 0.15); perc(t, a, p ? 0.3 : 0.18, 0.18); s.connect(f).connect(a).connect(sfxBus); s.start(t); s.stop(t + 0.2); break; }
      case 'hurt': { const o = osc('square', 220), a = g(0), f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1200; o.frequency.exponentialRampToValueAtTime(55, t + 0.3); perc(t, a, 0.3, 0.35); o.connect(f).connect(a).connect(sfxBus); o.start(t); o.stop(t + 0.4); noiseHit(t, 0.3, 0.2, 'lowpass', 900, 0.5, sfxBus); break; }
      case 'kill': { noiseHit(t, 0.28, 0.25, 'lowpass', 2500, 0.5, sfxBus); const o = osc('triangle', 600), a = g(0); o.frequency.exponentialRampToValueAtTime(80, t + 0.25); perc(t, a, 0.15, 0.25); o.connect(a).connect(sfxBus); o.start(t); o.stop(t + 0.3); break; }
      case 'shoot': { const o = osc('square', 900), a = g(0), f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2200; o.frequency.exponentialRampToValueAtTime(300, t + 0.08); perc(t, a, 0.05, 0.08); o.connect(f).connect(a).connect(sfxBus); o.start(t); o.stop(t + 0.1); break; }
      case 'slam': { kick(t, 0.7, 90, 30, 0.5, sfxBus); noiseHit(t, 0.3, 0.4, 'lowpass', 600, 0.5, sfxBus); break; }
      case 'pickup': { [0, 4, 7].forEach((iv, i) => pluck(t + i * 0.04, 84 + iv, 0.08, 0.06, 'triangle', sfxBus)); break; }
      case 'heal': { [0, 4, 7, 12].forEach((iv, i) => pluck(t + i * 0.05, 72 + iv, 0.2, 0.08, 'sine', sfxBus)); break; }
      case 'ui': pluck(t, 88, 0.05, 0.06, 'triangle', sfxBus); break;
      case 'uiok': pluck(t, 79, 0.08, 0.08, 'square', sfxBus); pluck(t + 0.05, 86, 0.1, 0.07, 'square', sfxBus); break;
      case 'clear': { const s = noiseSrc(), f = ctx.createBiquadFilter(), a = g(0); f.type = 'bandpass'; f.Q.value = 3; f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(8000, t + 0.8); a.gain.setValueAtTime(0.0001, t); a.gain.exponentialRampToValueAtTime(0.25, t + 0.6); a.gain.exponentialRampToValueAtTime(0.0001, t + 0.9); s.connect(f).connect(a).connect(sfxBus); s.start(t); s.stop(t + 1); break; }
      case 'boss': { const o = osc('sawtooth', 70), a = g(0), f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 400; o.frequency.exponentialRampToValueAtTime(35, t + 1.2); a.gain.setValueAtTime(0.0001, t); a.gain.exponentialRampToValueAtTime(0.35, t + 0.1); a.gain.exponentialRampToValueAtTime(0.0001, t + 1.3); o.connect(f).connect(a).connect(sfxBus); o.start(t); o.stop(t + 1.4); break; }
      case 'shock': noiseHit(t, 0.12, 0.2, 'lowpass', 300, 0.7, sfxBus); break;
      case 'tape': { pluck(t, 50, 0.06, 0.15, 'square', sfxBus); noiseHit(t + 0.05, 0.15, 0.03, 'bandpass', 1500, 2, sfxBus); break; }
      case 'blast': { horn(t, 62, 0.6, 0.12); noiseHit(t, 0.3, 0.5, 'lowpass', 1500, 0.5, sfxBus); break; }
    }
  };
  S.tapeHiss = on => {
    if (!ctx) return;
    if (on && !tapeNode) {
      tapeNode = noiseSrc(); const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 3500; f.Q.value = 0.4; tapeGain = g(0);
      tapeGain.gain.setTargetAtTime(0.035, ctx.currentTime, 0.2); tapeNode.connect(f).connect(tapeGain).connect(sfxBus); tapeNode.start();
    } else if (!on && tapeNode) { const n = tapeNode; tapeGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.1); setTimeout(() => { try { n.stop(); } catch (e) {} }, 500); tapeNode = null; }
  };
  return S;
})();
