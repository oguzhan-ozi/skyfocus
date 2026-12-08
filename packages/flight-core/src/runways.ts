import type { Airport, Runway } from './airports';
import { angleDiff, sph } from './geodesy';

const SYNTHETIC_LENGTH_FT = 9000;
const FT = 0.3048;

/** Shortest runway a type should use; falls back to the longest available. */
const minLengthFt = (vrKt: number) => (vrKt <= 120 ? 4000 : 6500);

/**
 * Runway end whose heading best matches `courseDeg` (no wind data in v1).
 * Airports without threshold data get a synthetic runway through the reference point.
 */
export function selectRunway(airport: Airport, courseDeg: number, vrKt: number): Runway {
  const usable = airport.runways.filter((r) => r.lengthFt >= minLengthFt(vrKt));
  const pool = usable.length > 0 ? usable : airport.runways;
  if (pool.length === 0) return syntheticRunway(airport, courseDeg);
  return pool.reduce((best, r) =>
    Math.abs(angleDiff(r.headingDegT, courseDeg)) < Math.abs(angleDiff(best.headingDegT, courseDeg))
      ? r
      : best,
  );
}

function syntheticRunway(airport: Airport, courseDeg: number): Runway {
  const thr = sph.move(airport, courseDeg + 180, (SYNTHETIC_LENGTH_FT * FT) / 2);
  return {
    ident: 'SYN',
    lat: thr.lat,
    lon: thr.lon,
    headingDegT: courseDeg,
    lengthFt: SYNTHETIC_LENGTH_FT,
    elevationFt: airport.elevationFt,
  };
}
