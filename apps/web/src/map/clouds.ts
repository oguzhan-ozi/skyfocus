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

function puffTexture(): THREE.Texture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  if (g) {
    // A soft lump made of overlapping blobs, so the edge is irregular rather than a disc.
    for (let k = 0; k < 14; k++) {
      const a = k * 2.4;
      const r = size * (0.16 + 0.1 * ((k * 7) % 5) * 0.25);
      const x = size / 2 + Math.cos(a) * size * 0.18 * ((k % 3) / 2);
      const y = size / 2 + Math.sin(a) * size * 0.14 * ((k % 4) / 3);
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, 'rgba(255,255,255,0.55)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, size, size);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export interface CloudField {
  object: THREE.Object3D;
  /** Re-places the clouds around the aircraft; `toCamera` is the unit vector aircraft → camera. */
  update(lat: number, lon: number, altM: number, toCamera: THREE.Vector3): void;
  /** CSS colour from `Lighting.cloudTint`. */
  tint(color: string): void;
  dispose(): void;
}

export function createClouds(): CloudField {
  const geo = new THREE.PlaneGeometry(1, 1);
  const mat = new THREE.MeshBasicMaterial({
    map: puffTexture(),
    transparent: true,
    depthWrite: false,
    fog: false,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, MAX_CLOUDS * PUFFS);
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const shade = new THREE.Color();
  for (let n = 0; n < MAX_CLOUDS * PUFFS; n++) {
    // Undersides of a cumulus are greyer than the tops.
    const p = n % PUFFS;
    mesh.setColorAt(n, shade.setScalar(p < 4 ? 0.8 : 0.97 + 0.03 * (p % 2)));
  }
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const forward = new THREE.Vector3(0, 0, 1);

  return {
    object: mesh,
    update(lat, lon, altM, toCamera) {
      // Same orientation for every puff (facing the camera), like a sprite.
      q.setFromUnitVectors(forward, toCamera);
      const mPerDegLon = M_PER_DEG * Math.cos((lat * Math.PI) / 180);
      const j0 = Math.floor(lat / CELL_DEG);
      const r = Math.ceil(RADIUS_M / CELL_M);
      let n = 0;
      for (let j = j0 - r; j <= j0 + r && n < MAX_CLOUDS * PUFFS; j++) {
        const i0 = Math.floor(lon / lonStep(j));
        for (let i = i0 - r; i <= i0 + r && n < MAX_CLOUDS * PUFFS; i++) {
          const c = cloudAt(i, j);
          if (!c) continue;
          const dx = (c.lon - lon) * mPerDegLon;
          const dn = (c.lat - lat) * M_PER_DEG;
          const d = Math.hypot(dx, dn);
          if (d > RADIUS_M) continue;
          // Shrink towards the edge of the field instead of popping in.
          const fade = Math.min(1, (RADIUS_M - d) / (RADIUS_M * 0.25));
          for (let p = 0; p < PUFFS; p++) {
            const a = cellRandom(i, j, 10 + p) * Math.PI * 2;
            const spread = c.sizeM * 0.45 * cellRandom(i, j, 20 + p);
            const lift = p < 4 ? 0 : c.sizeM * (0.15 + 0.35 * cellRandom(i, j, 30 + p));
            const s = c.sizeM * (0.55 + 0.45 * cellRandom(i, j, 40 + p)) * fade;
            pos.set(dx + Math.cos(a) * spread, c.baseM + lift - altM, -(dn + Math.sin(a) * spread));
            m.compose(pos, q, scl.set(s * 1.6, s, 1));
            mesh.setMatrixAt(n++, m);
          }
        }
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
    },
    tint(color) {
      mat.color.set(color);
    },
    dispose() {
      geo.dispose();
      mat.map?.dispose();
      mat.dispose();
    },
  };
}
