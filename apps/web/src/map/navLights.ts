import * as THREE from 'three';

/** Light positions on the airframe, in the plane group's frame (nose −Z, right +X, up +Y, m). */
export interface LightAnchors {
  leftTip: THREE.Vector3;
  rightTip: THREE.Vector3;
  tail: THREE.Vector3;
  /** Top of the fuselage, a little behind the wing (red anti-collision beacon). */
  beacon: THREE.Vector3;
}

/** Extreme vertices of an object (wingtips = min/max X, tail = max Z, beacon = top near mid). */
export function findAnchors(obj: THREE.Object3D): LightAnchors {
  obj.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(obj.matrixWorld).invert();
  const v = new THREE.Vector3();
  const a = {
    leftTip: new THREE.Vector3(Infinity, 0, 0),
    rightTip: new THREE.Vector3(-Infinity, 0, 0),
    tail: new THREE.Vector3(0, 0, -Infinity),
    beacon: new THREE.Vector3(0, -Infinity, 0),
  };
  obj.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const p = (o.geometry as THREE.BufferGeometry).getAttribute('position');
    if (!p) return;
    const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m);
      if (v.x < a.leftTip.x) a.leftTip.copy(v);
      if (v.x > a.rightTip.x) a.rightTip.copy(v);
      if (v.z > a.tail.z) a.tail.copy(v);
      if (Math.abs(v.x) < 0.5 && Math.abs(v.z) < 4 && v.y > a.beacon.y) a.beacon.copy(v);
    }
  });
  if (!Number.isFinite(a.beacon.y)) a.beacon.set(0, 2, 0);
  return a;
}

function glowTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  if (g) {
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.2, 'rgba(255,255,255,0.8)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
  }
  return new THREE.CanvasTexture(c);
}

/**
 * Position lights (left red, right green, tail white), white wingtip strobes (double flash) and a
 * red beacon (spec §4.3). Points with a constant pixel size: no billboarding needed in our frame.
 */
export function createNavLights() {
  const map = glowTexture();
  const make = (color: number) => {
    const mat = new THREE.PointsMaterial({
      color,
      map,
      size: 10,
      sizeAttenuation: false,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const geo = new THREE.BufferGeometry();
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    return { pts, mat, geo };
  };
  const red = make(0xff2a1a);
  const green = make(0x22ff66);
  const white = make(0xffffff);
  const strobe = make(0xffffff);
  const beacon = make(0xff3020);
  const group = new THREE.Group().add(red.pts, green.pts, white.pts, strobe.pts, beacon.pts);
  const set = (g: THREE.BufferGeometry, ps: THREE.Vector3[]) =>
    g.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        ps.flatMap((p) => p.toArray()),
        3,
      ),
    );

  return {
    object: group,
    place(a: LightAnchors) {
      set(red.geo, [a.leftTip]);
      set(green.geo, [a.rightTip]);
      set(white.geo, [a.tail]);
      set(strobe.geo, [a.leftTip, a.rightTip, a.tail]);
      set(beacon.geo, [a.beacon]);
    },
    /** `night` 0..1 grows the glow; strobes flash ~1 Hz (double), the beacon ~1 Hz. */
    update(timeSec: number, night: number, pixelRatio: number) {
      const base = (5 + 9 * night) * pixelRatio;
      red.mat.size = green.mat.size = white.mat.size = base;
      const ph = timeSec % 1.2;
      strobe.mat.size = ph < 0.05 || (ph > 0.15 && ph < 0.2) ? base * 2.6 : 0;
      const bp = timeSec % 1;
      beacon.mat.size = bp < 0.12 ? base * 1.4 : 0;
    },
    dispose() {
      map.dispose();
      for (const l of [red, green, white, strobe, beacon]) {
        l.geo.dispose();
        l.mat.dispose();
      }
    },
  };
}
