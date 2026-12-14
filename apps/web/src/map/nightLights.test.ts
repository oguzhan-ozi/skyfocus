import { describe, expect, it } from 'vitest';
import { isEsriPlaceholder } from './keepTiles';
import { stylizeNightLights } from './nightLights';

describe('stylizeNightLights', () => {
  it('makes dark ocean/rural pixels fully transparent and tints lit cities warm amber-gold', () => {
    // 3 pixels: dark ocean (0,0,0), dim suburb (60,60,60), bright downtown (250,250,250)
    const rgba = new Uint8ClampedArray([0, 0, 0, 255, 60, 60, 60, 255, 250, 250, 250, 255]);
    stylizeNightLights(rgba);

    // Unlit pixel → transparent
    expect(rgba[3]).toBe(0);

    // Dim suburb → warm sodium orange (R > G > B) with partial alpha
    expect(rgba[4]).toBeGreaterThan(rgba[5] ?? 0);
    expect(rgba[5]).toBeGreaterThan(rgba[6] ?? 0);
    expect(rgba[7]).toBeGreaterThan(30);
    expect(rgba[7]).toBeLessThan(200);

    // Bright city core → hot cream-white with near-full alpha
    expect(rgba[8]).toBeGreaterThan(245);
    expect(rgba[9]).toBeGreaterThan(225);
    expect(rgba[10]).toBeGreaterThan(180);
    expect(rgba[11]).toBeGreaterThan(240);
  });
});

describe('isEsriPlaceholder', () => {
  it('matches only the exact 2521-byte Esri placeholder signature', () => {
    const fake = new Uint8Array(2521);
    expect(isEsriPlaceholder(fake.buffer)).toBe(false);
    fake.set([222, 24, 230, 246, 181, 227, 221, 152], 1200);
    expect(isEsriPlaceholder(fake.buffer)).toBe(true);
    expect(isEsriPlaceholder(new ArrayBuffer(1000))).toBe(false);
  });
});
