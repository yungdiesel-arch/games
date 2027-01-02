// LumiHome v2.0.0 — Web Worker running YOLOv8n-OIV7 (601 Open Images V7 classes) via ONNX Runtime Web (WebGPU + WASM fallback)
import * as ort from "./lib/ort/ort.webgpu.min.mjs";

const INPUT_SIZE = 640;
let session = null;
let classes = [];
let activeEP = "wasm";
const inputBuf = new Float32Array(3 * INPUT_SIZE * INPUT_SIZE);

// Skip noisy body-part sub-classes so humans appear cleanly as one "Person"
const SKIP_CLASSES = new Set([
  "Human arm", "Human beard", "Human body", "Human ear", "Human eye", "Human face",
  "Human foot", "Human hair", "Human hand", "Human head", "Human leg", "Human mouth", "Human nose",
  "Clothing", "Footwear", "Fashion accessory", "Mammal", "Furniture", "Home appliance", "Kitchen appliance", "House", "Building", "Porch",
]);

const PERSON_CLASSES = new Set(["Person", "Man", "Woman", "Boy", "Girl"]);

// Semantic category mapping + per-class confidence thresholds for indoor home objects
const SEMANTIC_MAP = {
  "Couch": { type: "couch", label: "Couch", icon: "🛋️", thr: 0.17 },
  "Sofa bed": { type: "couch", label: "Couch", icon: "🛋️", thr: 0.17 },
  "Studio couch": { type: "couch", label: "Couch", icon: "🛋️", thr: 0.17 },
  "Bench": { type: "couch", label: "Bench", icon: "🛋️", thr: 0.19 },
  "Table": { type: "table", label: "Table", icon: "🪵", thr: 0.17 },
  "Coffee table": { type: "table", label: "Coffee Table", icon: "🪵", thr: 0.16 },
  "Kitchen & dining room table": { type: "table", label: "Dining Table", icon: "🪵", thr: 0.17 },
  "Desk": { type: "table", label: "Desk", icon: "💻", thr: 0.17 },
  "Nightstand": { type: "table", label: "Nightstand", icon: "🪵", thr: 0.17 },
  "Chair": { type: "chair", label: "Chair", icon: "🪑", thr: 0.17 },
  "Stool": { type: "chair", label: "Stool", icon: "🪑", thr: 0.19 },
  "Door": { type: "doorway", label: "Door", icon: "🚪", thr: 0.15 },
  "Door handle": { type: "doorway", label: "Door", icon: "🚪", thr: 0.18 },
  "Window": { type: "window", label: "Window", icon: "🪟", thr: 0.15 },
  "Window blind": { type: "window", label: "Blinds", icon: "🪟", thr: 0.17 },
  "Curtain": { type: "window", label: "Curtain", icon: "🪟", thr: 0.16 },
  "Picture frame": { type: "photo", label: "Photo / Frame", icon: "🖼️", thr: 0.15 },
  "Mirror": { type: "mirror", label: "Mirror", icon: "🪞", thr: 0.17 },
  "Lamp": { type: "lamp", label: "Lamp", icon: "💡", thr: 0.16 },
  "Ceiling fan": { type: "lamp", label: "Ceiling Fan", icon: "🌀", thr: 0.18 },
  "Shelf": { type: "shelf", label: "Shelf", icon: "📚", thr: 0.16 },
  "Bookcase": { type: "shelf", label: "Bookcase", icon: "📚", thr: 0.16 },
  "Cabinetry": { type: "cabinet", label: "Cabinet", icon: "🗄️", thr: 0.16 },
  "Cupboard": { type: "cabinet", label: "Cupboard", icon: "🗄️", thr: 0.17 },
  "Chest of drawers": { type: "cabinet", label: "Dresser", icon: "🗄️", thr: 0.17 },
  "Wardrobe": { type: "cabinet", label: "Wardrobe", icon: "🗄️", thr: 0.17 },
  "Drawer": { type: "cabinet", label: "Drawer", icon: "🗄️", thr: 0.19 },
  "Countertop": { type: "counter", label: "Counter", icon: "🍽️", thr: 0.16 },
  "Stairs": { type: "stairs", label: "Stairs", icon: "🪜", thr: 0.15 },
  "Television": { type: "tv", label: "TV", icon: "📺", thr: 0.17 },
  "Computer monitor": { type: "tv", label: "Monitor", icon: "🖥️", thr: 0.18 },
  "Laptop": { type: "laptop", label: "Laptop", icon: "💻", thr: 0.19 },
  "Bed": { type: "bed", label: "Bed", icon: "🛏️", thr: 0.17 },
  "Pillow": { type: "pillow", label: "Pillow", icon: "🛋️", thr: 0.18 },
  "Houseplant": { type: "plant", label: "Houseplant", icon: "🪴", thr: 0.16 },
  "Plant": { type: "plant", label: "Plant", icon: "🪴", thr: 0.18 },
  "Vase": { type: "plant", label: "Vase", icon: "🏺", thr: 0.19 },
  "Clock": { type: "clock", label: "Clock", icon: "🕒", thr: 0.18 },
  "Wall clock": { type: "clock", label: "Wall Clock", icon: "🕒", thr: 0.17 },
  "Alarm clock": { type: "clock", label: "Alarm Clock", icon: "⏰", thr: 0.19 },
  "Book": { type: "book", label: "Book", icon: "📖", thr: 0.19 },
  "Refrigerator": { type: "kitchen", label: "Refrigerator", icon: "🧊", thr: 0.17 },
  "Oven": { type: "kitchen", label: "Oven", icon: "🍳", thr: 0.17 },
  "Microwave oven": { type: "kitchen", label: "Microwave", icon: "🍳", thr: 0.18 },
  "Dishwasher": { type: "kitchen", label: "Dishwasher", icon: "🍽️", thr: 0.18 },
  "Sink": { type: "kitchen", label: "Sink", icon: "🚰", thr: 0.17 },
  "Bathtub": { type: "bath", label: "Bathtub", icon: "🛁", thr: 0.17 },
  "Shower": { type: "bath", label: "Shower", icon: "🚿", thr: 0.17 },
  "Toilet": { type: "bath", label: "Toilet", icon: "🚽", thr: 0.17 },
  "Fireplace": { type: "fireplace", label: "Fireplace", icon: "🔥", thr: 0.18 },
  "Dog": { type: "pet", label: "Dog", icon: "🐶", thr: 0.30 },
  "Cat": { type: "pet", label: "Cat", icon: "🐱", thr: 0.30 },
};

