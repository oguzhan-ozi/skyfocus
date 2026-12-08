import { describe, expect, it } from 'vitest';
import { cellRandom, cloudAt } from './clouds';

describe('cloud field', () => {
  it('hash is deterministic and in [0, 1)', () => {
    expect(cellRandom(12, -40, 3)).toBe(cellRandom(12, -40, 3));
    for (let i = -50; i < 50; i++) {
      const v = cellRandom(i, i * 7, 1);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('the same cell always holds the same cloud, inside its cell, at cumulus heights', () => {
    let clouds = 0;
    for (let i = 900; i < 960; i++)
      for (let j = 1200; j < 1260; j++) {
        const c = cloudAt(i, j);
        expect(c).toEqual(cloudAt(i, j));
        if (!c) continue;
        clouds++;
        expect(c.baseM).toBeGreaterThanOrEqual(1200);
        expect(c.baseM).toBeLessThanOrEqual(2800);
        expect(Math.floor(c.lat / (3000 / 111_320))).toBe(j);
      }
    // Partly cloudy on average: neither empty nor overcast.
    expect(clouds / 3600).toBeGreaterThan(0.05);
    expect(clouds / 3600).toBeLessThan(0.7);
  });
});
