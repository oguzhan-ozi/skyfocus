import type { FlightPlan, FlightSample } from '@skyfocus/flight-core';
import { describe, expect, it } from 'vitest';
import { progressPath, routeLine, splitRoute } from './route';

const sample = (t: number, lon: number, lat = 0): FlightSample => ({
  t,
  lat,
  lon,
  altFt: 0,
  gsKt: 0,
  headingDeg: 90,
  pitchDeg: 0,
  bankDeg: 0,
  vsFpm: 0,
  phase: 'CRUISE',
});
const plan = (samples: FlightSample[]) => ({ samples }) as FlightPlan;

describe('route line', () => {
  it('thins samples but keeps the last one', () => {
    const r = routeLine(plan([0, 5, 10, 15, 20, 21].map((t) => sample(t, t))), 10);
    expect(r.t).toEqual([0, 10, 20, 21]);
  });

  it('unwraps longitudes across the antimeridian', () => {
    const r = routeLine(plan([sample(0, 179), sample(20, -179), sample(40, -177)]), 1);
    expect(r.coords.map((c) => c[0])).toEqual([179, 181, 183]);
  });

  it('splits at the live position', () => {
    const r = routeLine(plan([sample(0, 0), sample(20, 2), sample(40, 4)]), 1);
    const { flown, remaining } = splitRoute(r, 25, { lon: 2.5, lat: 0 });
    expect(flown).toEqual([
      [0, 0],
      [2, 0],
      [2.5, 0],
    ]);
    expect(remaining).toEqual([
      [2.5, 0],
      [4, 0],
    ]);
  });
});

describe('progressPath', () => {
  const line = {
    t: [0, 10, 20],
    coords: [
      [0, 0],
      [1, 0],
      [2, 0],
    ] as [number, number][],
  };
  it('fits the route into the box and maps time to drawn length', () => {
    const p = progressPath(line, 104, 40);
    expect(p.d.startsWith('M4.0 ')).toBe(true);
    expect(p.d).toContain('L100.0');
    expect(p.fractionAt(0)).toBe(0);
    expect(p.fractionAt(15)).toBeCloseTo(0.75, 6);
    expect(p.fractionAt(99)).toBe(1);
  });
});
