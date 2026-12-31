import * as THREE from "../lib/three.module.min.js";
import { GLTFLoader } from "./lib/loaders/GLTFLoader.js";
import { DRACOLoader } from "./lib/loaders/DRACOLoader.js";
import { RGBELoader } from "./lib/loaders/RGBELoader.js";
import { EffectComposer } from "./lib/postprocessing/EffectComposer.js";
import { RenderPass } from "./lib/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "./lib/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "./lib/postprocessing/ShaderPass.js";
import { SMAAPass } from "./lib/postprocessing/SMAAPass.js";
import { OutputPass } from "./lib/postprocessing/OutputPass.js";
import { createAtmosphereSky } from "./sky.js";
import { createIceAgeFauna } from "./fauna.js";
import { createIceAgeVegetation } from "./vegetation.js";
import { IceAgeAudio } from "./audio.js";

const WORLD_SPAN = 2200;
const ELEV_SCALE = 0.20;

const INFO_POINTS = [
  {
    id: "cypress_today",
    label: "◎ Cypress 90630 Today",
    tag: "YOUR LOCATION · 18,000 BP",
    title: "Cypress, California — 18,000 Years Ago",
    body: "You are standing on the exact ground of Cypress (33.8169° N, 118.0373° W). Eighteen thousand years ago, this flat alluvial plain sat miles farther inland from a much lower Pacific Ocean, crossed by braided streams and golden coastal grasslands.",
    source: "U.S. Geological Survey & City of Cypress (2026)",
    url: "https://www.cypressca.org/resident/cypress-70",
    dx: 0, dz: 0, primary: true,
  },
  {
    id: "la_brea",
    label: "🐘 Basin Megafauna",
    tag: "PLEISTOCENE WILDLIFE",
    title: "Mammoths, Bison, Dire Wolves & Horses",
    body: "Columbian mammoths, ancient bison, western horses, dire wolves, and giant ground sloths roamed the Los Angeles Basin, as preserved at La Brea Tar Pits. A 2023 Science study linked their disappearance nearly 13,000 years ago to climate warming, humans, and large-scale wildfires.",
    source: "Natural History Museum of Los Angeles County (2023)",
    url: "https://nhm.org/press/new-study-scientists-la-brea-tar-pits-finds-extinction-ice-age-mammals-southern-california",
    dx: -24, dz: 10,
  },
  {
    id: "sea_level",
    label: "🌊 -120 m Ice Age Coast",
    tag: "LAST GLACIAL MAXIMUM",
    title: "The Ocean Sat ~400 Feet Lower",
    body: "With vast ice sheets locked over northern North America, global sea level dropped roughly 120 meters (~400 feet), exposing miles of the continental shelf seaward of modern Long Beach and Seal Beach.",
    source: "U.S. Geological Survey",
    url: "https://www.usgs.gov/media/images/map-inferred-sea-level-during-last-glacial-maximum",
    dx: -36, dz: 34,
  },
  {
    id: "coyote_creek",
    label: "🌿 Coyote Creek & Flora",
    tag: "ICE AGE WATERWAYS",
    title: "Cooler Steppe, Willows & Coastal Oaks",
    body: "Before modern concrete channels, snowmelt from the higher, snow-dusted Santa Ana Mountains fed braided waterways across the basin, lining riverbanks with willows, sedges, and coastal live oaks.",
    source: "USGS & Gabrieleno-Tongva Regional Ecology",
    url: "https://www.gabrieleno-nsn.us/post/what-indian-tribes-are-in-orange-county-california",
    dx: -18, dz: 8,
  },
];

