import { describe, expect, it } from 'vitest';
import {
  GEAR_CLEARANCE_M as G,
  renderAltitudeM,
  smooth,
  smoothAngle,
  zoomForDistance,
} from './camera';

describe('camera helpers', () => {
  it('zoom grows by 1 when distance halves, and with latitude', () => {
    const z = zoomForDistance(200, 41, 900);
    expect(zoomForDistance(100, 41, 900)).toBeCloseTo(z + 1, 6);
    expect(zoomForDistance(200, 60, 900)).toBeLessThan(z);
    expect(z).toBeGreaterThan(15);
    expect(z).toBeLessThan(20);
  });

  it('smoothing converges and is frame-rate independent', () => {
    let a = 0;
    for (let i = 0; i < 60; i++) a = smooth(a, 10, 1 / 60, 0.5);
    const b = smooth(0, 10, 1, 0.5);
    expect(a).toBeCloseTo(b, 6);
  });

  it('angle smoothing goes the short way across north', () => {
    const v = smoothAngle(350, 10, 10, 1);
    expect(v).toBeCloseTo(10, 2);
    const half = smoothAngle(350, 10, Math.log(2), 1); // half-way after one half-life
    expect(half).toBeCloseTo(0, 6);
  });
});

describe('renderAltitudeM', () => {
  const ft = (m: number) => m / 0.3048;
  it('sticks to the terrain on the ground and never goes below it in the air', () => {
    expect(renderAltitudeM({ altFt: ft(61), phase: 'TAXI_OUT', vsFpm: 0 }, 66)).toBe(66 + G);
    expect(renderAltitudeM({ altFt: ft(61), phase: 'TAKEOFF', vsFpm: 0 }, 58)).toBe(58 + G);
    expect(renderAltitudeM({ altFt: ft(80), phase: 'TAKEOFF', vsFpm: 1500 }, 58)).toBeCloseTo(80);
    expect(renderAltitudeM({ altFt: ft(300), phase: 'APPROACH', vsFpm: -700 }, 320)).toBe(320 + G);
    expect(renderAltitudeM({ altFt: ft(61), phase: 'TAXI_IN', vsFpm: 0 }, null)).toBeCloseTo(61);
  });
});
