import { distanceNm, initialBearing, type FlightSample } from '@skyfocus/flight-core';
import { describe, expect, it } from 'vitest';
import {
  blendCam,
  cameraDistanceM,
  cinematicShot,
  cockpitPose,
  SHOT_SEC,
  windowPose,
  type CamOpts,
} from './cameraModes';

const s: FlightSample = {
  t: 0,
  lat: 40,
  lon: 30,
  altFt: 10000,
  gsKt: 300,
  headingDeg: 90,
  pitchDeg: 3,
  bankDeg: 15,
  vsFpm: 1000,
  phase: 'CLIMB',
};

describe('camera poses', () => {
  it('cockpit sits at the nose, looking ahead, rolling against the bank', () => {
    const p = cockpitPose(s, 3048, 37.6);
    expect(distanceNm(s, p) * 1852).toBeCloseTo(37.6 * 0.47, 0);
    expect(initialBearing(s, p)).toBeCloseTo(90, 0);
    expect(p.bearing).toBe(90);
    expect(p.pitch).toBe(89);
    expect(p.roll).toBe(-15);
    expect(p.altM).toBeGreaterThan(3048);
  });

  it('window seat is on the right side, looking right and slightly back', () => {
    const p = windowPose(s, 3048, 0);
    expect(initialBearing(s, p)).toBeGreaterThan(90); // heading 090 → right side is south
    expect(distanceNm(s, p) * 1852).toBeLessThan(3);
    expect(p.bearing).toBe(190);
    expect(p.pitch).toBeGreaterThan(70);
    expect(p.pitch).toBeLessThan(85);
  });
});

describe('cinematic', () => {
  it('holds each shot for SHOT_SEC and cycles', () => {
    expect(cinematicShot(1).index).toBe(0);
    expect(cinematicShot(SHOT_SEC + 1).index).toBe(1);
    expect(cinematicShot(5 * SHOT_SEC + 1).distanceM).toBe(cinematicShot(1).distanceM);
    expect(cameraDistanceM('map', 110, 0)).toBe(Infinity);
    expect(cameraDistanceM('cockpit', 110, 0)).toBe(0);
  });
});

describe('blendCam', () => {
  const a: CamOpts = {
    center: [179, 10],
    zoom: 18,
    pitch: 70,
    bearing: 350,
    roll: 0,
    elevation: 1000,
  };
  const b: CamOpts = { center: [-179, 20], zoom: 6, pitch: 0, bearing: 10, roll: 10, elevation: 0 };
  it('goes the short way across the antimeridian and north', () => {
    const m = blendCam(a, b, 0.5);
    expect(Math.abs(m.center[0])).toBeCloseTo(180, 5);
    expect(m.bearing === 0 || m.bearing === 360).toBe(true);
    expect(m.zoom).toBe(12);
    expect(blendCam(a, b, 0)).toEqual(a);
    expect(blendCam(a, b, 1).bearing).toBeCloseTo(10);
  });
});
