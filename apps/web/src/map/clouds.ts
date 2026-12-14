import * as THREE from 'three';

/**
 * Procedural, world-locked cumulus field around the aircraft. Each 3 km grid cell decides from a
 * hash of its coordinates whether it holds a cloud, so the same place always has the same sky and
 * clouds do not move as the aircraft flies through them. Coverage varies over 60 km "weather" cells.
 * Rendered in the aircraft-centred local frame (metres; +X east, +Y up, −Z north).
 */
const CELL_M = 3000;
const WEATHER_CELL_M = 60_000;
const RADIUS_M = 30_000;
const PUFFS = 10;
const MAX_CLOUDS = 400;
const MAX_INSTANCES = MAX_CLOUDS * PUFFS;
const M_PER_DEG = 111_320;

/** 32-bit integer hash → [0, 1). */
export function cellRandom(i: number, j: number, salt: number): number {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(salt, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export interface CloudSpec {
  lat: number;
  lon: number;
  baseM: number;
  sizeM: number;
}

const CELL_DEG = CELL_M / M_PER_DEG;
/** Rows are latitude bands; each row has its own longitude step so cells stay ~3 km square. */
const lonStep = (j: number) =>
  CELL_DEG / Math.max(0.05, Math.cos(((j + 0.5) * CELL_DEG * Math.PI) / 180));

/** The cloud in grid cell (row j, column i), or null for clear sky. Pure, so it is unit-tested. */
export function cloudAt(i: number, j: number): CloudSpec | null {
  const wi = Math.floor((i * CELL_M) / WEATHER_CELL_M);
  const wj = Math.floor((j * CELL_M) / WEATHER_CELL_M);
  const coverage = 0.05 + 0.6 * cellRandom(wi, wj, 7) ** 1.5;
  if (cellRandom(i, j, 1) > coverage) return null;
  return {
    lat: (j + 0.15 + 0.7 * cellRandom(i, j, 3)) * CELL_DEG,
    lon: (i + 0.15 + 0.7 * cellRandom(i, j, 2)) * lonStep(j),
    baseM: 1200 + 1300 * cellRandom(wi, wj, 4) + 300 * cellRandom(i, j, 5),
    sizeM: 600 + 1200 * cellRandom(i, j, 6),
  };
}

/**
 * Multi-lobed procedural cumulus puff texture (256×256) with soft wispy edges and denser core
 * so billboards look like billowing vapour rather than uniform discs.
 */
function puffTexture(): THREE.Texture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  if (g) {
    // Broad soft core
    const core = g.createRadialGradient(
      size * 0.5,
      size * 0.52,
      size * 0.04,
      size * 0.5,
      size * 0.5,
      size * 0.42,
    );
    core.addColorStop(0, 'rgba(255,255,255,0.68)');
    core.addColorStop(0.55, 'rgba(255,255,255,0.28)');
    core.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = core;
    g.fillRect(0, 0, size, size);

    // 22 irregular billow lobes around the perimeter
    for (let k = 0; k < 22; k++) {
      const a = k * 2.39996; // golden angle avoids radial symmetry
      const ring = 0.08 + (0.22 * ((k * 7) % 11)) / 10;
      const r = size * (0.11 + 0.12 * (((k * 5 + 3) % 7) / 6));
      const x = size * 0.5 + Math.cos(a) * size * ring;
      const y = size * 0.5 + Math.sin(a) * size * ring * 0.85;
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, 'rgba(255,255,255,0.42)');
      grad.addColorStop(0.5, 'rgba(255,255,255,0.16)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, size, size);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

interface CachedPuff {
  cloudLat: number;
  cloudLon: number;
  offsetX: number;
  offsetN: number;
  altM: number;
  sizeM: number;
  roll: number;
  /** 0 = cloud underside, 1 = cloud crown. */
  liftFrac: number;
}

export interface CloudLight {
  lit: string;
  shadow: string;
  sunColor: string;
  fogColor: string;
  sunDir: THREE.Vector3;
  dusk: number;
}

export interface CloudField {
  object: THREE.Object3D;
  /** Re-places the clouds around the aircraft; `toCamera` is the unit vector aircraft → camera. */
  update(lat: number, lon: number, altM: number, toCamera: THREE.Vector3, camDistM: number): void;
  /** Updates cloud lighting from the current sun/sky state. */
  setLight(light: CloudLight): void;
  dispose(): void;
}

export function createClouds(): CloudField {
  const baseGeo = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = baseGeo.index;
  const basePos = baseGeo.getAttribute('position');
  const baseUv = baseGeo.getAttribute('uv');
  if (basePos) geo.setAttribute('position', basePos);
  if (baseUv) geo.setAttribute('uv', baseUv);
  baseGeo.dispose();

  const centers = new Float32Array(MAX_INSTANCES * 3);
  const scaleFade = new Float32Array(MAX_INSTANCES * 3);
  const style = new Float32Array(MAX_INSTANCES * 2);

  const centerAttr = new THREE.InstancedBufferAttribute(centers, 3);
  centerAttr.setUsage(THREE.DynamicDrawUsage);
  const scaleFadeAttr = new THREE.InstancedBufferAttribute(scaleFade, 3);
  scaleFadeAttr.setUsage(THREE.DynamicDrawUsage);
  const styleAttr = new THREE.InstancedBufferAttribute(style, 2);
  styleAttr.setUsage(THREE.DynamicDrawUsage);

  geo.setAttribute('aCenter', centerAttr);
  geo.setAttribute('aScaleFade', scaleFadeAttr);
  geo.setAttribute('aStyle', styleAttr);
  geo.instanceCount = 0;

  const map = puffTexture();
  const uniforms = {
    uMap: { value: map },
    uCamRight: { value: new THREE.Vector3(1, 0, 0) },
    uCamUp: { value: new THREE.Vector3(0, 1, 0) },
    uCamPos: { value: new THREE.Vector3(0, 100, 100) },
    uSunDir: { value: new THREE.Vector3(0.4, 0.8, 0.2).normalize() },
    uLitColor: { value: new THREE.Color('#ffffff') },
    uShadowColor: { value: new THREE.Color('#9ab0cc') },
    uSunColor: { value: new THREE.Color('#fff5e4') },
    uFogColor: { value: new THREE.Color('#e8f0ff') },
    uDusk: { value: 0 },
  };

  // Single draw call volumetric-style cloud shader:
  // - GPU billboarding with per-puff random 2D roll (eliminates tiled stamp repetition)
  // - Sun-directional top/side shading + warm forward-scattering silver lining at sunset
  // - Soft near-camera dissolution when flying through clouds + smooth horizon fog blend
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute vec3 aCenter;
      attribute vec3 aScaleFade;
      attribute vec2 aStyle;
      uniform vec3 uCamRight;
      uniform vec3 uCamUp;
      uniform vec3 uCamPos;
      uniform vec3 uSunDir;
      varying vec2 vUv;
      varying vec2 vLocal;
      varying float vFade;
      varying float vLift;
      varying float vSunFacing;
      varying float vForwardScatter;
      varying float vFog;
      void main() {
        vUv = uv;
        vLocal = position.xy; // -0.5 .. +0.5
        float roll = aStyle.x;
        float c = cos(roll);
        float s = sin(roll);
        vec2 rot = vec2(position.x * c - position.y * s, position.x * s + position.y * c);
        vec3 worldPos = aCenter + uCamRight * (rot.x * aScaleFade.x) + uCamUp * (rot.y * aScaleFade.y);
        vec3 fromCam = worldPos - uCamPos;
        float distCam = length(fromCam);
        // Soft dissolve when the camera flies right through a puff (no hard clipping/popping)
        float nearFade = smoothstep(55.0, 380.0, distCam);
        vFade = aScaleFade.z * nearFade;
        vLift = aStyle.y;
        // Project sun direction onto the billboard plane for directional sunlit vs shaded sides
        vec2 sunPlane = vec2(dot(uSunDir, uCamRight), dot(uSunDir, uCamUp));
        vSunFacing = dot(rot, sunPlane) * 1.4;
        // Forward scattering (silver lining / sunset rim) when looking towards the sun
        vec3 viewDir = fromCam / max(1.0, distCam);
        vForwardScatter = pow(max(0.0, dot(viewDir, uSunDir)), 4.0);
        // Atmospheric distance fog into horizon colour
        float horizDist = length(aCenter.xz);
        vFog = smoothstep(17000.0, 29500.0, horizDist);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(worldPos, 1.0);
      }`,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform vec3 uLitColor;
      uniform vec3 uShadowColor;
      uniform vec3 uSunColor;
      uniform vec3 uFogColor;
      uniform float uDusk;
      varying vec2 vUv;
      varying vec2 vLocal;
      varying float vFade;
      varying float vLift;
      varying float vSunFacing;
      varying float vForwardScatter;
      varying float vFog;
      void main() {
        float texA = texture2D(uMap, vUv).a;
        float alpha = texA * vFade * 0.92;
        if (alpha < 0.004) discard;
        // Combine cloud height (crown vs underside), puff vertical gradient, and sun side
        float shade = clamp(0.28 + 0.52 * vLift + vLocal.y * 0.32 + vSunFacing * 0.35, 0.0, 1.0);
        vec3 col = mix(uShadowColor, uLitColor, shade);
        // Silver-lining / warm rim glow strongest on thinner cloud edges looking toward the sun
        float rim = (1.0 - texA * 0.65) * vForwardScatter * (0.28 + 0.55 * uDusk);
        col += uSunColor * rim;
        // Blend softly into the horizon fog so distant clouds melt into the sky
        col = mix(col, uFogColor, vFog * 0.72);
        gl_FragColor = vec4(col, alpha);
        #include <colorspace_fragment>
      }`,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;

  const worldUp = new THREE.Vector3(0, 1, 0);
  const altUp = new THREE.Vector3(0, 0, -1);
  const camRight = new THREE.Vector3();
  const camUp = new THREE.Vector3();

  // Grid cell cache: only rescan the 21×21 weather grid when the aircraft enters a new 3 km cell.
  let cachedI0 = NaN;
  let cachedJ0 = NaN;
  let cachedPuffs: CachedPuff[] = [];

  function rebuildCellCache(i0: number, j0: number) {
    cachedI0 = i0;
    cachedJ0 = j0;
    const puffs: CachedPuff[] = [];
    const r = Math.ceil(RADIUS_M / CELL_M) + 1;
    for (let j = j0 - r; j <= j0 + r && puffs.length < MAX_INSTANCES; j++) {
      const ci0 = Math.floor((i0 * lonStep(j0)) / lonStep(j));
      for (let i = ci0 - r; i <= ci0 + r && puffs.length < MAX_INSTANCES; i++) {
        const c = cloudAt(i, j);
        if (!c) continue;
        for (let p = 0; p < PUFFS && puffs.length < MAX_INSTANCES; p++) {
          const a = cellRandom(i, j, 10 + p) * Math.PI * 2;
          const spread = c.sizeM * 0.45 * cellRandom(i, j, 20 + p);
          const isCrown = p >= 4;
          const liftRand = cellRandom(i, j, 30 + p);
          const lift = isCrown ? c.sizeM * (0.15 + 0.35 * liftRand) : 0;
          const sizeM = c.sizeM * (0.55 + 0.45 * cellRandom(i, j, 40 + p));
          const roll = cellRandom(i, j, 50 + p) * Math.PI * 2;
          const liftFrac = isCrown ? 0.55 + 0.45 * liftRand : 0.12 + 0.18 * (p / 4);
          puffs.push({
            cloudLat: c.lat,
            cloudLon: c.lon,
            offsetX: Math.cos(a) * spread,
            offsetN: Math.sin(a) * spread,
            altM: c.baseM + lift,
            sizeM,
            roll,
            liftFrac,
          });
        }
      }
    }
    cachedPuffs = puffs;
  }

  return {
    object: mesh,
    update(lat, lon, altM, toCamera, camDistM) {
      const upRef = Math.abs(toCamera.y) > 0.98 ? altUp : worldUp;
      camRight.crossVectors(upRef, toCamera).normalize();
      camUp.crossVectors(toCamera, camRight).normalize();
      uniforms.uCamRight.value.copy(camRight);
      uniforms.uCamUp.value.copy(camUp);
      uniforms.uCamPos.value.copy(toCamera).multiplyScalar(camDistM);

      const j0 = Math.floor(lat / CELL_DEG);
      const i0 = Math.floor(lon / lonStep(j0));
      if (i0 !== cachedI0 || j0 !== cachedJ0) rebuildCellCache(i0, j0);

      const mPerDegLon = M_PER_DEG * Math.cos((lat * Math.PI) / 180);
      let n = 0;
      for (let idx = 0; idx < cachedPuffs.length && n < MAX_INSTANCES; idx++) {
        const pf = cachedPuffs[idx];
        if (!pf) continue;
        const dx = (pf.cloudLon - lon) * mPerDegLon;
        const dn = (pf.cloudLat - lat) * M_PER_DEG;
        const d = Math.hypot(dx, dn);
        if (d > RADIUS_M) continue;
        const fade = Math.min(1, (RADIUS_M - d) / (RADIUS_M * 0.25));
        const i3 = n * 3;
        centers[i3] = dx + pf.offsetX;
        centers[i3 + 1] = pf.altM - altM;
        centers[i3 + 2] = -(dn + pf.offsetN);

        const s = pf.sizeM * (0.65 + 0.35 * fade);
        scaleFade[i3] = s * 1.6;
        scaleFade[i3 + 1] = s;
        scaleFade[i3 + 2] = fade;

        const i2 = n * 2;
        style[i2] = pf.roll;
        style[i2 + 1] = pf.liftFrac;
        n++;
      }
      geo.instanceCount = n;
      centerAttr.needsUpdate = true;
      scaleFadeAttr.needsUpdate = true;
      styleAttr.needsUpdate = true;
    },
    setLight(light) {
      uniforms.uLitColor.value.set(light.lit);
      uniforms.uShadowColor.value.set(light.shadow);
      uniforms.uSunColor.value.set(light.sunColor);
      uniforms.uFogColor.value.set(light.fogColor);
      uniforms.uSunDir.value.copy(light.sunDir);
      uniforms.uDusk.value = light.dusk;
    },
    dispose() {
      geo.dispose();
      map.dispose();
      mat.dispose();
    },
  };
}
