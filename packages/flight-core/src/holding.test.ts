import { describe, expect, it } from 'vitest';
import { distanceNm } from './geodesy';
import { blendSamples, HOLD_LAP_SEC, holdingSample } from './holding';
import type { FlightSample } from './profile';

const fix: FlightSample = {
  t: 1800,
  lat: 39.5,
  lon: 30.2,
  altFt: 36000,
  gsKt: 450,
  headingDeg: 338,
  pitchDeg: 0,
  bankDeg: 0,
  vsFpm: 0,
  phase: 'CRUISE',
};

describe('holdingSample', () => {
  it('starts and closes each lap at the fix with the inbound heading', () => {
    for (const e of [0, HOLD_LAP_SEC, 3 * HOLD_LAP_SEC]) {
      const s = holdingSample(fix, e);
      expect(distanceNm(s, fix)).toBeLessThan(0.01);
      expect(s.headingDeg).toBeCloseTo(338, 6);
      expect(s.altFt).toBe(36000);
    }
  });

  it('flies a right-hand racetrack at ≤ 230 kt: reversed after the first turn', () => {
    const s = holdingSample(fix, 60);
    expect(s.headingDeg).toBeCloseTo(158, 6);
    expect(s.gsKt).toBe(230);
    expect(holdingSample(fix, 30).bankDeg).toBeGreaterThan(0);
    // 180° in 60 s at 230 kt → turn diameter = 2·v·60/π ≈ 2.44 nm, abeam the fix on the right.
    expect(distanceNm(s, fix)).toBeCloseTo((2 * 230 * 60) / 3600 / Math.PI, 1);
  });

  it('stays within one leg + turn diameter of the fix and moves continuously', () => {
    let prev = holdingSample(fix, 0);
    for (let e = 1; e <= HOLD_LAP_SEC; e++) {
      const s = holdingSample(fix, e);
      expect(distanceNm(s, fix)).toBeLessThan(3.83 + 2.45); // 1-min leg + turn diameter
      expect(distanceNm(s, prev)).toBeLessThan(0.07); // 230 kt ≈ 0.064 nm/s
      prev = s;
    }
  });

  it('waits in place on the ground', () => {
    const taxi = { ...fix, altFt: 200, gsKt: 15, phase: 'TAXI_OUT' as const };
    const s = holdingSample(taxi, 100);
    expect([s.lat, s.lon, s.gsKt]).toEqual([taxi.lat, taxi.lon, 0]);
  });
});

describe('blendSamples', () => {
  it('interpolates position and takes the short way round heading and antimeridian', () => {
    const a = { ...fix, lon: 179.9, headingDeg: 350 };
    const b = { ...fix, lon: -179.9, headingDeg: 10 };
    const m = blendSamples(a, b, 0.5);
    expect(Math.abs(m.lon)).toBeCloseTo(180, 6);
    expect(m.headingDeg).toBeCloseTo(0, 6);
    expect(blendSamples(a, b, 1).lon).toBeCloseTo(-179.9, 9);
  });
});
