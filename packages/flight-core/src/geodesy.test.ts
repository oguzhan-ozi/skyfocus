import { describe, expect, it } from 'vitest';
import {
  angleDiff,
  destinationPoint,
  distanceNm,
  haversineNm,
  initialBearing,
  intermediatePoint,
  normLon,
} from './geodesy';

const IST = { lat: 41.27487, lon: 28.73214 };
const LHR = { lat: 51.47075, lon: -0.45991 };

describe('geodesy', () => {
  it('IST → LHR matches an independent Vincenty (WGS84) result within ±0.5 %', () => {
    // 1346.05 nm: Python Vincenty inverse on the same OurAirports reference points (see DECISIONS D10).
    expect(distanceNm(IST, LHR)).toBeCloseTo(1346.05, 0);
    expect(Math.abs(distanceNm(IST, LHR) / 1346.05 - 1)).toBeLessThan(0.005);
    expect(Math.abs(haversineNm(IST, LHR) / 1346.05 - 1)).toBeLessThan(0.005);
  });

  it('bearing / destination / intermediate point are consistent', () => {
    const brg = initialBearing(IST, LHR);
    expect(brg).toBeGreaterThan(290);
    expect(brg).toBeLessThan(310);
    const p = destinationPoint(IST, brg, distanceNm(IST, LHR));
    expect(distanceNm(p, LHR)).toBeLessThan(0.01);
    const mid = intermediatePoint(IST, LHR, 0.5);
    expect(distanceNm(IST, mid)).toBeCloseTo(distanceNm(mid, LHR), 3);
  });

  it('wraps longitudes and angles', () => {
    expect(normLon(181)).toBe(-179);
    expect(normLon(-180)).toBe(-180);
    expect(angleDiff(359, 1)).toBe(2);
    expect(angleDiff(1, 359)).toBe(-2);
    const east = destinationPoint({ lat: 0, lon: 179.5 }, 90, 60);
    expect(east.lon).toBeLessThan(-179);
  });
});
