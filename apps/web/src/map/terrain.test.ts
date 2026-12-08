import { describe, expect, it, vi } from 'vitest';

vi.mock('maplibre-gl', () => ({ addProtocol: vi.fn() }));
const { clampBelowSeaLevel } = await import('./terrain');

const h = (r: number, g: number, b: number) => r * 256 + g + b / 256 - 32768;

describe('clampBelowSeaLevel', () => {
  it('raises ocean floor to 0 m and keeps land untouched', () => {
    const px = new Uint8ClampedArray([
      108,
      0,
      0,
      255, // −5120 m (ocean)
      127,
      255,
      128,
      255, // −0.5 m
      128,
      0,
      0,
      255, // 0 m
      129,
      44,
      0,
      255, // 300 m (land)
    ]);
    clampBelowSeaLevel(px);
    const heights = [0, 4, 8, 12].map((i) => h(px[i] ?? 0, px[i + 1] ?? 0, px[i + 2] ?? 0));
    expect(heights).toEqual([0, 0, 0, 300]);
  });
});