function mapClass(rawName) {
  if (SKIP_CLASSES.has(rawName)) return null;
  if (PERSON_CLASSES.has(rawName)) {
    return { type: "person", label: "Person", icon: "👤", thr: 0.32, isPerson: true };
  }
  const m = SEMANTIC_MAP[rawName];
  if (m) return { ...m, isPerson: false };
  // Allow any other Open Images V7 class at slightly higher threshold so scanner truly identifies broad objects!
  return { type: "custom", label: rawName, icon: "🏷️", thr: 0.24, isPerson: false };
}

function iou(a, b) {
  const x1 = Math.max(a.x1, b.x1), y1 = Math.max(a.y1, b.y1);
  const x2 = Math.min(a.x2, b.x2), y2 = Math.min(a.y2, b.y2);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  if (inter <= 0) return 0;
  const areaA = (a.x2 - a.x1) * (a.y2 - a.y1);
  const areaB = (b.x2 - b.x1) * (b.y2 - b.y1);
  return inter / (areaA + areaB - inter + 1e-6);
}

function nms(boxes, iouThr = 0.45, maxOut = 16) {
  boxes.sort((a, b) => b.confidence - a.confidence);
  const kept = [];
  for (const b of boxes) {
    let suppress = false;
    for (const k of kept) {
      // Suppress overlapping boxes of same semantic label OR very high overlap (>0.75) across related classes
      const thr = k.label === b.label ? iouThr : 0.72;
      if (iou(k, b) > thr) { suppress = true; break; }
    }
    if (!suppress) {
      kept.push(b);
      if (kept.length >= maxOut) break;
    }
  }
  return kept;
}

async function initModel() {
  const ortBase = new URL("./lib/ort/", self.location.href).href;
  ort.env.wasm.wasmPaths = ortBase;
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.simd = true;

  const clsRes = await fetch(ortBase + "oiv7_classes.json");
  classes = await clsRes.json();

  // Try WebGPU only if an actual GPU adapter is available, otherwise use WASM SIMD directly
  let gpuAdapter = null;
  if (typeof navigator !== "undefined" && navigator.gpu) {
    try { gpuAdapter = await navigator.gpu.requestAdapter(); } catch { gpuAdapter = null; }
  }
  const modelUrl = ortBase + "yolov8n-oiv7.onnx";
  if (gpuAdapter) {
    try {
      session = await ort.InferenceSession.create(modelUrl, {
        executionProviders: ["webgpu"],
        graphOptimizationLevel: "all",
      });
      activeEP = "webgpu";
    } catch {
      session = null;
    }
  }
  if (!session) {
    session = await ort.InferenceSession.create(modelUrl, {
      executionProviders: ["wasm"],
      graphOptimizationLevel: "all",
    });
    activeEP = "wasm";
  }
  return { ep: activeEP, classCount: classes.length, model: "yolov8n-oiv7" };
}