// Film-Style Grade + Subtle Depth-of-Field Edge Soften (on Close-Up) + Organic Grain + Vignette
const CinematicGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uVignette: { value: 0.32 },
    uGrain: { value: 0.022 },
    uDof: { value: 0.0 },
    uResolution: { value: new THREE.Vector2(800, 1200) },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uVignette;
    uniform float uGrain;
    uniform float uDof;
    uniform vec2 uResolution;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    void main() {
      vec3 col = texture2D(tDiffuse, vUv).rgb;
      if (uDof > 0.01) {
        vec2 d = vUv - vec2(0.5, 0.52);
        float blurR = smoothstep(0.20, 0.56, length(d)) * uDof * 4.8;
        if (blurR > 0.15) {
          vec2 px = blurR / uResolution;
          col = (
            col * 2.0 +
            texture2D(tDiffuse, vUv + vec2( px.x,  px.y)).rgb +
            texture2D(tDiffuse, vUv + vec2(-px.x,  px.y)).rgb +
            texture2D(tDiffuse, vUv + vec2( px.x, -px.y)).rgb +
            texture2D(tDiffuse, vUv + vec2(-px.x, -px.y)).rgb
          ) / 6.0;
        }
      }
      // Subtle filmic golden-hour split-tone (warm highlights, cool shadows)
      float lum = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(col * vec3(0.96, 0.98, 1.04), col * vec3(1.05, 1.01, 0.95), smoothstep(0.15, 0.75, lum));
      vec2 dv = vUv - 0.5;
      float vig = 1.0 - dot(dv, dv) * uVignette * 1.45;
      col *= clamp(vig, 0.58, 1.0);
      float g = (hash(vUv * 800.0 + fract(uTime)) - 0.5) * uGrain;
      col += g;
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

const $ = (id) => document.getElementById(id);
const canvas = $("scene");
const hotspotLayer = $("hotspot-layer");
const introOverlay = $("intro-overlay");
const btnEnter = $("btn-enter");
const cinemaBar = $("cinema-bar");
const cinemaCaption = $("cinema-caption");
const btnSkip = $("btn-skip");
const hudTop = $("hud-top");
const fpsBadge = $("fps-badge");
const btnAudio = $("btn-audio");
const btnQuality = $("btn-quality");
const modeDock = $("mode-dock");
const modeOrbit = $("mode-orbit");
const modeWalk = $("mode-walk");
const modeMammoth = $("mode-mammoth");
const btnStreets = $("btn-streets");
const walkPad = $("walk-pad");
const walkKnob = $("walk-knob");
const infoCard = $("info-card");
const infoTag = $("info-tag");
const infoTitle = $("info-title");
const infoBody = $("info-body");
const infoSrc = $("info-src");
const infoClose = $("info-close");
const settingsModal = $("settings-modal");
const settingsClose = $("settings-close");
const chkPost = $("chk-post");
const chkStreets = $("chk-streets");

let renderer, scene, camera, composer, bloomPass, gradePass, smaaPass;
let sunLight, skySys, faunaSys, vegSys;
let demMeta, demHeights, demRiver, demN = 1024;
let heroOrigin = new THREE.Vector3();
let waterMat, streetUniform = { value: 0.0 };
let audio = new IceAgeAudio();

let quality = "high";
let usePostFx = true;
let ghostStreets = false;
let audioMuted = false;
let started = false;
let camMode = "intro";
let introTime = 0;
const INTRO_DURATION = 22.0;

const orbit = { az: -0.92, pol: 1.24, dist: 34, tx: 0, tz: 0, targetAz: -0.92, targetPol: 1.24, targetDist: 34, targetTx: 0, targetTz: 0 };
const walker = { x: 0, z: 16, yaw: 0.15, pitch: 0.04, joyX: 0, joyY: 0 };
let hotspotEls = {};

async function loadDEM() {
  const [meta, img] = await Promise.all([
    fetch("./assets/terrain_1024_meta.json").then((r) => r.json()),
    new Promise((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = "./assets/terrain_1024.png";
    }),
  ]);
  demMeta = meta;
  demN = meta.grid;
  const c = document.createElement("canvas");
  c.width = demN; c.height = demN;
  const ctx = c.getContext("2d");
  ctx.drawImage(img, 0, 0);
  const px = ctx.getImageData(0, 0, demN, demN).data;
  demHeights = new Float32Array(demN * demN);
  demRiver = new Float32Array(demN * demN);
  const span = meta.max_elev_m - meta.min_elev_m;
  for (let i = 0; i < demN * demN; i++) {
    const v16 = (px[i * 4] << 8) | px[i * 4 + 1];
    demHeights[i] = meta.min_elev_m + (v16 / 65535.0) * span;
    demRiver[i] = px[i * 4 + 2] / 255.0;
  }
  heroOrigin.set((meta.cypress.u - 0.5) * WORLD_SPAN, 0, (meta.cypress.v - 0.5) * WORLD_SPAN);
  heroOrigin.y = getHeightAt(heroOrigin.x, heroOrigin.z);
}

function worldToUV(x, z) {
  return [
    Math.max(0, Math.min(1, x / WORLD_SPAN + 0.5)),
    Math.max(0, Math.min(1, z / WORLD_SPAN + 0.5)),
  ];
}

function getElevMetersAt(x, z) {
  const [u, v] = worldToUV(x, z);
  const fx = u * (demN - 1), fy = v * (demN - 1);
  const x0 = Math.min(demN - 2, Math.floor(fx)), y0 = Math.min(demN - 2, Math.floor(fy));
  const dx = fx - x0, dy = fy - y0;
  const h =
    demHeights[y0 * demN + x0] * (1 - dx) * (1 - dy) +
    demHeights[y0 * demN + x0 + 1] * dx * (1 - dy) +
    demHeights[(y0 + 1) * demN + x0] * (1 - dx) * dy +
    demHeights[(y0 + 1) * demN + x0 + 1] * dx * dy;
  const r = demRiver[y0 * demN + x0];
  return h - r * r * 6.5;
}

function getHeightAt(x, z) {
  return getElevMetersAt(x, z) * ELEV_SCALE;
}

function getRiverAt(x, z) {
  const [u, v] = worldToUV(x, z);
  const ix = Math.round(u * (demN - 1)), iy = Math.round(v * (demN - 1));
  return demRiver[iy * demN + ix];
}

function loadTex(url, isColor = true) {
  const t = new THREE.TextureLoader().load(url);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (isColor) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// 1K Poly Haven CC0 PBR Terrain (Diffuse + Normal + Roughness + Macro Anti-Tiling + Triplanar Cliffs + Ghost Streets!)
function createPBRTerrainMaterial(sunDir) {
  const grassDiff  = loadTex("./assets/textures/grass_diff_1k.jpg", true);
  const grassNor   = loadTex("./assets/textures/grass_nor_1k.jpg", false);
  const grassRough = loadTex("./assets/textures/grass_rough_1k.jpg", false);
  const rockDiff   = loadTex("./assets/textures/rock_diff_1k.jpg", true);
  const gravelDiff = loadTex("./assets/textures/gravel_diff_1k.jpg", true);
  const snowDiff   = loadTex("./assets/textures/snow_diff_1k.jpg", true);

  const mat = new THREE.MeshStandardMaterial({
    map: grassDiff,
    normalMap: grassNor,
    normalScale: new THREE.Vector2(1.25, 1.25),
    roughnessMap: grassRough,
    roughness: 0.92,
    metalness: 0.02,
    envMapIntensity: 0.72,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRockDiff = { value: rockDiff };
    shader.uniforms.uGravelDiff = { value: gravelDiff };
    shader.uniforms.uSnowDiff = { value: snowDiff };
    shader.uniforms.uFogCol = { value: new THREE.Color("#d4ae7e") };
    shader.uniforms.uSunDir = { value: sunDir.clone().normalize() };
    shader.uniforms.uStreets = streetUniform;
    shader.uniforms.uHeroPos = { value: heroOrigin.clone() };

    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `
        #include <common>
        attribute float aRiver;
        attribute float aElevM;
        varying float vRiver;
        varying float vElevM;
        varying vec3 vWPos;
        varying vec3 vWNorm;
      `)
      .replace("#include <begin_vertex>", `
        #include <begin_vertex>
        vRiver = aRiver;
        vElevM = aElevM;
        vec4 wp0 = modelMatrix * vec4(transformed, 1.0);
        vWPos = wp0.xyz;
        vWNorm = normalize(mat3(modelMatrix) * objectNormal);
      `);

    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `
        #include <common>
        uniform sampler2D uRockDiff;
        uniform sampler2D uGravelDiff;
        uniform sampler2D uSnowDiff;
        uniform vec3 uFogCol;
        uniform vec3 uSunDir;
        uniform float uStreets;
        uniform vec3 uHeroPos;
        varying float vRiver;
        varying float vElevM;
        varying vec3 vWPos;
        varying vec3 vWNorm;
      `)
      .replace("#include <map_fragment>", `
        // Dual-scale + rotated macro anti-tiling so no repetition is ever visible
        vec2 uvNear = vWPos.xz * 0.095;
        vec2 uvMid  = mat2(0.8, 0.6, -0.6, 0.8) * (vWPos.xz * 0.022);
        vec2 uvMacro = vWPos.xz * 0.0045;
        vec3 gCol = mix(texture2D(map, uvNear).rgb, texture2D(map, uvMid).rgb, 0.44);
        float macro = 0.84 + 0.32 * sin(uvMacro.x * 6.0 + cos(uvMacro.y * 5.0));
        gCol *= vec3(1.06, 1.02, 0.72) * macro;

        // Triplanar 1K cliff rock sampling on steep slopes
        vec3 bw = abs(normalize(vWNorm));
        bw = pow(bw, vec3(4.0));
        bw /= (bw.x + bw.y + bw.z + 0.001);
        vec3 rX = texture2D(uRockDiff, vWPos.zy * 0.032).rgb;
        vec3 rY = texture2D(uRockDiff, vWPos.xz * 0.032).rgb;
        vec3 rZ = texture2D(uRockDiff, vWPos.xy * 0.032).rgb;
        vec3 rockCol = rX * bw.x + rY * bw.y + rZ * bw.z;

        vec3 gravCol = texture2D(uGravelDiff, uvNear * 1.1).rgb;
        vec3 snowCol = texture2D(uSnowDiff, uvMid * 1.6).rgb * vec3(1.08, 1.10, 1.15);

        float slope = 1.0 - clamp(normalize(vWNorm).y, 0.0, 1.0);
        vec3 splat = mix(gCol, gravCol * vec3(1.04, 0.95, 0.78), smoothstep(140.0, 520.0, vElevM) * 0.55);
        splat = mix(splat, rockCol, smoothstep(0.16, 0.42, slope));
        splat = mix(splat, gravCol * 0.80, smoothstep(0.16, 0.62, vRiver));
        float snowMask = smoothstep(640.0, 1020.0, vElevM) * (1.0 - smoothstep(0.38, 0.75, slope));
        splat = mix(splat, snowCol, snowMask);

        if (uStreets > 0.05 && vElevM > -5.0 && vElevM < 75.0) {
          vec2 rel = (vWPos.xz - uHeroPos.xz) * 0.065;
          vec2 gf = abs(fract(rel) - 0.5);
          float line = smoothstep(0.475, 0.496, max(gf.x, gf.y));
          float radFade = smoothstep(260.0, 60.0, length(vWPos.xz - uHeroPos.xz));
          splat = mix(splat, vec3(0.35, 0.92, 1.0), line * radFade * uStreets * 0.85);
        }
        diffuseColor.rgb *= splat;
      `)
      .replace("#include <dithering_fragment>", `
        float camDist = length(cameraPosition - vWPos);
        float fogF = 1.0 - exp(-pow(camDist * 0.00055, 1.40));
        float sunGlow = pow(max(dot(normalize(vWPos - cameraPosition), normalize(uSunDir)), 0.0), 6.0);
        vec3 fogTint = mix(uFogCol, vec3(1.0, 0.84, 0.58), sunGlow * 0.52);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, fogTint, clamp(fogF * 0.88, 0.0, 0.92));
        #include <dithering_fragment>
      `);
  };
  return mat;
}

function buildTerrainGeometry(span, segs, centerX, centerZ) {
  const geo = new THREE.PlaneGeometry(span, span, segs, segs);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const riverArr = new Float32Array(pos.count);
  const elevArr = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const wx = pos.getX(i) + centerX;
    const wz = pos.getZ(i) + centerZ;
    const em = getElevMetersAt(wx, wz);
    pos.setXYZ(i, wx, em * ELEV_SCALE, wz);
    elevArr[i] = em;
    riverArr[i] = getRiverAt(wx, wz);
  }
  geo.setAttribute("aRiver", new THREE.BufferAttribute(riverArr, 1));
  geo.setAttribute("aElevM", new THREE.BufferAttribute(elevArr, 1));
  geo.computeVertexNormals();
  return geo;
}

