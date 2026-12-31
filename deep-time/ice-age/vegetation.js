import * as THREE from "../lib/three.module.min.js";

function enableShadows(root) {
  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
      if (o.material) {
        if (o.material.map) o.material.alphaTest = o.material.transparent ? 0.35 : 0.0;
        o.material.side = THREE.DoubleSide;
      }
    }
  });
}

export async function createIceAgeVegetation(scene, loader, getHeightAt, getRiverAt, heroOrigin, sunDir, maxGrass = 60000) {
  let seed = 1337;
  const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

  // 1) Load ALL 5 Real Photo-Scanned Poly Haven CC0 3D Nature Models!
  const [tree1, tree2, shrubGltf, grassGltf, boulderGltf] = await Promise.all([
    loader.loadAsync("./assets/models/tree_small_02.glb"),
    loader.loadAsync("./assets/models/island_tree_01.glb"),
    loader.loadAsync("./assets/models/shrub_01.glb"),
    loader.loadAsync("./assets/models/grass_medium_01.glb"),
    loader.loadAsync("./assets/models/boulder_01.glb"),
  ]);

  const propsGroup = new THREE.Group();

  // Place 24 real photo-scanned oaks/willows along Coyote Creek & foothills
  let placedTrees = 0;
  for (let i = 0; i < 200 && placedTrees < 24; i++) {
    const r = 20 + rand() * 135;
    const th = rand() * Math.PI * 2;
    const wx = heroOrigin.x + Math.cos(th) * r;
    const wz = heroOrigin.z + Math.sin(th) * r;
    const riv = getRiverAt(wx, wz);
    if (riv > 0.42) continue;
    if (riv < 0.08 && rand() > 0.35) continue;
    const wy = getHeightAt(wx, wz);
    if (wy < -2) continue;

    const src = (placedTrees % 2 === 0 ? tree1.scene : tree2.scene).clone(true);
    enableShadows(src);
    const sc = (placedTrees % 2 === 0 ? 1.35 : 0.95) * (0.85 + rand() * 0.55);
    src.scale.setScalar(sc);
    src.position.set(wx, wy - 0.15, wz);
    src.rotation.y = rand() * Math.PI * 2;
    propsGroup.add(src);
    placedTrees++;
  }

  // Place 34 real photo-scanned coastal sage shrubs (shrub_01.glb)
  for (let i = 0; i < 34; i++) {
    const r = 10 + rand() * 95;
    const th = rand() * Math.PI * 2;
    const wx = heroOrigin.x + Math.cos(th) * r;
    const wz = heroOrigin.z + Math.sin(th) * r;
    if (getRiverAt(wx, wz) > 0.35) continue;
    const wy = getHeightAt(wx, wz);
    const sh = shrubGltf.scene.clone(true);
    enableShadows(sh);
    sh.scale.setScalar(1.1 + rand() * 0.9);
    sh.position.set(wx, wy - 0.08, wz);
    sh.rotation.y = rand() * Math.PI * 2;
    propsGroup.add(sh);
  }

  // Place 22 real photo-scanned river boulders (boulder_01.glb)
  for (let i = 0; i < 22; i++) {
    const r = 12 + rand() * 85;
    const th = rand() * Math.PI * 2;
    const wx = heroOrigin.x + Math.cos(th) * r;
    const wz = heroOrigin.z + Math.sin(th) * r;
    const wy = getHeightAt(wx, wz);
    const b = boulderGltf.scene.clone(true);
    enableShadows(b);
    b.scale.setScalar(0.55 + rand() * 0.95);
    b.position.set(wx, wy - 0.25, wz);
    b.rotation.set(rand() * 0.3, rand() * Math.PI * 2, rand() * 0.3);
    propsGroup.add(b);
  }

  // Place 45 real photo-scanned 3D grass clumps (grass_medium_01.glb) around the hero foreground & mammoth herd!
  for (let i = 0; i < 45; i++) {
    const r = 2 + Math.pow(rand(), 0.7) * 34;
    const th = rand() * Math.PI * 2;
    const wx = heroOrigin.x + 4 + Math.cos(th) * r;
    const wz = heroOrigin.z - 8 + Math.sin(th) * r;
    if (getRiverAt(wx, wz) > 0.32) continue;
    const wy = getHeightAt(wx, wz);
    const gc = grassGltf.scene.clone(true);
    enableShadows(gc);
    gc.scale.setScalar(1.5 + rand() * 1.1);
    gc.position.set(wx, wy - 0.05, wz);
    gc.rotation.y = rand() * Math.PI * 2;
    propsGroup.add(gc);
  }

  scene.add(propsGroup);

  // 2) Dense GPU-Instanced Tapered Golden-Olive Steppe Grass Meadow (60,000 blades, natural curved tufts, wind sway + distance fade!)
  const bladeGeo = new THREE.PlaneGeometry(0.065, 0.85, 1, 5);
  bladeGeo.translate(0, 0.425, 0);
  const pos = bladeGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const t = pos.getY(i) / 0.85;
    pos.setX(i, pos.getX(i) * Math.pow(1.0 - t, 1.35)); // Sharp natural taper!
    pos.setZ(i, t * t * 0.28);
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

  let placed = 0, tries = 0;
  while (placed < maxGrass && tries < maxGrass * 3) {
    tries++;
    const r = Math.pow(rand(), 0.72) * 140;
    const theta = rand() * Math.PI * 2;
    const wx = heroOrigin.x + Math.cos(theta) * r;
    const wz = heroOrigin.z + Math.sin(theta) * r;
    if (getRiverAt(wx, wz) > 0.28) continue;
    const wy = getHeightAt(wx, wz);
    if (wy < -5) continue;
    offsets[placed * 3]     = wx;
    offsets[placed * 3 + 1] = wy - 0.04;
    offsets[placed * 3 + 2] = wz;
    scales[placed] = 0.35 + rand() * 0.95;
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
      varying float vDistFade;

      void main() {
        vH = uv.y;
        vTint = aTint;
        float dist = length(cameraPosition - aOffset);
        vDistFade = smoothstep(145.0, 55.0, dist);
        vec3 p = position * vec3(1.0, aScale * max(0.01, vDistFade), 1.0);
        float c = cos(aAngle), s = sin(aAngle);
        p = vec3(p.x * c - p.z * s, p.y, p.x * s + p.z * c);

        float gust = sin(uTime * 1.8 + aOffset.x * 0.14 + aOffset.z * 0.11) * 0.26
                   + sin(uTime * 3.4 + aOffset.x * 0.35) * 0.09;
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
      varying float vDistFade;

      void main() {
        if (vDistFade < 0.04) discard;
        // Rich photo-matched California golden-olive steppe meadow palette
        vec3 rootCol = vec3(0.09, 0.11, 0.04);
        vec3 midCol  = mix(vec3(0.22, 0.27, 0.09), vec3(0.38, 0.31, 0.11), vTint);
        vec3 tipCol  = mix(vec3(0.56, 0.46, 0.19), vec3(0.76, 0.60, 0.26), vTint);
        vec3 col = mix(rootCol, midCol, smoothstep(0.0, 0.52, vH));
        col = mix(col, tipCol, smoothstep(0.50, 1.0, vH));

        vec3 viewDir = normalize(vWorldPos - cameraPosition);
        float backLit = pow(max(dot(viewDir, normalize(uSunDir)), 0.0), 3.0);
        col += vec3(0.82, 0.58, 0.20) * backLit * vH * 0.45;

        float dist = length(cameraPosition - vWorldPos);
        float fog = smoothstep(40.0, 180.0, dist);
        col = mix(col, uFogCol, fog * 0.58);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const grassMesh = new THREE.Mesh(instGeo, grassMat);
  grassMesh.frustumCulled = false;
  scene.add(grassMesh);

  return {
    grassMesh,
    setDensity: (count) => { instGeo.instanceCount = Math.min(placed, count); },
    update: (t) => { grassMat.uniforms.uTime.value = t; },
  };
}
