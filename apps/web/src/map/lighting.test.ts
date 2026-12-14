import { describe, expect, it } from 'vitest';
import { lightingFor } from './lighting';

describe('lightingFor', () => {
  it('full day and full night', () => {
    const noon = lightingFor(60);
    expect(noon.day).toBe(1);
    expect(noon.sky.sky).toBe('#2a5ea8');
    expect(noon.shadeOpacity).toBe(0);
    expect(noon.cityLightsOpacity).toBe(0);
    expect(noon.buildingLight).toBe('#ffffff');
    expect(noon.cloudTint).toBe('#ffffff');
    expect(noon.sunGlowOpacity).toBe(1);
    expect(noon.starOpacity).toBe(0);
    expect(noon.dusk).toBe(0);
    const night = lightingFor(-30);
    expect(night.day).toBe(0);
    expect(night.sky.sky).toBe('#03060f');
    expect(night.satelliteBrightness).toBeCloseTo(0.12);
    expect(night.cityLightsOpacity).toBeCloseTo(0.9);
    expect(night.buildingLight).toBe('#3a4258'); // dark blue-grey 3D buildings at night
    expect(night.cloudTint).toBe('#2a3142'); // clouds must not glow white over a dark map
    expect(night.sunGlowOpacity).toBe(0);
    expect(night.starOpacity).toBe(1);
    expect(night.shadeColor).toBe('#000814');
    // Sunset / golden hour warms the sunlight and ground shade
    const dusk = lightingFor(-1);
    expect(dusk.dusk).toBeCloseTo(1);
    expect(dusk.sunGlowOpacity).toBeGreaterThan(0);
    expect(dusk.shadeColor).not.toBe('#000814');
  });

  it('changes smoothly through twilight, with a warm horizon at sunset', () => {
    let prev = lightingFor(-12).day;
    for (let a = -11; a <= 10; a++) {
      const d = lightingFor(a).day;
      expect(d).toBeGreaterThanOrEqual(prev);
      expect(d - prev).toBeLessThan(0.15);
      prev = d;
    }
    const [r, , b] = [1, 3, 5].map((i) => parseInt(lightingFor(0).sky.horizon.slice(i, i + 2), 16));
    expect(r).toBeGreaterThan(b ?? 0);
  });
});
