import { defaultAircraft, type AircraftId } from './aircraft';
import type { Airport } from './airports';
import { destinationPoint, distanceNm, haversineNm } from './geodesy';
import { estimateBlockTime, MIN_ROUTE_NM } from './profile';

export interface Departure {
  destination: Airport;
  blockTimeSec: number;
  distanceNm: number;
  aircraft: AircraftId;
}

export interface DepartureQuery {
  targetSec: number;
  /** Default: max(5 min, 10 % of the target). */
  toleranceSec?: number;
  /** OurAirports continent codes to keep; empty/undefined = all. */
  continents?: readonly string[];
  limit?: number;
  /** Upper bound on exact block-time estimates (~8 ms each). */
  maxEvaluations?: number;
}

const longestRunway = (a: Airport) => a.runways.reduce((m, r) => Math.max(m, r.lengthFt), 0);

/**
 * Flights from `origin` whose block time is within tolerance of the requested focus time (spec §1.1).
 * 1. Sample block time vs. distance with synthetic destinations (coarse grid, stops past the target).
 * 2. Keep airports whose distance falls in the matching band, biggest airports first, capped.
 * 3. Exact `estimateBlockTime` for those; keep the ones within tolerance.
 */
export function findDepartures(
  origin: Airport,
  airports: readonly Airport[],
  q: DepartureQuery,
): Departure[] {
  const tol = q.toleranceSec ?? Math.max(300, q.targetSec * 0.1);
  const lo = q.targetSec - tol;
  const hi = q.targetSec + tol;
  // Grid margin: real airports differ from the synthetic ones (runway layout, elevation, course).
  const margin = 240;

  const band: [number, number][] = [];
  let prev: { d: number; t: number } | null = null;
  for (let d = MIN_ROUTE_NM * 1.02; d <= 7400; d *= 1.15) {
    const p = destinationPoint(origin, 90, d);
    const synth: Airport = { ...origin, iata: '~~~', lat: p.lat, lon: p.lon, runways: [] };
    let t: number;
    try {
      t = estimateBlockTime(origin, synth);
    } catch {
      continue;
    }
    if (prev && Math.max(prev.t, t) >= lo - margin && Math.min(prev.t, t) <= hi + margin) {
      band.push([prev.d, d]);
    }
    if (prev && prev.t > hi + margin && t > hi + margin) break; // block time only grows from here
    prev = { d, t };
  }
  if (band.length === 0) return [];
  const inBand = (d: number) => band.some(([a, b]) => d >= a * 0.95 && d <= b * 1.05);

  const keep = q.continents?.length ? new Set(q.continents) : null;
  const candidates = airports
    .filter((a) => a.iata !== origin.iata && (!keep || keep.has(a.continent)))
    .map((a) => ({ a, d: haversineNm(origin, a) }))
    .filter(({ d }) => d >= MIN_ROUTE_NM && inBand(d))
    .sort((x, y) => longestRunway(y.a) - longestRunway(x.a))
    .slice(0, q.maxEvaluations ?? 120);

  const out: Departure[] = [];
  for (const { a } of candidates) {
    let t: number;
    try {
      t = estimateBlockTime(origin, a);
    } catch {
      continue; // out of range for the default type etc.
    }
    if (t < lo || t > hi) continue;
    const dist = distanceNm(origin, a);
    out.push({
      destination: a,
      blockTimeSec: t,
      distanceNm: dist,
      aircraft: defaultAircraft(dist).id,
    });
    if (out.length >= (q.limit ?? 12)) break;
  }
  return out.sort((x, y) => x.blockTimeSec - y.blockTimeSec);
}
