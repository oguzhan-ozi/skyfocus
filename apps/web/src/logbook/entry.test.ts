import { buildFlightPlan, type Airport } from '@skyfocus/flight-core';
import { describe, expect, it } from 'vitest';
import { startClock } from '../session/clock';
import type { ActiveFlight } from '../session/db';
import { entryFor, heatmap, stampsOf, stats, type LogEntry } from './entry';

const ap = (iata: string, country: string, lat: number, lon: number): Airport => ({
  iata,
  icao: `X${iata}`,
  name: `${iata} Airport`,
  city: iata,
  country,
  continent: 'EU',
  lat,
  lon,
  elevationFt: 100,
  tz: 'Europe/Istanbul',
  runways: [],
});
const AYT = ap('AYT', 'TR', 36.9, 30.8);
const IST = ap('IST', 'TR', 41.26, 28.74);
const plan = buildFlightPlan(AYT, IST);
const t0 = Date.UTC(2026, 11, 1, 9);
const flight: ActiveFlight = {
  id: 'current',
  mode: 'A',
  origin: 'AYT',
  dest: 'IST',
  aircraft: plan.aircraft,
  blockTimeSec: plan.blockTimeSec,
  startedAt: t0,
  clock: startClock(t0),
  turbulence: 2,
  ticket: { airline: '', flightNo: '', gate: '', seat: '', passenger: '', goal: 'Ödev' },
};

describe('entryFor', () => {
  it('logs a completed Mode A flight with the full block time and distance', () => {
    const e = entryFor(flight, plan, AYT, IST, 'completed', t0 + plan.blockTimeSec * 1000 + 5000);
    expect(e.focusSec).toBe(Math.round(plan.blockTimeSec));
    expect(e.distanceNm).toBe(Math.round(plan.distanceNm));
    expect(e.dest.iata).toBe('IST');
    expect(e.plannedDest).toBeUndefined();
    expect(e.goal).toBe('Ödev');
    // Same flight → same id: logging twice (reload) cannot duplicate it.
    expect(entryFor(flight, plan, AYT, IST, 'completed', t0 + 1).id).toBe(e.id);
  });

  it('a cancelled Mode A flight returns to the departure with the share flown', () => {
    const half = (plan.blockTimeSec / 2) * 1000;
    const e = entryFor(flight, plan, AYT, IST, 'diverted', t0 + half);
    expect(e.dest.iata).toBe('AYT');
    expect(e.plannedDest).toBe('IST');
    expect(e.focusSec).toBeCloseTo(plan.blockTimeSec / 2, -1);
    expect(e.distanceNm).toBeCloseTo(plan.distanceNm / 2, -1);
  });

  it('Mode B: followed time minus breaks, real landing airport', () => {
    const SAW = ap('SAW', 'TR', 40.9, 29.3);
    const live: ActiveFlight = {
      ...flight,
      mode: 'B',
      live: {
        hex: 'abc',
        callsign: 'TST1',
        breakMs: 600_000,
        landedAt: t0 + 3_600_000,
        lastFix: { t: 0, lat: 0, lon: 0, altFt: 0, gsKt: 0, trackDeg: 0, vsFpm: 0, onGround: true },
      },
    };
    const e = entryFor(live, plan, AYT, SAW, 'completed', t0 + 4_000_000);
    expect(e.focusSec).toBe(3000);
    expect(e.endedAt).toBe(t0 + 3_600_000);
    expect(e.plannedDest).toBe('IST');
    expect(e.callsign).toBe('TST1');
    expect(e.breakSec).toBe(600);
  });
});

const log = (over: Partial<LogEntry>): LogEntry => ({
  id: Math.random().toString(36),
  mode: 'A',
  status: 'completed',
  origin: { iata: 'AYT', city: 'Antalya', country: 'TR', lat: 36.9, lon: 30.8 },
  dest: { iata: 'IST', city: 'İstanbul', country: 'TR', lat: 41.26, lon: 28.74 },
  aircraft: 'A320N',
  startedAt: t0,
  endedAt: t0 + 3_600_000,
  focusSec: 3600,
  distanceNm: 260,
  turbulence: 0,
  ...over,
});

describe('stats, stamps, heatmap', () => {
  const fra = { iata: 'FRA', city: 'Frankfurt', country: 'DE', lat: 50, lon: 8.5 };
  const entries = [
    log({}),
    log({ mode: 'B', dest: fra, focusSec: 7200, endedAt: t0 + 9e6 }),
    log({ status: 'diverted', dest: fra, focusSec: 600, endedAt: t0 + 2e6 }), // no stamp, no visit
  ];

  it('totals, mode split, longest, visited places', () => {
    const s = stats(entries);
    expect(s.flights).toBe(3);
    expect(s.focusSec).toBe(11400);
    expect([s.modeA, s.modeB]).toEqual([2, 1]);
    expect(s.longest?.focusSec).toBe(7200);
    expect(s.countries).toEqual(['DE', 'TR']);
    expect(s.cities).toContain('Frankfurt');
  });

  it('one stamp per country, from the first completed arrival', () => {
    expect(stampsOf(entries).map((x) => x.country)).toEqual(['TR', 'DE']);
  });

  it('heatmap: Monday-first weeks ending today, focus summed per day', () => {
    const now = t0 + 10 * 3600_000; // Tue 2026-12-01
    const days = heatmap(entries, now, 2);
    expect(days.length).toBe(7 + 2); // last week + Mon, Tue
    expect(days.at(-1)?.sec).toBe(11400);
    expect(days.at(-1)?.weekday).toBe(1);
  });
});
