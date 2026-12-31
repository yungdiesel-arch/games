import * as THREE from "../lib/three.module.min.js";

export function createAtmosphereSky(scene, sunDir) {
  const skyGeo = new THREE.SphereGeometry(2800, 48, 32);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uSunDir: { value: sunDir.clone().normalize() },
      uTime: { value: 0 },
      uCloudQuality: { value: 1.0 },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDir;
      uniform float uTime;
      uniform float uCloudQuality;
      varying vec3 vWorldDir;

      float hash(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }
      float fbm(vec2 p) {
        float v = 0.0, a = 0.52;
        mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
        for (int i = 0; i < 5; i++) {
          v += a * noise(p);
          p = rot * p * 2.05 + vec2(11.3, 7.7);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        vec3 sDir = normalize(uSunDir);
        float elev = max(dir.y, 0.0);
        float cosTheta = max(dot(dir, sDir), 0.0);

        // Rich National Geographic Golden-Hour Rayleigh + Mie Atmosphere
        vec3 zenithCol  = vec3(0.10, 0.28, 0.58);
        vec3 midSkyCol  = vec3(0.32, 0.54, 0.78);
        vec3 horizonCol = vec3(0.95, 0.68, 0.42);
        vec3 sky = mix(horizonCol, midSkyCol, smoothstep(0.0, 0.24, elev));
        sky = mix(sky, zenithCol, smoothstep(0.18, 0.72, elev));

        // Subtle warm golden-hour solar halo + crisp sun disc
        float mie = pow(cosTheta, 10.0) * 0.45 + pow(cosTheta, 72.0) * 0.85;
        float sunDisc = smoothstep(0.9990, 0.9997, cosTheta) * 3.8;
        sky += vec3(1.0, 0.80, 0.48) * mie + vec3(1.0, 0.96, 0.86) * sunDisc;

        // Sculpted Volumetric-Style Cumulus Cloud Deck with sunlit tops & shaded lavender-slate bottoms
        if (dir.y > 0.015) {
          vec2 cloudUV = dir.xz / (dir.y + 0.16) * 1.15;
          vec2 drift = vec2(uTime * 0.008, uTime * 0.003);
          float baseN = fbm(cloudUV + drift);
          float detail = uCloudQuality > 0.7 ? fbm(cloudUV * 2.5 - drift * 1.6) : 0.5;
          float c = smoothstep(0.34, 0.64, baseN * 0.72 + detail * 0.28);

          // Offset sample toward sun for self-shadowing (gives real 3D puffy cloud volume!)
          vec2 sunOff = sDir.xz * 0.12;
          float shadowN = fbm(cloudUV + sunOff + drift);
          float selfLit = clamp(1.0 - smoothstep(0.40, 0.78, shadowN) * 0.75, 0.18, 1.0);

          float silver = pow(cosTheta, 6.0) * 0.85;
          vec3 cloudShadow = vec3(0.22, 0.28, 0.44);
          vec3 cloudSun    = vec3(1.00, 0.90, 0.74);
          vec3 cloudCol = mix(cloudShadow, cloudSun, selfLit);
          cloudCol += vec3(1.0, 0.82, 0.52) * silver * (1.0 - c * 0.35);

          float horizonFade = smoothstep(0.015, 0.16, dir.y);
          sky = mix(sky, cloudCol, c * horizonFade * 0.92);
        }

        // Below horizon warm valley haze
        if (dir.y < 0.0) {
          sky = mix(horizonCol * 0.88, vec3(0.32, 0.28, 0.22), clamp(-dir.y * 4.5, 0.0, 1.0));
        }

        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(skyGeo, skyMat);
  scene.add(mesh);
  return { mesh, mat: skyMat };
}
