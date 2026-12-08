import { describe, expect, it } from 'vitest';
import fixture from './__fixtures__/airports.json';
import { AIRCRAFT, type AircraftId } from './aircraft';
import { decodeAirports, type Airport } from './airports';
import { angleDiff, destinationPoint, sph } from './geodesy';
import {
  buildFlightPlan,
  estimateBlockTime,
  FlightPlanError,
  sampleAt,
  type FlightPhase,
  type FlightPlan,
} from './profile';

const A = new Map(decodeAirports(fixture).map((a) => [a.iata, a]));
const ap = (iata: string): Airport => {
  const a = A.get(iata);
  if (!a) throw new Error(iata);
  return a;
};

/** Fake airport `nm` away from `from` with the same elevation and no runways (→ synthetic runway). */
const fakeAirport = (from: Airport, bearing: number, nm: number): Airport => ({
  ...from,
  iata: 'XXX',
  icao: 'XXXX',
  runways: [],
  ...destinationPoint(from, bearing, nm),
});

const ORDER: FlightPhase[] = [
  'TAXI_OUT',
  'TAKEOFF',
  'CLIMB',
  'CRUISE',
  'DESCENT',
  'APPROACH',
  'LANDING',
  'TAXI_IN',
];

function checkProfileRules(plan: FlightPlan, origin: Airport, dest: Airport) {
  const ac = AIRCRAFT[plan.aircraft];
  const s = plan.samples;
  const runwayElevs = [origin, dest].flatMap((a) => a.runways.map((r) => r.elevationFt));
  const floor = Math.min(origin.elevationFt, dest.elevationFt, ...runwayElevs) - 1;
  let prevT = -1;
  let prevOrder = 0;
  for (const x of s) {
    for (const v of [x.lat, x.lon, x.altFt, x.gsKt, x.headingDeg, x.pitchDeg, x.bankDeg, x.vsFpm]) {
      expect(Number.isFinite(v)).toBe(true);
    }
    expect(x.t).toBeGreaterThan(prevT);
    prevT = x.t;
    // Phases only move forward (CRUISE may be skipped on short hops).
    const o = ORDER.indexOf(x.phase);
    expect(o).toBeGreaterThanOrEqual(prevOrder);
    prevOrder = o;
    expect(x.vsFpm).toBeLessThanOrEqual(ac.climbFpm[0] + 1);
    expect(x.vsFpm).toBeGreaterThanOrEqual(-ac.descentFpm - 1);
    if (x.altFt < 10000) expect(x.gsKt).toBeLessThanOrEqual(250.001);
    expect(Math.abs(x.bankDeg)).toBeLessThanOrEqual(30);
    expect(x.altFt).toBeGreaterThanOrEqual(floor);
  }
  // Starts at the origin gate, ends parked at the destination gate.
  expect(sph.dist(s[0]!, origin)).toBeLessThan(1);
  const end = sampleAt(plan, plan.blockTimeSec);
  expect(sph.dist(end, dest)).toBeLessThan(50);
  expect(end.gsKt).toBe(0);
  expect(end.phase).toBe('TAXI_IN');
  expect(end.altFt).toBe(dest.elevationFt);
}

