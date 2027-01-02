// LumiHome v2.0.0 — On-Device Home Scanner Coordinator (YOLOv8n-OIV7 Web Worker, WebXR camera-access watchdog, Temporal Smoothing & Thumbnail Crops)

export class RoomObjectDetector {
  constructor() {
    this.status = "off";      // "off" | "loading" | "ready" | "error"
    this.modelName = "yolov8n-oiv7";
    this.ep = "wasm";         // "webgpu" | "wasm"
    this.classCount = 601;
    this.infMs = 0;
    this.camSource = "none";  // "xr" | "gum" | "none"
    this.enabled = true;
    this.lastDetections = []; // live boxes (including transient People)
    this.personSeenAt = 0;

    this._worker = null;
    this._initPromise = null;
    this._pending = new Map();
    this._reqId = 1;
    this._busy = false;
    this._lastRunAt = 0;
    this.intervalMs = 320;    // ~3 Hz target; auto-throttles if fps < 24

    // Capture canvas (downscaled 480x360 for sharp small objects like Picture frames / Lamps)
    this._canvas = document.createElement("canvas");
    this._canvas.width = 480;
    this._canvas.height = 360;
    this._ctx = this._canvas.getContext("2d", { willReadFrequently: true });
    this._thumbCanvas = document.createElement("canvas");
    this._thumbCanvas.width = 128;
    this._thumbCanvas.height = 128;
    this._thumbCtx = this._thumbCanvas.getContext("2d");

    // WebXR camera-access binding + Chrome 147+ crash/stall watchdog
    this._xrBinding = null;
    this._glFbo = null;
    this._readBuf = null;
    this._xrCamDisabled = false;
    this._xrCamFailures = 0;

    // Temporal smoothing tracker: require >= 2 sightings across frames (or >= 0.56 conf) to confirm
    this._candidates = []; // [{ label, type, icon, nx, ny, count, lastAt, maxConf }]
  }

  async init() {
    if (this.status === "ready") return true;
    if (this._initPromise) return this._initPromise;
    this.status = "loading";
    this._initPromise = new Promise((resolve) => {
      try {
        this._worker = new Worker("./detector.worker.js?v=2.2.2", { type: "module" });
        this._worker.onmessage = (e) => {
          const msg = e.data;
          if (msg.type === "ready") {
            this.status = "ready";
            this.ep = msg.ep || "wasm";
            this.modelName = msg.model || "yolov8n-oiv7";
            this.classCount = msg.classCount || 601;
            resolve(true);
          } else if (msg.type === "result") {
            this.infMs = msg.infMs || 0;
            this.ep = msg.ep || this.ep;
            const cb = this._pending.get(msg.id);
            if (cb) { this._pending.delete(msg.id); cb(msg.detections || []); }
          } else if (msg.type === "error") {
            if (msg.id && this._pending.has(msg.id)) {
              const cb = this._pending.get(msg.id);
              this._pending.delete(msg.id);
              cb([]);
            } else {
              this.status = "error";
              this.lastError = msg.error || msg.message || "worker error";
              console.warn("[LumiHome] Worker init error:", this.lastError);
              resolve(false);
            }
          }
        };
        this._worker.onerror = (ev) => {
          this.status = "error";
          this.lastError = ev && ev.message ? ev.message : "worker onerror";
          console.warn("[LumiHome] Worker onerror:", this.lastError);
          resolve(false);
        };
        this._worker.postMessage({ type: "init" });
      } catch {
        this.status = "error";
        resolve(false);
      }
    });
    return this._initPromise;
  }

  bindXR(session, gl) {
    this._xrBinding = null;
    this._glFbo = null;
    this._xrCamDisabled = false;
    this._xrCamFailures = 0;
    if (!session || !gl || typeof window.XRWebGLBinding !== "function") return false;
    const feats = session.enabledFeatures || [];
    if (feats.length && !feats.includes("camera-access")) return false;
    try {
      this._xrBinding = new window.XRWebGLBinding(session, gl);
      this._glFbo = gl.createFramebuffer();
      this.camSource = "xr";
      return true;
    } catch {
      this._xrBinding = null;
      this._xrCamDisabled = true;
      return false;
    }
  }

  unbindXR() {
    this._xrBinding = null;
    this._glFbo = null;
    if (this.camSource === "xr") this.camSource = "none";
  }

  disableXRCameraForSession(reason = "") {
    this._xrCamDisabled = true;
    this._xrBinding = null;
    if (this.camSource === "xr") this.camSource = "none";
    console.warn("[LumiHome] Disabled WebXR camera-access for session:", reason);
  }

