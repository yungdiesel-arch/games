// LumiHome v1.4.0 — On-Device Room Object Detector (Vendored MediaPipe EfficientDet-Lite0 + WebXR camera-access / getUserMedia)
// Zero third-party network calls: loads ./lib/mediapipe/vision_bundle.mjs, ./lib/mediapipe/wasm, and ./lib/mediapipe/efficientdet_lite0.tflite.

const COCO_MAP = {
  couch: { type: "couch", label: "Couch" },
  sofa: { type: "couch", label: "Couch" },
  bench: { type: "couch", label: "Couch" },
  chair: { type: "chair", label: "Chair" },
  "dining table": { type: "table", label: "Table" },
  desk: { type: "table", label: "Table" },
  bed: { type: "bed", label: "Bed" },
  tv: { type: "tv", label: "TV" },
  laptop: { type: "table", label: "Desk" },
  "potted plant": { type: "plant", label: "Plant" },
  refrigerator: { type: "counter", label: "Fridge" },
  oven: { type: "counter", label: "Oven" },
  microwave: { type: "counter", label: "Counter" },
  sink: { type: "counter", label: "Sink" },
  toilet: { type: "custom", label: "Bathroom" },
};

export class RoomObjectDetector {
  constructor() {
    this.status = "off"; // "off" | "loading" | "ready" | "error"
    this.camSource = "none"; // "xr" | "gum" | "none"
    this.enabled = true;
    this.detector = null;
    this.lastRunAt = 0;
    this.intervalMs = 340; // ~3 Hz target to keep S24 Ultra at 30 fps
    this.lastDetections = [];
    this._canvas = document.createElement("canvas");
    this._canvas.width = 320;
    this._canvas.height = 240;
    this._ctx = this._canvas.getContext("2d", { willReadFrequently: true });
    this._readBuf = new Uint8Array(320 * 240 * 4);
    this._xrBinding = null;
    this._glFbo = null;
    this._busy = false;
    this._initPromise = null;
  }

  async init() {
    if (this.status === "ready") return true;
    if (this._initPromise) return this._initPromise;
    this.status = "loading";
    this._initPromise = (async () => {
      try {
        const mp = await import("./lib/mediapipe/vision_bundle.mjs");
        const vision = await mp.FilesetResolver.forVisionTasks("./lib/mediapipe/wasm");
        this.detector = await mp.ObjectDetector.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: "./lib/mediapipe/efficientdet_lite0.tflite",
            delegate: "CPU",
          },
          runningMode: "IMAGE",
          scoreThreshold: 0.42,
          maxResults: 6,
        });
        this.status = "ready";
        return true;
      } catch (e) {
        this.status = "error";
        console.warn("[LumiHome] Detector init failed:", e);
        return false;
      }
    })();
    return this._initPromise;
  }

  bindXR(session, gl) {
    this._xrBinding = null;
    this._glFbo = null;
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
      return false;
    }
  }

  unbindXR() {
    this._xrBinding = null;
    this._glFbo = null;
    if (this.camSource === "xr") this.camSource = "none";
  }

  /**
   * Capture a downscaled frame from WebXR camera-access texture into this._canvas.
   */
  captureXRCamera(frame, refSpace, gl) {
    if (!this._xrBinding || !this._glFbo || !frame || !refSpace || !gl) return false;
    try {
      const pose = frame.getViewerPose(refSpace);
      const view = pose && pose.views && pose.views[0];
      if (!view || !view.camera) return false;
      const tex = this._xrBinding.getCameraImage(view.camera);
      if (!tex) return false;

      const W = 320, H = 240;
      const prevFbo = gl.getParameter(gl.FRAMEBUFFER_BINDING);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this._glFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
      let ok = false;
      if (status === gl.FRAMEBUFFER_COMPLETE) {
        const cw = Math.min(W, view.camera.width || W);
        const ch = Math.min(H, view.camera.height || H);
        if (this._canvas.width !== cw || this._canvas.height !== ch) {
          this._canvas.width = cw; this._canvas.height = ch;
          this._readBuf = new Uint8Array(cw * ch * 4);
        }
        gl.readPixels(0, 0, cw, ch, gl.RGBA, gl.UNSIGNED_BYTE, this._readBuf);
        const imgData = this._ctx.createImageData(cw, ch);
        // Flip Y from WebGL bottom-up to Canvas top-down
        for (let y = 0; y < ch; y++) {
          const srcOff = (ch - 1 - y) * cw * 4;
          imgData.data.set(this._readBuf.subarray(srcOff, srcOff + cw * 4), y * cw * 4);
        }
        this._ctx.putImageData(imgData, 0, 0);
        ok = true;
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, prevFbo);
      return ok;
    } catch {
      return false;
    }
  }

  /** Capture downscaled frame from Cam AR getUserMedia <video> */
  captureVideo(videoEl) {
    if (!videoEl || videoEl.readyState < 2 || !videoEl.videoWidth) return false;
    this.camSource = "gum";
    this._ctx.drawImage(videoEl, 0, 0, this._canvas.width, this._canvas.height);
    return true;
  }

  /**
   * Run object detection on an HTMLCanvasElement (used by live XR/Cam AR and by tests).
   * Returns normalized detections [{ type, label, confidence, nx, ny, bottomNy, nw, nh }].
   */
  detectCanvas(canvasEl = this._canvas) {
    if (!this.enabled || this.status !== "ready" || !this.detector) return [];
    const res = this.detector.detect(canvasEl);
    const W = canvasEl.width || 320, H = canvasEl.height || 240;
    const out = [];
    for (const d of (res && res.detections) || []) {
      const cat = d.categories && d.categories[0];
      if (!cat) continue;
      const rawName = String(cat.categoryName || "").toLowerCase();
      const mapped = COCO_MAP[rawName];
      if (!mapped) continue;
      const b = d.boundingBox;
      if (!b || b.width <= 0 || b.height <= 0) continue;
      const cx = (b.originX + b.width * 0.5) / W;
      const cy = (b.originY + b.height * 0.5) / H;
      const by = (b.originY + b.height * 0.92) / H;
      out.push({
        type: mapped.type,
        label: mapped.label,
        rawName,
        confidence: Math.round((cat.score || 0.5) * 100) / 100,
        nx: cx, ny: cy, bottomNy: by,
        nw: b.width / W, nh: b.height / H,
      });
    }
    this.lastDetections = out;
    return out;
  }

  /**
   * Throttled tick: runs at most ~3 Hz and auto-pauses if fps < 20.
   */
  maybeDetect({ now, fps, frame, refSpace, gl, videoEl }) {
    if (!this.enabled || this._busy || this.status !== "ready") return null;
    if (fps > 0 && fps < 20) return null; // keep S24 Ultra smooth
    if (now - this.lastRunAt < this.intervalMs) return null;
    this.lastRunAt = now;
    this._busy = true;
    try {
      let captured = false;
      if (frame && refSpace && gl && this._xrBinding) {
        captured = this.captureXRCamera(frame, refSpace, gl);
      } else if (videoEl && !videoEl.classList.contains("hidden")) {
        captured = this.captureVideo(videoEl);
      }
      if (!captured) return null;
      return this.detectCanvas(this._canvas);
    } finally {
      this._busy = false;
    }
  }
}
