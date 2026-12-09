import { describe, expect, it } from 'vitest';
import { CONTRAIL_M, contrailAlpha, contrailStrength } from './contrails';

describe('contrails', () => {
  it('start clear at the engine, peak soon after, fade out by the end', () => {
    expect(contrailAlpha(0)).toBe(0);
    expect(contrailAlpha(25)).toBeCloseTo(0.55);
    expect(contrailAlpha(300)).toBeLessThan(contrailAlpha(100));
    expect(contrailAlpha(CONTRAIL_M)).toBe(0);
    expect(contrailAlpha(-5)).toBe(0);
  });

  it('only at cruise altitudes', () => {
    expect(contrailStrength(10000)).toBe(0);
    expect(contrailStrength(25000)).toBe(0);
    expect(contrailStrength(27000)).toBeCloseTo(0.5);
    expect(contrailStrength(36000)).toBe(1);
  });
});
