import {
  destinationPoint,
  distanceNm,
  initialBearing,
  type Airport,
  type LiveFix,
} from '@skyfocus/flight-core';
import { describe, expect, it } from 'vitest';
import { LiveTracker, liveRoute } from './tracker';

const apt = (iata: string, lat: number, lon: number): Airport => ({
  iata,
  icao: '',
  name: iata,
  city: iata,
  country: 'TR',
  continent: 'EU',
  lat,
  lon,
  elevationFt: 300,
  tz: 'Europe/Istanbul',
  runways: [],
});
const ESB = apt('ESB', 40.128, 32.995);
const IST = apt('IST', 41.261, 28.742);
const T0 = 1_800_000_000; // epoch s

/** Fake ADS-B: on the ESB→IST great circle, `nm` from IST, at time t. */
function fix(nm: number, t: number, over: Partial<LiveFix> = {}): LiveFix {
  const p = destinationPoint(IST, initialBearing(IST, ESB), nm);
  return {
    t,
    ...p,
    altFt: 30000,
    gsKt: 420,
    trackDeg: initialBearing(p, IST),
    vsFpm: 0,
    onGround: false,
    ...over,
  };
}

describe('liveRoute', () => {
  it('runs origin → destination with t in nm', () => {
    const r = liveRoute(ESB, IST);
    expect(r.t[0]).toBe(0);
    expect(r.t.at(-1)).toBeCloseTo(distanceNm(ESB, IST), 6);
    expect(r.coords[0]?.[1]).toBeCloseTo(ESB.lat, 6);
  });
});

describe('LiveTracker', () => {
  it('moves smoothly between reports and eases a correction in without a jump', () => {
    const tr = new LiveTracker(fix(150, T0), ESB, IST);
    const before = tr.sample((T0 + 12) * 1000);
    // The next report says the aircraft is 1 nm further along than dead reckoning thought.
    tr.push(fix(150 - 1.4 - 1, T0 + 12), (T0 + 12) * 1000);
    const after = tr.sample((T0 + 12) * 1000 + 16);
    expect(distanceNm(before, after)).toBeLessThan(0.1);
    const settled = tr.sample((T0 + 17) * 1000);
    expect(distanceNm(settled, IST)).toBeCloseTo(150 - 2.4 - (5 * 420) / 3600, 1);
  });

  it('keeps the shown ETA still unless the estimate drifts more than 30 s', () => {
    const tr = new LiveTracker(fix(150, T0), ESB, IST);
    const eta0 = tr.status(T0 * 1000).etaMs;
    tr.push(fix(150 - 1.4, T0 + 12, { gsKt: 428 }), (T0 + 12) * 1000);
    expect(tr.status((T0 + 12) * 1000).etaMs).toBe(eta0);
    // A big headwind change: 300 kt from now on.
    for (let i = 2; i < 30; i++)
      tr.push(fix(150 - i, T0 + i * 12, { gsKt: 300 }), (T0 + i * 12) * 1000);
    expect(tr.status((T0 + 29 * 12) * 1000).etaMs).toBeGreaterThan(eta0 + 30_000);
  });

  it('signal lost: dead reckoning for 2 min, then a synthetic approach that lands at the destination', () => {
    const tr = new LiveTracker(fix(40, T0, { altFt: 12000 }), ESB, IST);
    expect(tr.status((T0 + 60) * 1000).signalLost).toBe(false);
    const lost = tr.status((T0 + 200) * 1000);
    expect(lost.signalLost).toBe(true);
    expect(lost.landed).toBe(false);
    const s = tr.sample((T0 + 300) * 1000);
    expect(distanceNm(s, IST)).toBeLessThan(40 - (300 * 300) / 3600 + 1);
    expect(tr.status((T0 + 3600) * 1000).landed).toBe(true);
  });

  it('a real touchdown report ends the flight', () => {
    const tr = new LiveTracker(fix(3, T0, { altFt: 1200, vsFpm: -700, gsKt: 140 }), ESB, IST);
    expect(tr.status(T0 * 1000).landed).toBe(false);
    tr.push(fix(0.5, T0 + 60, { onGround: true, gsKt: 35, altFt: 0 }), (T0 + 60) * 1000);
    expect(tr.status((T0 + 61) * 1000).landed).toBe(true);
  });

  it('ignores duplicate and out-of-order reports', () => {
    const tr = new LiveTracker(fix(100, T0), ESB, IST);
    tr.push(fix(90, T0 - 5), T0 * 1000);
    tr.push(fix(90, T0), T0 * 1000);
    expect(tr.lastFix.t).toBe(T0);
    expect(distanceNm(tr.lastFix, IST)).toBeCloseTo(100, 1);
  });
});
