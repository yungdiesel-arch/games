// Layered procedural Ice Age nature soundscape: steppe wind, Coyote Creek water, birds & distant mammoth calls
export class IceAgeAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.timers = [];
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.24;
    this.master.connect(this.ctx.destination);

    // iOS Safari unlock
    try {
      const b = this.ctx.createBuffer(1, 1, 22050);
      const s = this.ctx.createBufferSource();
      s.buffer = b; s.connect(this.ctx.destination); s.start(0);
    } catch {}

    this._startWind();
    this._startRiver();
    this._startWildlifeCalls();
  }

  setMuted(m) {
    this.muted = m;
    if (!this.ctx || !this.master) return;
    this.master.gain.setTargetAtTime(m ? 0.0001 : 0.24, this.ctx.currentTime, 0.25);
  }

  _noiseBuf(sec = 5, brown = true) {
    const sr = this.ctx.sampleRate;
    const buf = this.ctx.createBuffer(2, sr * sec, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let last = 0;
      for (let i = 0; i < d.length; i++) {
        const w = Math.random() * 2 - 1;
        last = brown ? (last + 0.025 * w) / 1.025 : w * 0.35;
        d[i] = brown ? last * 3.4 : last;
      }
    }
    return buf;
  }

  _startWind() {
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuf(6, true);
    src.loop = true;
    const flt = this.ctx.createBiquadFilter();
    flt.type = "bandpass"; flt.frequency.value = 340; flt.Q.value = 1.8;
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.14;
    const lfoG = this.ctx.createGain();
    lfoG.gain.value = 190;
    lfo.connect(lfoG).connect(flt.frequency);
    const g = this.ctx.createGain();
    g.gain.value = 0.55;
    src.connect(flt).connect(g).connect(this.master);
    src.start(); lfo.start();
  }

  _startRiver() {
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuf(5, false);
    src.loop = true;
    const flt = this.ctx.createBiquadFilter();
    flt.type = "bandpass"; flt.frequency.value = 1150; flt.Q.value = 0.7;
    const g = this.ctx.createGain();
    g.gain.value = 0.14;
    src.connect(flt).connect(g).connect(this.master);
    src.start();
  }

  _startWildlifeCalls() {
    // Occasional distant mammoth low brassy trumpet
    this.timers.push(setInterval(() => {
      if (!this.ctx || this.muted || this.ctx.state !== "running") return;
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(115, t);
      osc.frequency.exponentialRampToValueAtTime(175, t + 0.45);
      osc.frequency.exponentialRampToValueAtTime(86, t + 1.8);
      const flt = this.ctx.createBiquadFilter();
      flt.type = "lowpass"; flt.frequency.value = 420; flt.Q.value = 3.2;
      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.exponentialRampToValueAtTime(0.11, t + 0.35);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 2.1);
      osc.connect(flt).connect(env).connect(this.master);
      osc.start(t); osc.stop(t + 2.2);
    }, 11500));

    // Soaring bird / steppe chirp
    this.timers.push(setInterval(() => {
      if (!this.ctx || this.muted || this.ctx.state !== "running") return;
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      osc.type = "sine";
      const baseF = 1600 + Math.random() * 900;
      osc.frequency.setValueAtTime(baseF, t);
      osc.frequency.exponentialRampToValueAtTime(baseF * 0.72, t + 0.28);
      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.exponentialRampToValueAtTime(0.035, t + 0.05);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
      osc.connect(env).connect(this.master);
      osc.start(t); osc.stop(t + 0.35);
    }, 5200));
  }
}