function createWaterSystems(sunDir) {
  waterMat = new THREE.ShaderMaterial({
    transparent: true,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: sunDir.clone().normalize() },
      uFogCol: { value: new THREE.Color("#d4ae7e") },
    },
    vertexShader: `
      uniform float uTime;
      varying vec3 vWPos;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        p.y += sin(p.x * 0.45 + uTime * 2.2) * 0.03 + cos(p.z * 0.35 - uTime * 1.8) * 0.025;
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uFogCol;
      varying vec3 vWPos;
      varying vec2 vUv;
      void main() {
        float r1 = sin(vWPos.x * 0.9 + vWPos.z * 0.6 - uTime * 2.6);
        float r2 = cos(vWPos.x * 1.4 - vWPos.z * 1.1 - uTime * 3.4);
        vec3 N = normalize(vec3((r1 + r2) * 0.07, 1.0, (r1 - r2) * 0.07));
        vec3 V = normalize(cameraPosition - vWPos);
        vec3 L = normalize(uSunDir);
        float fresnel = pow(1.0 - max(dot(V, N), 0.0), 3.2);
        vec3 H = normalize(L + V);
        float spec = pow(max(dot(N, H), 0.0), 96.0) * 1.75;

        vec3 deepCol = vec3(0.04, 0.16, 0.24);
        vec3 skyRefl = vec3(0.32, 0.50, 0.68);
        float glint = pow(max(dot(N, H), 0.0), 28.0) * 0.25;
        vec3 col = mix(deepCol, skyRefl, clamp(0.14 + fresnel * 0.65, 0.0, 0.82));
        col += vec3(1.0, 0.86, 0.56) * (spec + glint);

        float edge = smoothstep(0.37, 0.50, abs(vUv.x - 0.5));
        col = mix(col, vec3(0.90, 0.92, 0.88), edge * 0.42);

        float dist = length(cameraPosition - vWPos);
        float fogF = 1.0 - exp(-pow(dist * 0.00055, 1.40));
        col = mix(col, uFogCol, clamp(fogF * 0.88, 0.0, 0.92));
        gl_FragColor = vec4(col, 0.88);
      }
    `,
  });

  const pts = demMeta.river_pts.map((rp) => {
    const x = (rp.u - 0.5) * WORLD_SPAN;
    const z = (rp.v - 0.5) * WORLD_SPAN;
    return new THREE.Vector3(x, getHeightAt(x, z) + 0.55, z);
  });
  const curve = new THREE.CatmullRomCurve3(pts);
  const segs = 120;
  const halfW = 12.5;
  const verts = [], uvs = [], idx = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const p = curve.getPoint(t);
    const tang = curve.getTangent(t);
    const perp = new THREE.Vector3(-tang.z, 0, tang.x).normalize();
    const yL = getHeightAt(p.x, p.z) + 0.62;
    verts.push(p.x - perp.x * halfW, yL, p.z - perp.z * halfW);
    verts.push(p.x + perp.x * halfW, yL, p.z + perp.z * halfW);
    uvs.push(0, t * 24, 1, t * 24);
    if (i < segs) {
      const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
      idx.push(a, c, b, b, c, d);
    }
  }
  const rGeo = new THREE.BufferGeometry();
  rGeo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  rGeo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  rGeo.setIndex(idx);
  rGeo.computeVertexNormals();
  scene.add(new THREE.Mesh(rGeo, waterMat));

  const oceanGeo = new THREE.PlaneGeometry(WORLD_SPAN * 1.4, WORLD_SPAN * 1.4, 24, 24);
  oceanGeo.rotateX(-Math.PI / 2);
  const ocean = new THREE.Mesh(oceanGeo, waterMat);
  ocean.position.y = -120 * ELEV_SCALE;
  scene.add(ocean);
}

