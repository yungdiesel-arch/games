// LumiHome — Cute Synthesized Pet Voice & Spatial HRTF Audio (Zero external audio files)
export class PetAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.started = false;
  }

  init() {
    if (this.started) {
      if (this.ctx && this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.72;
      this.master.connect(this.ctx.destination);
      this.started = true;
    } catch {}
  }

  toggleMute() {
    this.init();
    this.muted = !this.muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.72, this.ctx.currentTime, 0.05);
    }
    return this.muted;
  }

  updateListener(pos, fwd, up) {
    if (!this.ctx || !this.started || this.muted) return;
    const L = this.ctx.listener;
    const t = this.ctx.currentTime;
    try {
      if (L.positionX) {
        L.positionX.setValueAtTime(pos.x, t);
        L.positionY.setValueAtTime(pos.y, t);
        L.positionZ.setValueAtTime(pos.z, t);
        L.forwardX.setValueAtTime(fwd.x, t);
        L.forwardY.setValueAtTime(fwd.y, t);
        L.forwardZ.setValueAtTime(fwd.z, t);
        L.upX.setValueAtTime(up.x, t);
        L.upY.setValueAtTime(up.y, t);
        L.upZ.setValueAtTime(up.z, t);
      }
    } catch {}
  }

  _spatialNode(worldPos) {
    const p = this.ctx.createPanner();
    p.panningModel = "HRTF";
    p.distanceModel = "inverse";
    p.refDistance = 0.45;
    p.maxDistance = 12;
    p.rolloffFactor = 1.25;
    const now = this.ctx.currentTime;
    if (worldPos && p.positionX) {
      p.positionX.setValueAtTime(worldPos.x, now);
      p.positionY.setValueAtTime(worldPos.y, now);
      p.positionZ.setValueAtTime(worldPos.z, now);
    }
    p.connect(this.master);
    return p;
  }

  playChirp(worldPos = null, pitchMult = 1.0) {
    if (!this.ctx || !this.started || this.muted) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const dest = worldPos ? this._spatialNode(worldPos) : this.master;

    const osc = ctx.createOscillator();
    osc.type = "sine";
    const f0 = 620 * pitchMult;
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.exponentialRampToValueAtTime(f0 * 1.48, now + 0.08);
    osc.frequency.exponentialRampToValueAtTime(f0 * 1.15, now + 0.19);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.16, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);

    osc.connect(g);
    g.connect(dest);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  playPurr() {
    if (!this.ctx || !this.started || this.muted) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoG = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.value = 185;
    lfo.frequency.value = 24;
    lfoG.gain.value = 0.08;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.12, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);
    lfo.connect(lfoG);
    lfoG.connect(g.gain);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now); lfo.start(now);
    osc.stop(now + 0.58); lfo.stop(now + 0.58);
  }

  playGiggleSpatial(worldPos) {
    if (!this.ctx || !this.started || this.muted) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const dest = this._spatialNode(worldPos);
    [760, 940, 1120].forEach((f, i) => {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(f, now + i * 0.08);
      osc.frequency.exponentialRampToValueAtTime(f * 1.18, now + i * 0.08 + 0.06);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now + i * 0.08);
      g.gain.linearRampToValueAtTime(0.13, now + i * 0.08 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.08 + 0.09);
      osc.connect(g);
      g.connect(dest);
      osc.start(now + i * 0.08);
      osc.stop(now + i * 0.08 + 0.11);
    });
  }

  playHatchFanfare() {
    if (!this.ctx || !this.started || this.muted) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
      const osc = ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.value = f;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now + i * 0.075);
      g.gain.linearRampToValueAtTime(0.12, now + i * 0.075 + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.075 + 0.65);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now + i * 0.075);
      osc.stop(now + i * 0.075 + 0.7);
    });
  }
}