async function runInference(rgba, width, height) {
  const t0 = performance.now();
  // Letterbox RGBA (width x height) into 640x640 NCHW Float32
  const scale = Math.min(INPUT_SIZE / width, INPUT_SIZE / height);
  const newW = Math.round(width * scale);
  const newH = Math.round(height * scale);
  const padX = Math.floor((INPUT_SIZE - newW) * 0.5);
  const padY = Math.floor((INPUT_SIZE - newH) * 0.5);

  inputBuf.fill(114 / 255);
  const planeSize = INPUT_SIZE * INPUT_SIZE;
  const inv255 = 1 / 255;

  for (let y = 0; y < newH; y++) {
    const sy = Math.min(height - 1, Math.floor(y / scale));
    const dy = y + padY;
    const rowOff = dy * INPUT_SIZE;
    for (let x = 0; x < newW; x++) {
      const sx = Math.min(width - 1, Math.floor(x / scale));
      const si = (sy * width + sx) * 4;
      const di = rowOff + x + padX;
      inputBuf[di] = rgba[si] * inv255;
      inputBuf[planeSize + di] = rgba[si + 1] * inv255;
      inputBuf[2 * planeSize + di] = rgba[si + 2] * inv255;
    }
  }

  const inputName = session.inputNames[0];
  const tensor = new ort.Tensor("float32", inputBuf, [1, 3, INPUT_SIZE, INPUT_SIZE]);
  const outMap = await session.run({ [inputName]: tensor });
  const out = outMap[session.outputNames[0]];
  const data = out.data;
  // YOLOv8 output shape: [1, 4 + numClasses, numAnchors] (605 x 8400)
  const dims = out.dims;
  const rows = dims[1];
  const cols = dims[2];
  const numClasses = rows - 4;

  const rawBoxes = [];
  for (let c = 0; c < cols; c++) {
    let bestScore = 0.14;
    let bestCls = -1;
    for (let r = 4; r < rows; r++) {
      const sc = data[r * cols + c];
      if (sc > bestScore) { bestScore = sc; bestCls = r - 4; }
    }
    if (bestCls < 0 || bestCls >= numClasses) continue;
    const rawName = classes[bestCls] || ("Class " + bestCls);
    const mapped = mapClass(rawName);
    if (!mapped || bestScore < mapped.thr) continue;

    const cx = data[c];
    const cy = data[cols + c];
    const bw = data[2 * cols + c];
    const bh = data[3 * cols + c];

    // Un-letterbox to normalized [0..1] image coordinates
    const x1 = Math.max(0, Math.min(1, ((cx - bw * 0.5) - padX) / newW));
    const y1 = Math.max(0, Math.min(1, ((cy - bh * 0.5) - padY) / newH));
    const x2 = Math.max(0, Math.min(1, ((cx + bw * 0.5) - padX) / newW));
    const y2 = Math.max(0, Math.min(1, ((cy + bh * 0.5) - padY) / newH));
    if (x2 - x1 < 0.02 || y2 - y1 < 0.02) continue;

    rawBoxes.push({
      type: mapped.type,
      label: mapped.label,
      rawName,
      icon: mapped.icon,
      isPerson: !!mapped.isPerson,
      confidence: Math.round(bestScore * 100) / 100,
      x1, y1, x2, y2,
      nx: (x1 + x2) * 0.5,
      ny: (y1 + y2) * 0.5,
      bottomNy: y1 + (y2 - y1) * 0.9,
      nw: x2 - x1,
      nh: y2 - y1,
    });
  }

  const detections = nms(rawBoxes, 0.45, 14);
  const infMs = Math.round(performance.now() - t0);
  return { detections, infMs, ep: activeEP };
}

self.onmessage = async (e) => {
  const msg = e.data;
  if (msg.type === "init") {
    try {
      const info = await initModel();
      self.postMessage({ type: "ready", ...info });
    } catch (err) {
      self.postMessage({ type: "error", message: String(err && err.message || err) });
    }
  } else if (msg.type === "detect") {
    if (!session) return self.postMessage({ type: "result", id: msg.id, detections: [], infMs: 0, ep: activeEP });
    try {
      const rgba = new Uint8ClampedArray(msg.buffer);
      const res = await runInference(rgba, msg.width, msg.height);
      self.postMessage({ type: "result", id: msg.id, ...res });
    } catch (err) {
      self.postMessage({ type: "error", id: msg.id, message: String(err && err.message || err) });
    }
  }
};