function applyQuality(q) {
  quality = q;
  document.querySelectorAll(".preset-btn").forEach((b) => b.classList.toggle("active", b.dataset.q === q));
  if (!renderer) return;
  const dpr = q === "ultra" ? Math.min(window.devicePixelRatio || 1, 2) : q === "high" ? Math.min(window.devicePixelRatio || 1, 1.5) : 1.0;
  renderer.setPixelRatio(dpr);
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
  gradePass.uniforms.uResolution.value.set(window.innerWidth * dpr, window.innerHeight * dpr);

  if (vegSys) vegSys.setDensity(q === "ultra" ? 60000 : q === "high" ? 36000 : 16000);
  if (skySys) skySys.mat.uniforms.uCloudQuality.value = q === "medium" ? 0.6 : 1.0;
  usePostFx = q !== "medium" && chkPost.checked;
  if (bloomPass) bloomPass.strength = q === "ultra" ? 0.30 : 0.22;
  if (smaaPass) smaaPass.enabled = q === "ultra";
}

function setMode(m) {
  camMode = m;
  modeOrbit.classList.toggle("active", m === "orbit");
  modeWalk.classList.toggle("active", m === "walk");
  modeMammoth.classList.toggle("active", m === "mammoth");
  walkPad.classList.toggle("hidden", m !== "walk");
  cinemaBar.classList.toggle("hidden", m !== "intro");
  if (gradePass) gradePass.uniforms.uDof.value = m === "mammoth" ? 1.0 : 0.0;
  if (m === "walk") {
    const hm = faunaSys.heroMammoth;
    walker.x = hm.x + Math.sin(hm.dir + 0.45) * 14;
    walker.z = hm.z + Math.cos(hm.dir + 0.45) * 14;
    walker.yaw = Math.atan2(hm.x - walker.x, hm.z - walker.z);
    walker.pitch = 0.06;
  } else if (m === "orbit") {
    orbit.targetTx = heroOrigin.x + 6;
    orbit.targetTz = heroOrigin.z - 12;
    orbit.targetDist = 38;
    orbit.targetPol = 1.24;
    orbit.targetAz = -0.88;
  }
}