describe('buildFlightPlan', () => {
  it('AYT → IST block time is realistic', () => {
    // Published AYT→IST schedules list 1h30–1h45 block (padded for IST taxi/arrival delays), average
    // airborne time ≈ 1h02 (airportia.com, flight.info, flightsfrom.com, checked 2026-12-03).
    // The model uses short fixed taxi minimums (8 + 4 min, DECISIONS D10), so 60–85 min is the target.
    const plan = buildFlightPlan(ap('AYT'), ap('IST'));
    expect(plan.blockTimeSec / 60).toBeGreaterThan(60);
    expect(plan.blockTimeSec / 60).toBeLessThan(85);
    expect(plan.aircraft).toBe('A320N');
    checkProfileRules(plan, ap('AYT'), ap('IST'));
  });

  it.each([
    ['IST', 'LHR'],
    ['NRT', 'LAX'],
    ['HEL', 'NRT'],
    ['ESB', 'IST'],
  ])('%s → %s obeys profile rules', (o, d) => {
    checkProfileRules(buildFlightPlan(ap(o), ap(d)), ap(o), ap(d));
  });

  it('crosses the antimeridian without jumps (NRT → LAX)', () => {
    const plan = buildFlightPlan(ap('NRT'), ap('LAX'));
    let crossed = false;
    for (let i = 1; i < plan.samples.length; i++) {
      const a = plan.samples[i - 1]!;
      const b = plan.samples[i]!;
      expect(sph.dist(a, b)).toBeLessThan(5000); // ≤ 10 s at ~500 kt
      if (Math.sign(a.lon) !== Math.sign(b.lon) && Math.abs(a.lon) > 170) crossed = true;
    }
    expect(crossed).toBe(true);
  });

  it('flies the polar great circle (HEL → NRT)', () => {
    const plan = buildFlightPlan(ap('HEL'), ap('NRT'));
    expect(Math.max(...plan.samples.map((s) => s.lat))).toBeGreaterThan(65);
  });

  it('lands aligned with the arrival runway', () => {
    for (const [o, d] of [
      ['AYT', 'IST'],
      ['IST', 'LHR'],
    ] as const) {
      const plan = buildFlightPlan(ap(o), ap(d));
      const rwy = ap(d).runways.find((r) => r.ident === plan.arrivalRunway)!;
      const td = plan.samples.find((s) => s.phase === 'LANDING' && s.altFt === rwy.elevationFt)!;
      expect(Math.abs(angleDiff(td.headingDeg, rwy.headingDegT))).toBeLessThan(3);
      const far = destinationPoint(rwy, rwy.headingDegT, 2);
      expect(Math.abs(sph.track(rwy, far, td).xt)).toBeLessThan(30);
    }
  });

  it('very short route (80 nm) stays low with little or no cruise', () => {
    const dest = fakeAirport(ap('IST'), 100, 80);
    const plan = buildFlightPlan(ap('IST'), dest);
    expect(plan.cruiseAltFt).toBeLessThanOrEqual(11000);
    const cruise = plan.phases
      .filter((p) => p.phase === 'CRUISE')
      .reduce((s, p) => s + p.endT - p.startT, 0);
    expect(cruise / 60).toBeLessThan(10);
    expect(plan.blockTimeSec / 60).toBeLessThan(45);
    expect(plan.arrivalRunway).toBe('SYN');
    checkProfileRules(plan, ap('IST'), dest);
  });

  it('offers a classic 25-min Pomodoro hop (IST → SAW)', () => {
    const plan = buildFlightPlan(ap('IST'), ap('SAW'));
    expect(plan.blockTimeSec / 60).toBeGreaterThan(20);
    expect(plan.blockTimeSec / 60).toBeLessThan(30);
    checkProfileRules(plan, ap('IST'), ap('SAW'));
  });

  it('rejects same airport, too short and out-of-range routes', () => {
    const err = (f: () => unknown) => {
      try {
        f();
      } catch (e) {
        return e instanceof FlightPlanError ? e.code : 'other';
      }
      return 'none';
    };
    expect(err(() => buildFlightPlan(ap('IST'), ap('IST')))).toBe('SAME_AIRPORT');
    expect(err(() => buildFlightPlan(ap('IST'), fakeAirport(ap('IST'), 0, 10)))).toBe('TOO_SHORT');
    expect(err(() => buildFlightPlan(ap('IST'), ap('LAX'), 'A320N'))).toBe('OUT_OF_RANGE');
    expect(err(() => estimateBlockTime(ap('NRT'), ap('LAX'), 'ATR72'))).toBe('OUT_OF_RANGE');
  });
});

describe('estimateBlockTime', () => {
  it.each<[string, string, AircraftId?]>([
    ['AYT', 'IST'],
    ['IST', 'SAW'],
    ['IST', 'LHR'],
    ['ESB', 'IST', 'ATR72'],
    ['NRT', 'LAX'],
    ['HEL', 'NRT'],
  ])('%s → %s is within 2 %% of the full plan', (o, d, type) => {
    const full = buildFlightPlan(ap(o), ap(d), type).blockTimeSec;
    expect(Math.abs(estimateBlockTime(ap(o), ap(d), type) / full - 1)).toBeLessThan(0.02);
  });
});

describe('sampleAt', () => {
  const plan = buildFlightPlan(ap('AYT'), ap('IST'));

  it('clamps to the plan and is exact at sample times', () => {
    expect(sampleAt(plan, -5)).toEqual(plan.samples[0]);
    expect(sampleAt(plan, 1e9)).toEqual(plan.samples[plan.samples.length - 1]);
    const s = plan.samples[1234]!;
    expect(sampleAt(plan, s.t)).toMatchObject({ lat: s.lat, lon: s.lon, altFt: s.altFt });
  });

  it('interpolates angles and longitude across their wrap points', () => {
    const base = plan.samples[0]!;
    const synthetic: FlightPlan = {
      ...plan,
      samples: [
        { ...base, t: 0, headingDeg: 359, lon: 179.9 },
        { ...base, t: 10, headingDeg: 1, lon: -179.9 },
      ],
    };
    const mid = sampleAt(synthetic, 5);
    expect(mid.headingDeg).toBeCloseTo(0, 6);
    expect(Math.abs(mid.lon)).toBeCloseTo(180, 6);
  });

  it('Pomodoro sync: when the timer ends (t = blockTime) the aircraft is parked at the gate', () => {
    const end = sampleAt(plan, plan.blockTimeSec);
    expect(end.gsKt).toBe(0);
    expect(sph.dist(end, ap('IST'))).toBeLessThan(50);
    const before = sampleAt(plan, plan.blockTimeSec - 600);
    expect(before.phase).not.toBe('TAXI_IN');
  });
});
