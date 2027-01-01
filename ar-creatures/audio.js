// Aether Pool AR — Synthesized Spatial Underwater Audio (Web Audio API + HRTF PannerNode)
export class SpatialAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.ambientGain = null;
    this.muted = false;
    this.started = false;
    this._noiseNode = null;
    this._droneOscs = [];
  }

  init() {
    if (this.started) {
      if (this.ctx && this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    try {
      this.ctx = new AudioCtx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.72;
      this.master.connect(this.ctx.destination);

      this.ambientGain = this.ctx.createGain();
      this.ambientGain.gain.value = 0.22;
      this.ambientGain.connect(this.master);

      this._startAmbientOcean();
      this.started = true;
    } catch {
      // Audio blocked until user gesture
    }
  }

  _startAmbientOcean() {
    const ctx = this.ctx;
    // Soft deep-sea sub-harmonic pad (C2 + G2 + D3 detuned)
    const freqs = [65.41, 98.0, 146.83];
    for (let i = 0; i < freqs.length; i++) {
      const osc = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      const g = ctx.createGain();
      osc.type = i === 0 ? "sine" : "triangle";
      osc.frequency.value = freqs[i];
      lfo.frequency.value = 0.07 + i * 0.03;
      lfoGain.gain.value = 0.6;
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);

      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 260 + i * 80;

      g.gain.value = i === 0 ? 0.22 : 0.08;
      osc.connect(lp);
      lp.connect(g);
      g.connect(this.ambientGain);
      osc.start();
      lfo.start();
      this._droneOscs.push(osc, lfo);
    }

    // Gentle filtered underwater current noise
    const bufSize = ctx.sampleRate * 3;
    const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < bufSize; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.03 * white) / 1.03;
      data[i] = last * 3.2;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    noise.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 210;
    bp.Q.value = 1.4;
    const ng = ctx.createGain();
    ng.gain.value = 0.35;
    noise.connect(bp);
    bp.connect(ng);
    ng.connect(this.ambientGain);
    noise.start();
    this._noiseNode = noise;
  }

  setMuted(m) {
    this.muted = !!m;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.72, this.ctx.currentTime, 0.08);
    }
  }

  toggleMute() {
    this.init();
    this.setMuted(!this.muted);
    return this.muted;
  }

  /**
   * Sync Web Audio 3D listener to Three.js camera world position & orientation.
   */
  updateListener(pos, forward, up) {
    if (!this.ctx || !this.started || this.muted) return;
    const L = this.ctx.listener;
    const t = this.ctx.currentTime;
    try {
      if (L.positionX) {
        L.positionX.setValueAtTime(pos.x, t);
        L.positionY.setValueAtTime(pos.y, t);
        L.positionZ.setValueAtTime(pos.z, t);
        L.forwardX.setValueAtTime(forward.x, t);
        L.forwardY.setValueAtTime(forward.y, t);
        L.forwardZ.setValueAtTime(forward.z, t);
        L.upX.setValueAtTime(up.x, t);
        L.upY.setValueAtTime(up.y, t);
        L.upZ.setValueAtTime(up.z, t);
      } else if (L.setPosition) {
        L.setPosition(pos.x, pos.y, pos.z);
        L.setOrientation(forward.x, forward.y, forward.z, up.x, up.y, up.z);
      }
    } catch {
      // Ignore transient NaN poses
    }
  }

  /**
   * Play a soft spatial bioluminescent creature chirp at world position (x,y,z).
   */
  playCreatureChirp(worldPos, hue = 190, sizeMeters = 0.15) {
    if (!this.ctx || !this.started || this.muted) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const panner = ctx.createPanner();
    panner.panningModel = "HRTF";
    panner.distanceModel = "inverse";
    panner.refDistance = 0.45;
    panner.maxDistance = 8;
    panner.rolloffFactor = 1.4;
    if (panner.positionX) {
      panner.positionX.setValueAtTime(worldPos.x, now);
      panner.positionY.setValueAtTime(worldPos.y, now);
      panner.positionZ.setValueAtTime(worldPos.z, now);
    } else if (panner.setPosition) {
      panner.setPosition(worldPos.x, worldPos.y, worldPos.z);
    }

    // Pitch inversely proportional to body size, colored by hue
    const baseFreq = 320 + (1 - Math.min(1, sizeMeters / 0.35)) * 520 + (hue % 90) * 1.8;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * (1.18 + Math.random() * 0.25), now + 0.11);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.88, now + 0.28);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.11, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);

    osc.connect(g);
    g.connect(panner);
    panner.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.35);
  }

  playPortalOpen() {
    if (!this.ctx || !this.started || this.muted) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const notes = [196, 293.66, 392, 587.33];
    notes.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(f * 0.96, now + idx * 0.07);
      osc.frequency.exponentialRampToValueAtTime(f, now + idx * 0.07 + 0.4);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now + idx * 0.07);
      g.gain.linearRampToValueAtTime(0.12, now + idx * 0.07 + 0.08);
      g.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.07 + 1.2);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now + idx * 0.07);
      osc.stop(now + idx * 0.07 + 1.25);
    });
  }

  playFeedDrop(worldPos) {
    if (!this.ctx || !this.started || this.muted) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.exponentialRampToValueAtTime(990, now + 0.14);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.09, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  playDiscovery() {
    if (!this.ctx || !this.started || this.muted) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.value = f;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now + i * 0.06);
      g.gain.linearRampToValueAtTime(0.085, now + i * 0.06 + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.06 + 0.7);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now + i * 0.06);
      osc.stop(now + i * 0.06 + 0.75);
    });
  }
}