function openInfo(pt) {
  infoTag.textContent = pt.tag;
  infoTitle.textContent = pt.title;
  infoBody.textContent = pt.body;
  infoSrc.textContent = `Source: ${pt.source} ↗`;
  infoSrc.href = pt.url;
  infoCard.classList.remove("hidden");
}

async function boot() {
  btnEnter.textContent = "LOADING HD TERRAIN & MODELS…";
  await loadDEM();

  const sunDir = new THREE.Vector3(-0.78, 0.24, 0.56).normalize();

  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.AgXToneMapping || THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.setSize(window.innerWidth, window.innerHeight);

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.35, 3200);

  // Load Real Poly Haven CC0 Golden-Hour HDRI for Image-Based Lighting (IBL) & reflections!
  const pmrem = new THREE.PMREMGenerator(renderer);
  const rgbeLoader = new RGBELoader();
  const hdrTex = await rgbeLoader.loadAsync("./assets/hdri/spruit_sunrise_1k.hdr");
  const envRT = pmrem.fromEquirectangular(hdrTex);
  scene.environment = envRT.texture;
  hdrTex.dispose();
  pmrem.dispose();

  skySys = createAtmosphereSky(scene, sunDir);

  sunLight = new THREE.DirectionalLight(0xffdfb0, 2.9);
  sunLight.position.copy(heroOrigin).addScaledVector(sunDir, 180);
  sunLight.target.position.copy(heroOrigin);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 20;
  sunLight.shadow.camera.far = 420;
  const sBound = 95;
  sunLight.shadow.camera.left = -sBound; sunLight.shadow.camera.right = sBound;
  sunLight.shadow.camera.top = sBound; sunLight.shadow.camera.bottom = -sBound;
  sunLight.shadow.bias = -0.0005;
  scene.add(sunLight, sunLight.target);
  scene.add(new THREE.HemisphereLight(0x8bb8e8, 0x6b5a3e, 0.55));

  const terrainMat = createPBRTerrainMaterial(sunDir);
  const outerTerrain = new THREE.Mesh(buildTerrainGeometry(WORLD_SPAN, 220, 0, 0), terrainMat);
  outerTerrain.receiveShadow = true;
  outerTerrain.position.y = -0.18;
  scene.add(outerTerrain);

  const innerTerrain = new THREE.Mesh(buildTerrainGeometry(340, 170, heroOrigin.x, heroOrigin.z), terrainMat);
  innerTerrain.receiveShadow = true;
  scene.add(innerTerrain);

  createWaterSystems(sunDir);

  // Cypress 90630 Ground Marker
  const mRing = new THREE.Mesh(
    new THREE.RingGeometry(1.1, 1.35, 32),
    new THREE.MeshBasicMaterial({ color: 0x67e8ff, side: THREE.DoubleSide, transparent: true, opacity: 0.72 })
  );
  mRing.rotation.x = -Math.PI / 2;
  mRing.position.set(heroOrigin.x, heroOrigin.y + 0.08, heroOrigin.z);
  scene.add(mRing);

  // Shared GLTF + Draco Loader for ALL real 3D fauna & Poly Haven vegetation!
  const dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath("./lib/draco/");
  const gltfLoader = new GLTFLoader();
  gltfLoader.setDRACOLoader(dracoLoader);

  [vegSys, faunaSys] = await Promise.all([
    createIceAgeVegetation(scene, gltfLoader, getHeightAt, getRiverAt, heroOrigin, sunDir, 60000),
    createIceAgeFauna(scene, gltfLoader, getHeightAt, heroOrigin),
  ]);

  // Film-Style Post-Processing: Render -> Bloom -> Grade/DoF/Grain/Vignette -> SMAA -> AgX Output
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.24, 0.55, 0.86);
  composer.addPass(bloomPass);
  gradePass = new ShaderPass(CinematicGradeShader);
  composer.addPass(gradePass);
  smaaPass = new SMAAPass(window.innerWidth, window.innerHeight);
  composer.addPass(smaaPass);
  composer.addPass(new OutputPass());

  for (const pt of INFO_POINTS) {
    const el = document.createElement("button");
    el.type = "button";
    el.className = "hp-pin" + (pt.primary ? " cypress" : "");
    el.textContent = pt.label;
    el.addEventListener("click", (e) => { e.stopPropagation(); openInfo(pt); });
    hotspotLayer.appendChild(el);
    const wx = heroOrigin.x + pt.dx, wz = heroOrigin.z + pt.dz;
    hotspotEls[pt.id] = { el, pos: new THREE.Vector3(wx, getHeightAt(wx, wz) + 3.4, wz) };
  }

  const autoQ = (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) ? "medium" : "high";
  applyQuality(autoQ);

  btnEnter.disabled = false;
  btnEnter.textContent = "ENTER THE ICE AGE";
  bindEvents();
  animate();
}

