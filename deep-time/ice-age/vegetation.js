import * as THREE from "../lib/three.module.min.js";

function createLeafCardTexture() {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 256;
  const ctx = c.getContext("2d");
  ctx.clearRect(0, 0, 256, 256);
  ctx.strokeStyle = "#4a3822";
  ctx.lineWidth = 6;
  ctx.beginPath(); ctx.moveTo(128, 250); ctx.quadraticCurveTo(122, 145, 134, 34); ctx.stroke();
  for (let i = 0; i < 42; i++) {
    const a = (i / 42) * Math.PI * 2 + (i % 3) * 0.28;
    const r = 24 + (i % 5) * 19;
    const x = 128 + Math.cos(a) * r * 0.92;
    const y = 122 + Math.sin(a) * r * 0.88;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a + 0.35);
    const g = 88 + (i % 4) * 18;
    ctx.fillStyle = `rgb(${46 + (i % 3) * 12}, ${g}, ${34 + (i % 3) * 7})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, 17, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createIceAgeVegetation(scene, getHeightAt, getRiverAt, heroOrigin, sunDir, maxGrass = 60000) {
  const bladeGeo = new THREE.PlaneGeometry(0.11, 1.05, 1, 5);
  bladeGeo.translate(0, 0.525, 0);
  const pos = bladeGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = y / 1.05;
    pos.setX(i, pos.getX(i) * (1.0 - t * 0.88));
    pos.setZ(i, t * t * 0.24);
  }
  bladeGeo.computeVertexNormals();

  const instGeo = new THREE.InstancedBufferGeometry();
  instGeo.index = bladeGeo.index;
  instGeo.attributes.position = bladeGeo.attributes.position;
  instGeo.attributes.normal = bladeGeo.attributes.normal;
  instGeo.attributes.uv = bladeGeo.attributes.uv;

  const offsets = new Float32Array(maxGrass * 3);
  const scales  = new Float32Array(maxGrass);
  const angles  = new Float32Array(maxGrass);
  const tints   = new Float32Array(maxGrass);

  let seed = 1337;
  const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

  let placed = 0, tries = 0;
  while (placed < maxGrass && tries < maxGrass * 3) {
    tries++;
    const r = Math.pow(rand(), 0.72) * 145;
    const theta = rand() * Math.PI * 2;
    const wx = heroOrigin.x + Math.cos(theta) * r;
    const wz = heroOrigin.z + Math.sin(theta) * r;
    if (getRiverAt(wx, wz) > 0.30) continue; // Keep open river water channel clear!
    const wy = getHeightAt(wx, wz);
    if (wy < -5) continue;
    offsets[placed * 3]     = wx;
    offsets[placed * 3 + 1] = wy - 0.04;
    offsets[placed * 3 + 2] = wz;
    scales[placed] = 0.45 + rand() * 0.85;
    angles[placed] = rand() * Math.PI * 2;
    tints[placed]  = rand();
    placed++;
  }

  instGeo.setAttribute("aOffset", new THREE.InstancedBufferAttribute(offsets, 3));
  instGeo.setAttribute("aScale",  new THREE.InstancedBufferAttribute(scales, 1));
  instGeo.setAttribute("aAngle",  new THREE.InstancedBufferAttribute(angles, 1));
  instGeo.setAttribute("aTint",   new THREE.InstancedBufferAttribute(tints, 1));
  instGeo.instanceCount = placed;

  const grassMat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: sunDir.clone().normalize() },
      uFogCol: { value: new THREE.Color("#c89e6e") },
    },
    vertexShader: `
      attribute vec3 aOffset;
      attribute float aScale;
      attribute float aAngle;
      attribute float aTint;
      uniform float uTime;
      varying float vH;
      varying float vTint;
      varying vec3 vWorldPos;

      void main() {
        vH = uv.y;
        vTint = aTint;
        vec3 p = position * vec3(1.0, aScale, 1.0);
        float c = cos(aAngle), s = sin(aAngle);
        p = vec3(p.x * c - p.z * s, p.y, p.x * s + p.z * c);

        // Travelling golden-hour breeze across the steppe
        float gust = sin(uTime * 1.9 + aOffset.x * 0.14 + aOffset.z * 0.11) * 0.30
                   + sin(uTime * 3.5 + aOffset.x * 0.35) * 0.10;
        p.x += gust * vH * vH * aScale;
        p.z += gust * 0.42 * vH * vH * aScale;

        vec4 wp = modelMatrix * vec4(p + aOffset, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDir;
      uniform vec3 uFogCol;
      varying float vH;
      varying float vTint;
      varying vec3 vWorldPos;

      void main() {
        // Rich California Ice Age steppe palette: deep olive roots -> warm sage mid -> golden sunlit tips
        vec3 rootCol = vec3(0.14, 0.17, 0.06);
        vec3 midCol  = mix(vec3(0.32, 0.36, 0.12), vec3(0.46, 0.38, 0.14), vTint);
        vec3 tipCol  = mix(vec3(0.68, 0.56, 0.24), vec3(0.84, 0.68, 0.32), vTint);
        vec3 col = mix(rootCol, midCol, smoothstep(0.0, 0.52, vH));
        col = mix(col, tipCol, smoothstep(0.48, 1.0, vH));

        vec3 viewDir = normalize(vWorldPos - cameraPosition);
        float backLit = pow(max(dot(viewDir, normalize(uSunDir)), 0.0), 3.0);
        col += vec3(0.85, 0.62, 0.22) * backLit * vH * 0.48;

        float dist = length(cameraPosition - vWorldPos);
        float fog = smoothstep(40.0, 195.0, dist);
        col = mix(col, uFogCol, fog * 0.62);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const grassMesh = new THREE.Mesh(instGeo, grassMat);
  grassMesh.frustumCulled = false;
  scene.add(grassMesh);

  // Organic Multi-Branch Coastal Live Oaks & Riverside Willows
  const treeGroup = new THREE.Group();
  const barkMat = new THREE.MeshStandardMaterial({ color: 0x453526, roughness: 0.94 });
  const leafTex = createLeafCardTexture();
  const leafMat = new THREE.MeshStandardMaterial({
    map: leafTex,
    alphaTest: 0.32,
    side: THREE.DoubleSide,
    roughness: 0.80,
  });

  let treeCount = 0;
  for (let i = 0; i < 240 && treeCount < 48; i++) {
    const r = 18 + rand() * 145;
    const th = rand() * Math.PI * 2;
    const wx = heroOrigin.x + Math.cos(th) * r;
    const wz = heroOrigin.z + Math.sin(th) * r;
    const riv = getRiverAt(wx, wz);
    if (riv > 0.42) continue;
    if (riv < 0.08 && rand() > 0.32) continue;

    const wy = getHeightAt(wx, wz);
    if (wy < -2) continue;
    const t = new THREE.Group();
    t.position.set(wx, wy, wz);
    const sc = 0.85 + rand() * 0.85;
    t.scale.setScalar(sc);
    t.rotation.y = rand() * Math.PI * 2;

    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.46, 3.6, 8), barkMat);
    trunk.position.y = 1.75; trunk.castShadow = true; trunk.receiveShadow = true;
    t.add(trunk);

    for (let b = 0; b < 4; b++) {
      const ba = (b / 4) * Math.PI * 2 + 0.3;
      const br = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.19, 2.5, 6), barkMat);
      br.position.set(Math.cos(ba) * 0.85, 3.7, Math.sin(ba) * 0.85);
      br.rotation.z = -Math.cos(ba) * 0.52;
      br.rotation.x = Math.sin(ba) * 0.52;
      br.castShadow = true;
      t.add(br);

      for (let c = 0; c < 3; c++) {
        const card = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2), leafMat);
        card.position.set(Math.cos(ba) * 1.45, 4.75 + (c % 2) * 0.6, Math.sin(ba) * 1.45);
        card.rotation.y = (c / 3) * Math.PI;
        card.castShadow = true;
        t.add(card);
      }
    }
    treeGroup.add(t);
    treeCount++;
  }
  scene.add(treeGroup);

  return {
    grassMesh,
    setDensity: (count) => { instGeo.instanceCount = Math.min(placed, count); },
    update: (t) => { grassMat.uniforms.uTime.value = t; },
  };
}
