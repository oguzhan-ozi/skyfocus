import { describe, expect, it } from 'vitest';
import { sunPosition } from './sun';

describe('sunPosition', () => {
  it('summer solstice local noon in Istanbul: ~72.4° high, due south', () => {
    // Solar noon at 29°E ≈ 12:00 − 1h56m + EoT(+1.7 min) ≈ 10:06 UTC.
    const s = sunPosition(Date.UTC(2026, 5, 21, 10, 6), 41, 29);
    expect(s.altitudeDeg).toBeCloseTo(72.4, 0);
    expect(Math.abs(s.azimuthDeg - 180)).toBeLessThan(2);
  });

  it('winter solstice noon in Istanbul is low (~25.6°)', () => {
    const s = sunPosition(Date.UTC(2026, 11, 21, 9, 54), 41, 29);
    expect(s.altitudeDeg).toBeCloseTo(25.6, 0);
  });

  it('equinox: east at sunrise on the equator, below the horizon at local midnight', () => {
    const rise = sunPosition(Date.UTC(2026, 2, 20, 6, 7), 0, 0);
    expect(Math.abs(rise.altitudeDeg)).toBeLessThan(1);
    expect(Math.abs(rise.azimuthDeg - 90)).toBeLessThan(1.5);
    expect(sunPosition(Date.UTC(2026, 2, 20, 0, 0), 0, 0).altitudeDeg).toBeLessThan(-80);
  });
});