function bindEvents() {
  btnEnter.addEventListener("click", () => {
    started = true;
    audio.init();
    introOverlay.classList.add("fade");
    hudTop.classList.remove("hidden");
    cinemaBar.classList.remove("hidden");
    camMode = "intro";
    introTime = 0;
  });

  btnSkip.addEventListener("click", () => {
    modeDock.classList.remove("hidden");
    setMode("orbit");
  });

  modeOrbit.addEventListener("click", () => setMode("orbit"));
  modeWalk.addEventListener("click", () => setMode("walk"));
  modeMammoth.addEventListener("click", () => setMode("mammoth"));

  const toggleStreets = (on) => {
    ghostStreets = on;
    streetUniform.value = on ? 1.0 : 0.0;
    btnStreets.classList.toggle("active", on);
    chkStreets.checked = on;
  };
  btnStreets.addEventListener("click", () => toggleStreets(!ghostStreets));
  chkStreets.addEventListener("change", () => toggleStreets(chkStreets.checked));

  btnAudio.addEventListener("click", () => {
    audioMuted = !audioMuted;
    audio.setMuted(audioMuted);
    btnAudio.textContent = audioMuted ? "🔇" : "🔊";
  });

  btnQuality.addEventListener("click", () => settingsModal.classList.remove("hidden"));
  settingsClose.addEventListener("click", () => settingsModal.classList.add("hidden"));
  settingsModal.addEventListener("click", (e) => { if (e.target === settingsModal) settingsModal.classList.add("hidden"); });
  document.querySelectorAll(".preset-btn").forEach((b) => b.addEventListener("click", () => applyQuality(b.dataset.q)));
  chkPost.addEventListener("change", () => { usePostFx = chkPost.checked; });
  infoClose.addEventListener("click", () => infoCard.classList.add("hidden"));

  let ptrs = new Map(), lastX = 0, lastY = 0, lastD = 0;
  canvas.addEventListener("pointerdown", (e) => {
    canvas.setPointerCapture(e.pointerId);
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    lastX = e.clientX; lastY = e.clientY;
    if (ptrs.size === 2) {
      const a = Array.from(ptrs.values());
      lastD = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y);
    }
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 1) {
      const dx = e.clientX - lastX, dy = e.clientY - lastY;
      lastX = e.clientX; lastY = e.clientY;
      if (camMode === "walk") {
        walker.yaw -= dx * 0.0055;
        walker.pitch = Math.max(-0.45, Math.min(0.65, walker.pitch - dy * 0.0045));
      } else if (camMode === "orbit") {
        orbit.targetAz -= dx * 0.006;
        orbit.targetPol = Math.max(0.45, Math.min(1.48, orbit.targetPol - dy * 0.005));
      }
    } else if (ptrs.size === 2 && camMode === "orbit") {
      const a = Array.from(ptrs.values());
      const d = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y);
      if (lastD > 0) orbit.targetDist = Math.max(10, Math.min(180, orbit.targetDist - (d - lastD) * 0.2));
      lastD = d;
    }
  });
  const endP = (e) => ptrs.delete(e.pointerId);
  canvas.addEventListener("pointerup", endP);
  canvas.addEventListener("pointercancel", endP);
  canvas.addEventListener("wheel", (e) => {
    if (camMode === "orbit") orbit.targetDist = Math.max(10, Math.min(180, orbit.targetDist + e.deltaY * 0.05));
  }, { passive: true });

  let joyId = null, joyCx = 0, joyCy = 0;
  walkPad.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    walkPad.setPointerCapture(e.pointerId);
    joyId = e.pointerId;
    const r = walkPad.querySelector(".walk-ring").getBoundingClientRect();
    joyCx = r.left + r.width / 2; joyCy = r.top + r.height / 2;
  });
  walkPad.addEventListener("pointermove", (e) => {
    if (e.pointerId !== joyId) return;
    const dx = Math.max(-36, Math.min(36, e.clientX - joyCx));
    const dy = Math.max(-36, Math.min(36, e.clientY - joyCy));
    walker.joyX = dx / 36; walker.joyY = dy / 36;
    walkKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  });
  const resetJoy = (e) => {
    if (e.pointerId !== joyId) return;
    joyId = null; walker.joyX = 0; walker.joyY = 0;
    walkKnob.style.transform = "translate(-50%, -50%)";
  };
  walkPad.addEventListener("pointerup", resetJoy);
  walkPad.addEventListener("pointercancel", resetJoy);

  window.addEventListener("resize", () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    composer.setSize(window.innerWidth, window.innerHeight);
  });

  window.__ICE_AGE = {
    enter: () => { btnEnter.click(); btnSkip.click(); },
    setQuality: (q) => applyQuality(q),
    setShot: (name) => {
      infoCard.classList.add("hidden");
      settingsModal.classList.add("hidden");
      toggleStreets(false);
      if (name === "wide") {
        window.__hidePinsForHero = true;
        setMode("orbit");
        orbit.tx = orbit.targetTx = heroOrigin.x + 8;
        orbit.tz = orbit.targetTz = heroOrigin.z - 14;
        orbit.az = orbit.targetAz = -0.95;
        orbit.pol = orbit.targetPol = 1.26;
        orbit.dist = orbit.targetDist = 48;
      } else if (name === "ground_herd") {
        setMode("walk");
        const hm = faunaSys.heroMammoth;
        window.__hidePinsForHero = false;
        walker.x = hm.x + Math.sin(hm.dir + 0.25) * 16.5;
        walker.z = hm.z + Math.cos(hm.dir + 0.25) * 16.5;
        walker.yaw = Math.atan2(hm.x - walker.x, hm.z - walker.z);
        walker.pitch = 0.05;
      } else if (name === "mammoth_closeup") {
        setMode("mammoth");
      } else if (name === "river") {
        setMode("orbit");
        const rp = demMeta.river_pts[3];
        const rx = (rp.u - 0.5) * WORLD_SPAN, rz = (rp.v - 0.5) * WORLD_SPAN;
        orbit.tx = orbit.targetTx = rx;
        orbit.tz = orbit.targetTz = rz;
        orbit.az = orbit.targetAz = -0.65;
        orbit.pol = orbit.targetPol = 1.16;
        orbit.dist = orbit.targetDist = 34;
      } else if (name === "sky") {
        setMode("walk");
        walker.x = heroOrigin.x + 2; walker.z = heroOrigin.z + 10;
        walker.yaw = -2.25; walker.pitch = 0.28;
      } else if (name === "info") {
        window.__hidePinsForHero = false;
        setMode("orbit");
        toggleStreets(true);
        openInfo(INFO_POINTS[1]);
      } else if (name === "quality") {
        setMode("orbit");
        settingsModal.classList.remove("hidden");
      }
    },
  };
}

