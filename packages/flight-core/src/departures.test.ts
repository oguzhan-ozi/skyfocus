/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodeAirports } from './airports';
import { findDepartures } from './departures';
import { estimateBlockTime } from './profile';

// The committed production data: realistic density is what this function is about.
const airports = decodeAirports(
  JSON.parse(
    readFileSync(
      resolve(import.meta.dirname, '../../../apps/web/public/data/airports.min.json'),
      'utf8',
    ),
  ),
);
const at = (iata: string) => airports.find((a) => a.iata === iata)!;

describe('findDepartures', () => {
  it.each([
    ['IST', 25],
    ['IST', 50],
    ['IST', 90],
    ['AYT', 50],
    ['LHR', 90],
  ])('%s, %i min: every result within ±tolerance', (origin, min) => {
    const target = min * 60;
    const tol = Math.max(300, target * 0.1);
    const res = findDepartures(at(origin), airports, { targetSec: target });
    expect(res.length).toBeGreaterThanOrEqual(min === 25 ? 1 : 6);
    for (const r of res) {
      expect(Math.abs(r.blockTimeSec - target)).toBeLessThanOrEqual(tol);
      expect(r.destination.iata).not.toBe(origin);
      expect(r.blockTimeSec).toBe(estimateBlockTime(at(origin), r.destination));
    }
    expect(res.map((r) => r.blockTimeSec)).toEqual(
      [...res.map((r) => r.blockTimeSec)].sort((a, b) => a - b),
    );
  });

  it('honours the continent filter and the limit', () => {
    const res = findDepartures(at('IST'), airports, {
      targetSec: 4 * 3600,
      continents: ['AF'],
      limit: 3,
    });
    expect(res.length).toBeGreaterThan(0);
    expect(res.length).toBeLessThanOrEqual(3);
    expect(res.every((r) => r.destination.continent === 'AF')).toBe(true);
  });

  it('returns nothing for an impossible duration instead of throwing', () => {
    expect(findDepartures(at('IST'), airports, { targetSec: 60 })).toEqual([]);
  });
});
