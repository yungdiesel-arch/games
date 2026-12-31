// Procedural WebAudio ambient soundscapes — 9 distinct eras, iOS Safari & Android Chrome friendly
export class SoundscapeEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.ducked = false;
    this.currentEra = null;
    this.nodes = [];
    this.chimeTimer = null;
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
    this.master.gain.value = 0.0001;
    this.master.connect(this.ctx.destination);
    // Unlock iOS Safari silent buffer
    try {
      const b = this.ctx.createBuffer(1, 1, 22050);
      const s = this.ctx.createBufferSource();
      s.buffer = b;
      s.connect(this.ctx.destination);
      s.start(0);
    } catch {}
    this._updateMasterGain();
  }

  setMuted(m) {
    this.muted = m;
    this._updateMasterGain();
  }

  setDucked(d) {
    this.ducked = d;
    this._updateMasterGain();
  }

  _updateMasterGain() {
    if (!this.ctx || !this.master) return;
    const target = this.muted ? 0.0001 : this.ducked ? 0.08 : 0.22;
    this.master.gain.cancelScheduledValues(this.ctx.currentTime);
    this.master.gain.setTargetAtTime(target, this.ctx.currentTime, 0.35);
  }

  _makeNoiseBuffer(seconds = 4) {
    const sr = this.ctx.sampleRate;
    const buf = this.ctx.createBuffer(2, sr * seconds, sr);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      let last = 0;
      for (let i = 0; i < data.length; i++) {
        const w = Math.random() * 2 - 1;
        last = (last + 0.03 * w) / 1.03;
        data[i] = last * 3.2;
      }
    }
    return buf;
  }

  setEra(eraId) {
    if (!this.ctx || this.currentEra === eraId) return;
    this.currentEra = eraId;
    this._stopCurrent();

    const now = this.ctx.currentTime;
    const bus = this.ctx.createGain();
    bus.gain.setValueAtTime(0.0001, now);
    bus.gain.exponentialRampToValueAtTime(1.0, now + 1.2);
    bus.connect(this.master);

    const created = [bus];
    const profiles = {
      cretaceous: { nf: 160, nq: 1.4, ng: 0.72, drones: [55, 82.4, 110], wave: "sine", lfo: 0.11, scale: [146.8, 164.8, 220, 246.9] },
      miocene:    { nf: 240, nq: 1.2, ng: 0.62, drones: [65.4, 98, 130.8], wave: "sine", lfo: 0.15, scale: [196, 220, 293.7, 329.6] },
      pleistocene:{ nf: 420, nq: 2.2, ng: 0.48, drones: [73.4, 110, 146.8], wave: "triangle", lfo: 0.22, scale: [220, 261.6, 293.7, 392] },
      tongva:     { nf: 680, nq: 0.9, ng: 0.30, drones: [98, 146.8, 196], wave: "sine", lfo: 0.18, scale: [293.7, 329.6, 392, 440, 523.2] },
      rancho:     { nf: 520, nq: 1.1, ng: 0.28, drones: [82.4, 123.5, 164.8], wave: "triangle", lfo: 0.14, scale: [246.9, 293.7, 329.6, 392, 493.9] },
      oil_boom:   { nf: 220, nq: 1.5, ng: 0.40, drones: [61.7, 92.5, 123.5], wave: "sawtooth", lfo: 0.35, scale: [185, 220, 246.9, 293.7] },
      dairy:      { nf: 580, nq: 0.8, ng: 0.26, drones: [92.5, 138.6, 185], wave: "sine", lfo: 0.12, scale: [277.2, 329.6, 370, 440] },
      suburbs:    { nf: 310, nq: 0.7, ng: 0.34, drones: [65.4, 98, 146.8, 196], wave: "sawtooth", lfo: 0.09, scale: [261.6, 329.6, 392, 493.9] },
      tonight:    { nf: 260, nq: 1.0, ng: 0.24, drones: [55, 82.4, 123.5, 164.8], wave: "sine", lfo: 0.08, scale: [329.6, 392, 493.9, 587.3, 659.2] },
    };
    const p = profiles[eraId] || profiles.tonight;

    const noise = this.ctx.createBufferSource();
    noise.buffer = this._makeNoiseBuffer(5);
    noise.loop = true;
    const nFilter = this.ctx.createBiquadFilter();
    nFilter.type = "bandpass";
    nFilter.frequency.value = p.nf;
    nFilter.Q.value = p.nq;
    const nGain = this.ctx.createGain();
    nGain.gain.value = p.ng;

    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = p.lfo;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = p.nf * 0.35;
    lfo.connect(lfoGain).connect(nFilter.frequency);
    lfo.start(now);

    noise.connect(nFilter).connect(nGain).connect(bus);
    noise.start(now);
    created.push(noise, nFilter, nGain, lfo, lfoGain);

    const padFilter = this.ctx.createBiquadFilter();
    padFilter.type = "lowpass";
    padFilter.frequency.value = p.wave === "sawtooth" ? 340 : 520;
    padFilter.connect(bus);
    created.push(padFilter);

    p.drones.forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      osc.type = p.wave;
      osc.frequency.value = freq;
      osc.detune.value = (idx - 1) * 4;
      const g = this.ctx.createGain();
      g.gain.value = 0.13 / p.drones.length;
      osc.connect(g).connect(padFilter);
      osc.start(now);
      created.push(osc, g);
    });

    this.chimeTimer = setInterval(() => {
      if (!this.ctx || this.muted || this.ctx.state !== "running") return;
      const t = this.ctx.currentTime;
      const freq = p.scale[Math.floor(Math.random() * p.scale.length)];
      const osc = this.ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t);
      if (eraId === "miocene" || eraId === "cretaceous") {
        osc.frequency.exponentialRampToValueAtTime(freq * 0.78, t + 2.4);
      }
      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.exponentialRampToValueAtTime(0.048, t + 0.6);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 3.2);
      osc.connect(env).connect(bus);
      osc.start(t);
      osc.stop(t + 3.4);
    }, 3800);

    this.nodes = created;
  }

  _stopCurrent() {
    if (this.chimeTimer) { clearInterval(this.chimeTimer); this.chimeTimer = null; }
    const old = this.nodes;
    this.nodes = [];
    if (!this.ctx || !old.length) return;
    const now = this.ctx.currentTime;
    const bus = old[0];
    try {
      bus.gain.cancelScheduledValues(now);
      bus.gain.setValueAtTime(Math.max(0.0001, bus.gain.value), now);
      bus.gain.exponentialRampToValueAtTime(0.0001, now + 0.7);
    } catch {}
    setTimeout(() => {
      old.forEach((n) => {
        try { if (n.stop) n.stop(); } catch {}
        try { n.disconnect(); } catch {}
      });
    }, 850);
  }
}
