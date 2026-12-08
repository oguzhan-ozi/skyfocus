import { describe, expect, it } from 'vitest';
import { destinationPoint, distanceNm, initialBearing } from './geodesy';
import {
  deadReckon,
  ema,
  estimateRemaining,
  isLanded,
  liveSample,
  syntheticFix,
  type LiveFix,
} from './live';

const IST = { lat: 41.2613, lon: 28.7419, elevationFt: 325 };
const ANK = { lat: 40.1281, lon: 32.9951 }; // ESB area

/** A fake ADS-B report `nm` before IST on the ESB→IST track. */
function inbound(nm: number, over: Partial<LiveFix> = {}): LiveFix {
  const brg = initialBearing(IST, ANK);
  return {
    t: 1_000_000,
    ...destinationPoint(IST, brg, nm),
    altFt: 36000,
    gsKt: 450,
    trackDeg: initialBearing(destinationPoint(IST, brg, nm), IST),
    vsFpm: 0,
    onGround: false,
    ...over,
  };
}

describe('estimateRemaining', () => {
  it('cruise far out: roughly distance / speed plus a few minutes for descent and approach', () => {
    const r = estimateRemaining(inbound(200), IST, 450);
    expect(r.distanceNm).toBeCloseTo(200, 0);
    const straight = (200 / 450) * 3600;
    expect(r.remainingSec).toBeGreaterThan(straight);
    expect(r.remainingSec).toBeLessThan(straight + 15 * 60);
    expect(r.confidence).toBe('high');
  });

  it('is monotonic as the aircraft closes in', () => {
    const a = estimateRemaining(inbound(150), IST, 450).remainingSec;
    const b = estimateRemaining(
      inbound(100, { altFt: 24000, vsFpm: -2000 }),
      IST,
      420,
    ).remainingSec;
    const c = estimateRemaining(inbound(20, { altFt: 6000, vsFpm: -900 }), IST, 250).remainingSec;
    const d = estimateRemaining(inbound(5, { altFt: 1800, vsFpm: -700 }), IST, 150).remainingSec;
    expect(a).toBeGreaterThan(b);
    expect(b).toBeGreaterThan(c);
    expect(c).toBeGreaterThan(d);
    expect(d).toBeLessThan(150);
  });

  it('a short gust does not swing the estimate when the smoothed speed is used', () => {
    let gs: number | null = null;
    const reports = [450, 452, 448, 520, 451, 449]; // one 520 kt outlier
    let maxEta = 0;
    let minEta = Infinity;
    reports.forEach((g, i) => {
      gs = ema(gs, g, i === 0 ? 0 : 12, 90);
      const eta = estimateRemaining(inbound(200 - i * 1.5), IST, gs).remainingSec + i * 12;
      maxEta = Math.max(maxEta, eta);
      minEta = Math.min(minEta, eta);
    });
    expect(maxEta - minEta).toBeLessThan(60);
  });

  it('on the ground at the origin there is no estimate yet', () => {
    const r = estimateRemaining(inbound(200, { onGround: true, gsKt: 12 }), IST, 12);
    expect(r.remainingSec).toBe(Infinity);
    expect(r.confidence).toBe('low');
  });
});

describe('deadReckon', () => {
  it('moves along the track at ground speed and follows the vertical rate', () => {
    const f = inbound(100, { vsFpm: -1500, altFt: 20000 });
    const g = deadReckon(f, f.t + 120);
    expect(distanceNm(f, g)).toBeCloseTo(15, 1); // 450 kt × 2 min
    expect(g.altFt).toBeCloseTo(17000, 0);
    expect(distanceNm(g, IST)).toBeCloseTo(85, 0);
  });

  it('never goes below ground and returns the same fix for t ≤ fix.t', () => {
    const f = inbound(3, { altFt: 500, vsFpm: -800 });
    expect(deadReckon(f, f.t + 600).altFt).toBe(0);
    expect(deadReckon(f, f.t - 5)).toBe(f);
  });
});

describe('syntheticFix (signal lost)', () => {
  it('flies to the destination, descends, and ends on the ground there', () => {
    const f = inbound(60, { altFt: 30000 });
    const mid = syntheticFix(f, IST, 400, f.t + 240);
    expect(distanceNm(mid, IST)).toBeCloseTo(60 - (400 * 240) / 3600, 0);
    expect(mid.altFt).toBeLessThanOrEqual(f.altFt);
    expect(mid.altFt).toBeLessThan(15000); // on the 3:1 profile ~33 nm out
    const end = syntheticFix(f, IST, 400, f.t + 3600);
    expect(isLanded(end)).toBe(true);
    expect(distanceNm(end, IST)).toBeLessThan(0.01);
  });
});

describe('liveSample', () => {
  it('t is the distance flown along the route, phases follow the vertical rate', () => {
    const s = liveSample(inbound(100, { vsFpm: -1800, altFt: 20000 }), IST, 250);
    expect(s.t).toBeCloseTo(150, 0);
    expect(s.phase).toBe('DESCENT');
    expect(liveSample(inbound(8, { vsFpm: -700, altFt: 2500 }), IST, 250).phase).toBe('APPROACH');
    expect(liveSample(inbound(240, { vsFpm: 2500, altFt: 9000 }), IST, 250).phase).toBe('CLIMB');
    expect(liveSample(inbound(0.2, { onGround: true, gsKt: 20 }), IST, 250).phase).toBe('TAXI_IN');
  });

  it('landing needs both on-ground and < 50 kt', () => {
    expect(isLanded(inbound(1, { onGround: true, gsKt: 120 }))).toBe(false);
    expect(isLanded(inbound(1, { onGround: false, gsKt: 30 }))).toBe(false);
    expect(isLanded(inbound(1, { onGround: true, gsKt: 30 }))).toBe(true);
  });
});
