import { describe, expect, it } from 'vitest';
import { Matrix4, Vector4 } from 'three';
import {
  FOV_DEG,
  GEAR_CLEARANCE_M as G,
  pullNearPlane,
  recenter,
  renderAltitudeM,
  smooth,
  smoothAngle,
  zoomForDistance,
} from './camera';

describe('camera helpers', () => {
  it('zoom grows by 1 when distance halves, and with latitude', () => {
    const z = zoomForDistance(200, 41, 900);
    expect(zoomForDistance(100, 41, 900)).toBeCloseTo(z + 1, 6);
    expect(zoomForDistance(200, 60, 900)).toBeLessThan(z);
    expect(z).toBeGreaterThan(15);
    expect(z).toBeLessThan(20);
  });

  it('smoothing converges and is frame-rate independent', () => {
    let a = 0;
    for (let i = 0; i < 60; i++) a = smooth(a, 10, 1 / 60, 0.5);
    const b = smooth(0, 10, 1, 0.5);
    expect(a).toBeCloseTo(b, 6);
  });

  it('angle smoothing goes the short way across north', () => {
    const v = smoothAngle(350, 10, 10, 1);
    expect(v).toBeCloseTo(10, 2);
    const half = smoothAngle(350, 10, Math.log(2), 1); // half-way after one half-life
    expect(half).toBeCloseTo(0, 6);
  });
});

describe('renderAltitudeM', () => {
  const ft = (m: number) => m / 0.3048;
  it('sticks to the terrain on the ground and never goes below it in the air', () => {
    expect(renderAltitudeM({ altFt: ft(61), phase: 'TAXI_OUT', vsFpm: 0 }, 66)).toBe(66 + G);
    expect(renderAltitudeM({ altFt: ft(61), phase: 'TAKEOFF', vsFpm: 0 }, 58)).toBe(58 + G);
    expect(renderAltitudeM({ altFt: ft(80), phase: 'TAKEOFF', vsFpm: 1500 }, 58)).toBeCloseTo(80);
    expect(renderAltitudeM({ altFt: ft(300), phase: 'APPROACH', vsFpm: -700 }, 320)).toBe(320 + G);
    expect(renderAltitudeM({ altFt: ft(61), phase: 'TAXI_IN', vsFpm: 0 }, null)).toBeCloseTo(61);
  });
});

describe('recenter', () => {
  const H = 720;
  const C = 2 * Math.PI * 6_371_008.8; // MapLibre's earth
  const RAD = Math.PI / 180;
  type Cam = Parameters<typeof recenter>[0];
  /** MapLibre's camera position, in metres at 41°N: back from the centre along the view, and up. */
  const cameraOf = (c: Cam) => {
    const d = H / 2 / Math.tan((FOV_DEG / 2) * RAD) / (512 * 2 ** c.zoom);
    const [p, b] = [c.pitch * RAD, c.bearing * RAD];
    const x = (c.center[0] + 180) / 360;
    const y = 0.5 - Math.log(Math.tan(Math.PI / 4 + (c.center[1] * RAD) / 2)) / (2 * Math.PI);
    const m = C * Math.cos(41 * RAD);
    return {
      x: (x - d * Math.sin(p) * Math.sin(b)) * m,
      y: (y + d * Math.sin(p) * Math.cos(b)) * m,
      z: c.elevation * (Math.cos(41 * RAD) / Math.cos(c.center[1] * RAD)) + d * Math.cos(p) * m,
    };
  };
  const aircraftAt = (altM: number, pitch: number, h = H): Cam => ({
    center: [29, 41],
    zoom: zoomForDistance(110, 41, h),
    pitch,
    bearing: 338,
    elevation: altM,
  });

  it('keeps the camera where it is, to the centimetre, 11 km up', () => {
    const before = aircraftAt(11_000, 58);
    const after = recenter(before, 0, H);
    const [p, q] = [cameraOf(before), cameraOf(after)];
    expect(Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z)).toBeLessThan(0.01);
  });

  it('at cruise, looking down: a centre 10 km away instead of a street-level zoom', () => {
    const after = recenter(aircraftAt(11_000, 58), 0, H);
    expect(after.zoom).toBeCloseTo(zoomForDistance(10_000, 41, H), 6);
    expect(after.elevation).toBeGreaterThan(5000); // still above the ground, which is 21 km away
  });

  it('on the ground the centre moves to where the view meets the runway', () => {
    const after = recenter(aircraftAt(4, 74), 0, H);
    expect(after.elevation).toBeCloseTo(0, 3);
    expect(after.zoom).toBeGreaterThan(18);
  });

  it('stays at zoom 12.1 or more, where the globe still draws flat', () => {
    expect(recenter(aircraftAt(11_000, 58, 300), 0, 300).zoom).toBeCloseTo(12.1, 6);
  });

  it('leaves a camera alone when its centre is already as far (map view, horizon)', () => {
    const top: Cam = { center: [29, 41], zoom: 5, pitch: 0, bearing: 0, elevation: 0 };
    expect(recenter(top, 0, H)).toBe(top);
    const level = aircraftAt(11_000, 90);
    expect(recenter(level, 0, H).zoom).toBeCloseTo(zoomForDistance(10_000, 41, H), 6); // horizon: 10 km
  });
});

describe('pullNearPlane', () => {
  /** OpenGL perspective (as MapLibre builds it) × a model in metres, 2 eye units per metre, 110 m ahead. */
  const matrix = (near: number, far: number) => {
    const f = 1 / Math.tan(Math.PI / 10);
    const nf = 1 / (near - far);
    const p = new Matrix4().set(
      f,
      0,
      0,
      0,
      0,
      f,
      0,
      0,
      0,
      0,
      (far + near) * nf,
      2 * far * near * nf,
      0,
      0,
      -1,
      0,
    );
    return p.multiply(
      new Matrix4().makeTranslation(0, 0, -220).scale({ x: 2, y: 2, z: 2 } as never),
    );
  };
  const ndcZ = (m: Matrix4, zM: number) => {
    const v = new Vector4(0, 0, zM, 1).applyMatrix4(m);
    return v.z / v.w;
  };

  it('brings a clipped aircraft back and keeps the far plane', () => {
    const m = matrix(1000, 50_000); // near plane 500 m away: the aircraft at 110 m is cut
    expect(ndcZ(m, 0)).toBeLessThan(-1);
    const farZ = ndcZ(m, -24_890); // a point 25 km ahead
    expect(pullNearPlane(m.elements, 5)).toBe(true);
    expect(ndcZ(m, 0)).toBeGreaterThan(-1);
    expect(ndcZ(m, 105)).toBeCloseTo(-1, 6); // 5 m from the camera
    expect(ndcZ(m, -24_890)).toBeGreaterThan(farZ - 1e-3);
    expect(ndcZ(m, -24_890)).toBeLessThan(1);
  });

  it('leaves a near plane that is already close enough', () => {
    const m = matrix(4, 50_000);
    const before = [...m.elements];
    expect(pullNearPlane(m.elements, 5)).toBe(false);
    expect(m.elements).toEqual(before);
  });
});