const clock = new THREE.Clock();
const proj = new THREE.Vector3();
let fpsFrames = 0, fpsLast = performance.now();

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;

  fpsFrames++;
  const now = performance.now();
  if (now - fpsLast >= 600) {
    fpsBadge.textContent = `${Math.round((fpsFrames * 1000) / (now - fpsLast))} FPS`;
    fpsFrames = 0; fpsLast = now;
  }

  skySys.mat.uniforms.uTime.value = elapsed;
  waterMat.uniforms.uTime.value = elapsed;
  gradePass.uniforms.uTime.value = elapsed;
  vegSys.update(elapsed);
  faunaSys.update(elapsed, dt);

  if (!started) {
    const a = -0.9 + elapsed * 0.06;
    camera.position.set(heroOrigin.x + Math.sin(a) * 42, heroOrigin.y + 14, heroOrigin.z + Math.cos(a) * 42);
    camera.lookAt(heroOrigin.x + 6, heroOrigin.y + 3, heroOrigin.z - 8);
  } else if (camMode === "intro") {
    introTime += dt;
    const t = Math.min(1, introTime / INTRO_DURATION);
    const s = t * t * (3 - 2 * t);
    const cx = heroOrigin.x + THREE.MathUtils.lerp(-95, -24, s);
    const cz = heroOrigin.z + THREE.MathUtils.lerp(115, 22, s);
    const cy = getHeightAt(cx, cz) + THREE.MathUtils.lerp(62, 11, s);
    camera.position.set(cx, cy, cz);
    camera.lookAt(heroOrigin.x + 4, heroOrigin.y + 3.2, heroOrigin.z - 6);
    if (t < 0.35) cinemaCaption.textContent = "18,000 Years Ago — Sea Level 400 Feet Lower";
    else if (t < 0.72) cinemaCaption.textContent = "Columbian Mammoths Along Braided Coyote Creek";
    else cinemaCaption.textContent = "Approaching Future Cypress, CA (90630)";
    if (introTime >= INTRO_DURATION) {
      modeDock.classList.remove("hidden");
      setMode("orbit");
    }
  } else if (camMode === "walk") {
    const speed = 7.5;
    const sinY = Math.sin(walker.yaw), cosY = Math.cos(walker.yaw);
    walker.x += (sinY * -walker.joyY + cosY * walker.joyX) * speed * dt;
    walker.z += (cosY * -walker.joyY - sinY * walker.joyX) * speed * dt;
    const gy = getHeightAt(walker.x, walker.z);
    camera.position.set(walker.x, gy + 1.85, walker.z);
    camera.lookAt(
      walker.x + Math.sin(walker.yaw) * Math.cos(walker.pitch) * 20,
      gy + 1.85 + Math.sin(walker.pitch) * 20,
      walker.z + Math.cos(walker.yaw) * Math.cos(walker.pitch) * 20
    );
  } else if (camMode === "mammoth") {
    // Nature-documentary 3/4 FRONT hero portrait at eye-level / slightly below, showcasing domed head & spiral tusks!
    const hm = faunaSys.heroMammoth;
    const mx = hm.x, mz = hm.z, my = getHeightAt(mx, mz);
    const ang = hm.dir + 0.52;
    camera.position.set(mx + Math.sin(ang) * 12.6, my + 2.10, mz + Math.cos(ang) * 12.6);
    camera.lookAt(mx + Math.sin(hm.dir) * 1.5, my + 2.45, mz + Math.cos(hm.dir) * 1.5);
  } else {
    const e = Math.min(1, dt * 5.0);
    orbit.az += (orbit.targetAz - orbit.az) * e;
    orbit.pol += (orbit.targetPol - orbit.pol) * e;
    orbit.dist += (orbit.targetDist - orbit.dist) * e;
    orbit.tx += (orbit.targetTx - orbit.tx) * e;
    orbit.tz += (orbit.targetTz - orbit.tz) * e;
    const cx = orbit.tx + orbit.dist * Math.sin(orbit.pol) * Math.sin(orbit.az);
    const cz = orbit.tz + orbit.dist * Math.sin(orbit.pol) * Math.cos(orbit.az);
    const cy = Math.max(getHeightAt(cx, cz) + 2.0, heroOrigin.y + orbit.dist * Math.cos(orbit.pol) + 2.5);
    camera.position.set(cx, cy, cz);
    camera.lookAt(orbit.tx, getHeightAt(orbit.tx, orbit.tz) + 2.5, orbit.tz);
  }

  const showPins = started && camMode === "orbit" && !window.__hidePinsForHero;
  const w = window.innerWidth, h = window.innerHeight;
  for (const [id, obj] of Object.entries(hotspotEls)) {
    if (!showPins) { obj.el.style.opacity = "0"; obj.el.style.pointerEvents = "none"; continue; }
    proj.copy(obj.pos).project(camera);
    const sx = (proj.x * 0.5 + 0.5) * w, sy = (-proj.y * 0.5 + 0.5) * h;
    if (proj.z > 1 || sx < 84 || sx > w - 84 || sy < 74 || sy > h - 110) {
      obj.el.style.opacity = "0"; obj.el.style.pointerEvents = "none";
    } else {
      obj.el.style.opacity = "1"; obj.el.style.pointerEvents = "auto";
      obj.el.style.left = `${sx.toFixed(1)}px`; obj.el.style.top = `${sy.toFixed(1)}px`;
    }
  }

  if (usePostFx) composer.render();
  else renderer.render(scene, camera);
}

boot();
