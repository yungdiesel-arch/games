// Aether Pool AR — Live 3D Spinning Specimen Viewer for Bestiary
import * as THREE from "./lib/three.module.min.js";
import { buildCreature3D, animateCreature3D } from "./creature3d.js";

export class BestiaryViewer3D {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.25;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.02, 10);
    this.camera.position.set(0, 0.06, 0.66);

    const amb = new THREE.HemisphereLight(0x88eeff, 0x1a0b38, 1.3);
    const key = new THREE.DirectionalLight(0xffffff, 1.6);
    key.position.set(1.2, 1.8, 1.5);
    const rim = new THREE.DirectionalLight(0x9b5cff, 1.1);
    rim.position.set(-1.5, -0.5, -1.2);
    this.scene.add(amb, key, rim);

    // Subtle glowing pedestal ring
    const ped = new THREE.Mesh(
      new THREE.RingGeometry(0.14, 0.165, 36).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0x52f2ff,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      })
    );
    ped.position.y = -0.14;
    this.scene.add(ped);

    this.rig = null;
    this.pivot = new THREE.Group();
    this.scene.add(this.pivot);

    this.active = false;
    this.rotY = 0;
    this.rotX = 0.15;
    this.dragging = false;
    this.lastX = 0;
    this.lastY = 0;
    this.startTime = performance.now();
    this._raf = 0;

    this._bindEvents();
  }

  _bindEvents() {
    const el = this.canvas;
    const down = (x, y) => { this.dragging = true; this.lastX = x; this.lastY = y; };
    const move = (x, y) => {
      if (!this.dragging) return;
      this.rotY += (x - this.lastX) * 0.014;
      this.rotX = Math.max(-0.9, Math.min(0.9, this.rotX + (y - this.lastY) * 0.012));
      this.lastX = x; this.lastY = y;
    };
    const up = () => { this.dragging = false; };

    el.addEventListener("pointerdown", (e) => { down(e.clientX, e.clientY); el.setPointerCapture?.(e.pointerId); });
    el.addEventListener("pointermove", (e) => move(e.clientX, e.clientY));
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  }

  showSpecies(genome) {
    if (this.rig) {
      this.pivot.remove(this.rig.root);
      this.rig.dispose();
      this.rig = null;
    }
    this.rig = buildCreature3D(genome, 0);
    // Normalize scale so every species fills the 3D showcase nicely
    const targetScale = 0.34 / Math.max(0.06, this.rig.traits.sizeMeters);
    this.rig.root.scale.setScalar(targetScale);
    this.pivot.add(this.rig.root);
    this.rotY = 0.55;
    this.rotX = 0.15;
    this.resize();
    this.start();
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(180, Math.round(rect.width || 300));
    const h = Math.max(160, Math.round(rect.height || 210));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  start() {
    if (this.active) return;
    this.active = true;
    const loop = () => {
      if (!this.active) return;
      this._raf = requestAnimationFrame(loop);
      const t = (performance.now() - this.startTime) * 0.001;
      if (!this.dragging) this.rotY += 0.012;
      this.pivot.rotation.y = this.rotY;
      this.pivot.rotation.x = this.rotX;
      this.pivot.position.y = 0.03 + Math.sin(t * 2.1) * 0.014;
      if (this.rig) animateCreature3D(this.rig, t, 0.55, 0);
      this.renderer.render(this.scene, this.camera);
    };
    loop();
  }

  stop() {
    this.active = false;
    if (this._raf) cancelAnimationFrame(this._raf);
    this._raf = 0;
  }
}
