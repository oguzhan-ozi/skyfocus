import type { AircraftId } from '@skyfocus/flight-core';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { findAnchors, type LightAnchors } from './navLights';

/**
 * Real airliner models (amvlab, CC BY 4.0, logo-free variants; public/models/LICENSE.txt).
 * The files are Y-up, metres, nose +X; they are only rotated and scaled to the type's length here.
 * shortcut: no turboprop model is available, so the ATR 72 borrows the A320 shape at its own size.
 */
const MODELS: Record<AircraftId, { file: string; lengthM: number }> = {
  ATR72: { file: 'a320.glb', lengthM: 27.2 },
  A320N: { file: 'a320.glb', lengthM: 37.6 },
  A321N: { file: 'a320.glb', lengthM: 44.5 },
  B738: { file: 'b737.glb', lengthM: 39.5 },
  B789: { file: 'b787.glb', lengthM: 62.8 },
};

export const modelLengthM = (id: AircraftId) => MODELS[id].lengthM;

const cache = new Map<string, Promise<THREE.Object3D>>();

/** Resolves to the aircraft in the same frame as `buildPlane` (nose −Z, up +Y, metres). */
export function loadPlaneModel(
  id: AircraftId,
): Promise<{ model: THREE.Object3D; anchors: LightAnchors }> {
  const { file, lengthM } = MODELS[id];
  let base = cache.get(file);
  if (!base) {
    base = new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/${file}`).then((g) => {
      g.scene.rotation.y = Math.PI / 2; // nose +X → −Z
      // Calibrate PBR materials across all models: B737/B787 ship with metalness 0 (flat plastic),
      // while A320 is 0.33. Raising floor metalness + anisotropy gives consistent painted-aluminium
      // sky reflections and crisp livery/window lines at oblique angles.
      g.scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        for (const m of [o.material].flat()) {
          if (m instanceof THREE.MeshStandardMaterial) {
            m.metalness = Math.max(m.metalness, 0.2);
            m.roughness = Math.min(Math.max(m.roughness, 0.2), 0.34);
            m.envMapIntensity = 1;
            if (m.map) m.map.anisotropy = 8;
          }
        }
      });
      return g.scene;
    });
    cache.set(file, base);
    base.catch(() => cache.delete(file));
  }
  return base.then((scene) => {
    const g = new THREE.Group().add(scene.clone());
    const len = new THREE.Box3().setFromObject(scene).getSize(new THREE.Vector3()).z;
    // A321 is a stretched A320: lengthen the fuselage, keep the span.
    const k = lengthM / len;
    if (id === 'A321N') g.scale.set(1, 1, k);
    else g.scale.setScalar(k);
    const holder = new THREE.Group().add(g);
    return { model: g, anchors: findAnchors(holder) };
  });
}

/**
 * Frees what a renderer holds of a model from `loadPlaneModel`. Clones share the cached geometry,
 * material and texture, and each renderer that draws them listens on them for 'dispose': without
 * this, every finished flight's renderer and map canvas stay reachable from the cache (D23).
 */
export function releaseModel(root: THREE.Object3D) {
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.geometry.dispose();
    for (const m of [o.material].flat()) {
      for (const v of Object.values(m) as unknown[]) if (v instanceof THREE.Texture) v.dispose();
      m.dispose();
    }
  });
}

// Fallback while the model loads (or when it cannot): procedural airliner, ~A320 proportions, metres.
// Axes: nose −Z, right wing +X, up +Y.
export function buildPlane(): THREE.Group {
  const white = new THREE.MeshStandardMaterial({
    color: 0xf4f6fa,
    metalness: 0.25,
    roughness: 0.45,
  });
  const grey = new THREE.MeshStandardMaterial({ color: 0x9aa3b2, metalness: 0.5, roughness: 0.4 });
  const accent = new THREE.MeshStandardMaterial({
    color: 0xffb547,
    metalness: 0.2,
    roughness: 0.5,
  });
  const g = new THREE.Group();

  const body = new THREE.Mesh(new THREE.CylinderGeometry(2, 2, 30, 20), white);
  body.rotation.x = Math.PI / 2;
  const nose = new THREE.Mesh(
    new THREE.SphereGeometry(2, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    white,
  );
  nose.rotation.x = -Math.PI / 2;
  nose.scale.set(1, 2, 1);
  nose.position.z = -15;
  const tailCone = new THREE.Mesh(new THREE.ConeGeometry(2, 8, 20), white);
  tailCone.rotation.x = Math.PI / 2;
  tailCone.position.set(0, 0.6, 19);

  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, 0);
  wingShape.lineTo(17, 5);
  wingShape.lineTo(17, 7);
  wingShape.lineTo(0, 7);
  wingShape.closePath();
  const wingGeo = new THREE.ExtrudeGeometry(wingShape, { depth: 0.4, bevelEnabled: false });
  wingGeo.rotateX(Math.PI / 2);
  const rightWing = new THREE.Mesh(wingGeo, white);
  rightWing.position.set(1.5, -0.8, -3);
  rightWing.rotation.z = (5 * Math.PI) / 180; // dihedral
  const leftWing = rightWing.clone();
  leftWing.scale.x = -1;
  leftWing.position.x = -1.5;
  leftWing.rotation.z = -rightWing.rotation.z;

  const stab = new THREE.Mesh(new THREE.BoxGeometry(12, 0.3, 3), white);
  stab.position.set(0, 0.8, 18.5);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.4, 6.5, 4.5), accent);
  fin.position.set(0, 4.5, 18);
  fin.rotation.x = -0.35;

  const engines = [-5.5, 5.5].map((x) => {
    const e = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 0.9, 4, 16), grey);
    e.rotation.x = Math.PI / 2;
    e.position.set(x, -2, -4.5);
    return e;
  });

  g.add(body, nose, tailCone, rightWing, leftWing, stab, fin, ...engines);
  return g;
}