  captureXRCamera(frame, refSpace, gl) {
    if (this._xrCamDisabled || !this._xrBinding || !this._glFbo || !frame || !refSpace || !gl) return false;
    try {
      const pose = frame.getViewerPose(refSpace);
      const view = pose && pose.views && pose.views[0];
      if (!view || !view.camera) return false;
      const tex = this._xrBinding.getCameraImage(view.camera);
      if (!tex) {
        if (++this._xrCamFailures >= 3) this.disableXRCameraForSession("empty camera texture");
        return false;
      }

      const cw = Math.min(480, view.camera.width || 480);
      const ch = Math.min(360, view.camera.height || 360);
      if (this._canvas.width !== cw || this._canvas.height !== ch) {
        this._canvas.width = cw; this._canvas.height = ch;
        this._readBuf = new Uint8Array(cw * ch * 4);
      }
      if (!this._readBuf || this._readBuf.length !== cw * ch * 4) {
        this._readBuf = new Uint8Array(cw * ch * 4);
      }

      const prevFbo = gl.getParameter(gl.FRAMEBUFFER_BINDING);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this._glFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      let ok = false;
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) {
        gl.readPixels(0, 0, cw, ch, gl.RGBA, gl.UNSIGNED_BYTE, this._readBuf);
        const imgData = this._ctx.createImageData(cw, ch);
        for (let y = 0; y < ch; y++) {
          const srcOff = (ch - 1 - y) * cw * 4;
          imgData.data.set(this._readBuf.subarray(srcOff, srcOff + cw * 4), y * cw * 4);
        }
        this._ctx.putImageData(imgData, 0, 0);
        ok = true;
        this._xrCamFailures = 0;
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, prevFbo);
      if (!ok && ++this._xrCamFailures >= 3) this.disableXRCameraForSession("incomplete FBO");
      return ok;
    } catch (e) {
      if (++this._xrCamFailures >= 2) this.disableXRCameraForSession(String(e && e.message || e));
      return false;
    }
  }

  captureVideo(videoEl) {
    if (!videoEl || videoEl.readyState < 2 || !videoEl.videoWidth) return false;
    this.camSource = "gum";
    const cw = 480, ch = Math.round(480 * (videoEl.videoHeight / videoEl.videoWidth)) || 360;
    if (this._canvas.width !== cw || this._canvas.height !== ch) {
      this._canvas.width = cw; this._canvas.height = ch;
    }
    this._ctx.drawImage(videoEl, 0, 0, cw, ch);
    return true;
  }

  /** Crop a 128x128 JPEG thumbnail for a confirmed non-person object */
  cropThumbnail(det, srcCanvas = this._canvas) {
    if (!det || det.isPerson || det.type === "person") return null; // Privacy: NEVER store person thumbnails
    try {
      const W = srcCanvas.width, H = srcCanvas.height;
      const sx = Math.max(0, Math.floor((det.x1 - 0.04) * W));
      const sy = Math.max(0, Math.floor((det.y1 - 0.04) * H));
      const sw = Math.max(16, Math.min(W - sx, Math.ceil((det.x2 - det.x1 + 0.08) * W)));
      const sh = Math.max(16, Math.min(H - sy, Math.ceil((det.y2 - det.y1 + 0.08) * H)));
      this._thumbCtx.fillStyle = "#081024";
      this._thumbCtx.fillRect(0, 0, 128, 128);
      const s = Math.min(128 / sw, 128 / sh);
      const dw = sw * s, dh = sh * s;
      this._thumbCtx.drawImage(srcCanvas, sx, sy, sw, sh, (128 - dw) * 0.5, (128 - dh) * 0.5, dw, dh);
      return this._thumbCanvas.toDataURL("image/jpeg", 0.72);
    } catch {
      return null;
    }
  }

  /** Temporal smoothing: require >= 2 sightings within 4s (or >= 0.55 conf) to confirm an object */
  smoothDetections(dets, bypassSmoothing = false) {
    const now = performance.now();
    this._candidates = this._candidates.filter((c) => now - c.lastAt < 4500);
    const confirmed = [];
    for (const d of dets) {
      if (d.isPerson) {
        this.personSeenAt = now;
        confirmed.push({ ...d, confirmed: true });
        continue;
      }
      if (bypassSmoothing) {
        confirmed.push({ ...d, confirmed: true });
        continue;
      }
      if (d.confidence < 0.45) continue;
      let cand = this._candidates.find((c) => c.label === d.label && Math.hypot(c.nx - d.nx, c.ny - d.ny) < 0.20);
      if (cand) {
        cand.count++;
        cand.lastAt = now;
        // Smooth box & center positions across frames
        cand.nx = cand.nx * 0.65 + d.nx * 0.35;
        cand.ny = cand.ny * 0.65 + d.ny * 0.35;
        cand.x1 = cand.x1 * 0.65 + d.x1 * 0.35;
        cand.y1 = cand.y1 * 0.65 + d.y1 * 0.35;
        cand.x2 = cand.x2 * 0.65 + d.x2 * 0.35;
        cand.y2 = cand.y2 * 0.65 + d.y2 * 0.35;
        cand.maxConf = Math.max(cand.maxConf, d.confidence);
        if (cand.count >= 3) {
          confirmed.push({ ...d, nx: cand.nx, ny: cand.ny, x1: cand.x1, y1: cand.y1, x2: cand.x2, y2: cand.y2, confidence: cand.maxConf, confirmed: true });
        }
      } else {
        this._candidates.push({ label: d.label, type: d.type, icon: d.icon, nx: d.nx, ny: d.ny, x1: d.x1, y1: d.y1, x2: d.x2, y2: d.y2, count: 1, lastAt: now, maxConf: d.confidence });
      }
    }
    return confirmed;
  }

  /** Run async inference on an HTMLCanvasElement (live or test photo) */
  async detectCanvas(canvasEl = this._canvas, { bypassSmoothing = false } = {}) {
    if (!this.enabled || this.status !== "ready" || !this._worker) return [];
    const ctx = canvasEl.getContext("2d", { willReadFrequently: true });
    const img = ctx.getImageData(0, 0, canvasEl.width, canvasEl.height);
    const id = this._reqId++;
    const dets = await new Promise((resolve) => {
      this._pending.set(id, resolve);
      this._worker.postMessage({ type: "detect", id, buffer: img.data.buffer, width: canvasEl.width, height: canvasEl.height }, [img.data.buffer]);
    });
    this.lastDetections = dets;
    return this.smoothDetections(dets, bypassSmoothing);
  }

  /** Non-blocking worker dispatch (~3 Hz, auto-pauses when fps < 22 to keep S24 Ultra smooth) */
  maybeDetect({ now, fps, frame, refSpace, gl, videoEl, onDetections }) {
    if (!this.enabled || this._busy || this.status !== "ready" || !this._worker) return;
    if (fps > 0 && fps < 22) return;
    if (now - this._lastRunAt < this.intervalMs) return;
    this._lastRunAt = now;

    let captured = false;
    if (frame && refSpace && gl && this._xrBinding && !this._xrCamDisabled) {
      captured = this.captureXRCamera(frame, refSpace, gl);
    } else if (videoEl && !videoEl.classList.contains("hidden")) {
      captured = this.captureVideo(videoEl);
    }
    if (!captured) return;

    this._busy = true;
    const img = this._ctx.getImageData(0, 0, this._canvas.width, this._canvas.height);
    const id = this._reqId++;
    this._pending.set(id, (rawDets) => {
      this._busy = false;
      this.lastDetections = rawDets;
      const confirmed = this.smoothDetections(rawDets, false);
      if (onDetections) onDetections(rawDets, confirmed, this._canvas);
    });
    this._worker.postMessage({ type: "detect", id, buffer: img.data.buffer, width: this._canvas.width, height: this._canvas.height }, [img.data.buffer]);
  }

  /** Draw live 2D bounding boxes + friendly labels onto #scan-boxes-canvas during Scan Home */
  drawBoxesOverlay(overlayCanvas, active) {
    if (!overlayCanvas) return;
    const ctx = overlayCanvas.getContext("2d");
    const W = overlayCanvas.width, H = overlayCanvas.height;
    ctx.clearRect(0, 0, W, H);
    if (!active || !this.lastDetections.length) return;

    ctx.font = "700 12px system-ui, sans-serif";
    const toDraw = this._candidates.filter((c) => c.count >= 3 && performance.now() - c.lastAt < 1800)
      .map((c) => ({ ...c, confidence: c.maxConf, isPerson: false }))
      .concat(this.lastDetections.filter((d) => d.isPerson));
    for (const d of (toDraw.length ? toDraw : this.lastDetections.filter((d) => d.confidence >= 0.45))) {
      const x = d.x1 * W, y = d.y1 * H, w = (d.x2 - d.x1) * W, h = (d.y2 - d.y1) * H;
      const col = d.isPerson ? "#ff8dc7" : d.type === "doorway" ? "#6bffc8" : d.type === "couch" || d.type === "bed" ? "#ffb266" : "#67f3ff";
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.2;
      ctx.strokeRect(x, y, w, h);

      const txt = (d.icon || "🏷️") + " " + d.label + " " + Math.round(d.confidence * 100) + "%";
      const tw = ctx.measureText(txt).width + 12;
      const ty = Math.max(20, y - 4);
      ctx.fillStyle = "rgba(6, 14, 34, 0.85)";
      ctx.fillRect(x, ty - 16, tw, 18);
      ctx.fillStyle = col;
      ctx.fillText(txt, x + 6, ty - 3);
    }
  }
}
