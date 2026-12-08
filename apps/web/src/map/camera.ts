import { angleDiff, norm360 } from '@skyfocus/flight-core';

/** MapLibre's default vertical field of view. */
export const FOV_DEG = 36.87;
const EARTH_CIRCUMFERENCE_M = 40_075_016.686;
const TILE_SIZE = 512;

/** Map zoom that puts the camera `distanceM` from the center point at latitude `lat`. */
export function zoomForDistance(distanceM: number, lat: number, viewportHeightPx: number): number {
  const pxToCenter = viewportHeightPx / 2 / Math.tan(((FOV_DEG / 2) * Math.PI) / 180);
  const metersPerPx = distanceM / pxToCenter;
  return Math.log2(
    (EARTH_CIRCUMFERENCE_M * Math.cos((lat * Math.PI) / 180)) / (TILE_SIZE * metersPerPx),
  );
}

/** Frame-rate independent exponential smoothing toward `target` (time constant `tauSec`). */
export function smooth(current: number, target: number, dtSec: number, tauSec: number): number {
  return current + (target - current) * (1 - Math.exp(-dtSec / tauSec));
}

/** `smooth` for compass angles: takes the short way around 360°. */
export function smoothAngle(
  current: number,
  target: number,
  dtSec: number,
  tauSec: number,
): number {
  return norm360(current + angleDiff(current, target) * (1 - Math.exp(-dtSec / tauSec)));
}

const ON_GROUND = new Set(['TAXI_OUT', 'TAXI_IN']);
/** Model origin is the fuselage centreline; an A320's sits ~4 m above the ground on its gear. */
export const GEAR_CLEARANCE_M = 4;

/**
 * Altitude to draw the aircraft at. The plan uses runway/airport elevations from OurAirports; the
 * terrain DEM can sit a few metres higher or lower, which buries or floats the aircraft. On the
 * ground (taxi, and takeoff/landing rolls with no vertical speed) stick to the terrain surface;
 * in the air never go below it. `groundM` is null when terrain is off.
 */
export function renderAltitudeM(
  s: { altFt: number; phase: string; vsFpm: number },
  groundM: number | null,
): number {
  const m = s.altFt * 0.3048;
  if (groundM === null) return m;
  const rolling = (s.phase === 'TAKEOFF' || s.phase === 'LANDING') && Math.abs(s.vsFpm) < 1;
  const floor = groundM + GEAR_CLEARANCE_M;
  return ON_GROUND.has(s.phase) || rolling ? floor : Math.max(m, floor);
}
