import { angleDiff, norm360 } from '@skyfocus/flight-core';
import type { Matrix4Tuple } from 'three';

/** MapLibre's default vertical field of view. */
export const FOV_DEG = 36.87;
/** MapLibre's (a sphere of radius 6371008.8 m), so metres and mercator units match it exactly. */
const EARTH_CIRCUMFERENCE_M = 2 * Math.PI * 6_371_008.8;
const TILE_SIZE = 512;

/** Map zoom that puts the camera `distanceM` from the center point at latitude `lat`. */
export function zoomForDistance(distanceM: number, lat: number, viewportHeightPx: number): number {
  const pxToCenter = viewportHeightPx / 2 / Math.tan(((FOV_DEG / 2) * Math.PI) / 180);
  const metersPerPx = distanceM / pxToCenter;
  return Math.log2(
    (EARTH_CIRCUMFERENCE_M * Math.cos((lat * Math.PI) / 180)) / (TILE_SIZE * metersPerPx),
  );
}

/** MapLibre's own centre distance for a view ray that never reaches the ground. */
const MAX_CENTER_M = 10_000;
/** Below zoom 12 the globe projection draws as a sphere; the aircraft layer works in mercator. */
const MIN_MERCATOR_ZOOM = 12.1;

interface CenteredCamera {
  center: [number, number];
  zoom: number;
  pitch: number;
  bearing: number;
  /** Altitude (m) of the centre. */
  elevation: number;
}

const RAD = Math.PI / 180;
const mercY = (lat: number) =>
  0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2)) / (2 * Math.PI);
const latOf = (y: number) => (2 * Math.atan(Math.exp((0.5 - y) * 2 * Math.PI)) - Math.PI / 2) / RAD;

/**
 * The same camera with its centre moved along the view ray towards where the ray meets the ground
 * (at most 10 km away and down to zoom 12); the picture does not change. MapLibre lays tiles out on
 * the centre's altitude: framing the aircraft at cruise put that plane just under the camera, and
 * looking down at it asked for so many street-level tiles that the page froze. Worked in MapLibre's
 * mercator units, where metres scale with latitude: 11 km of altitude converted at the new centre's
 * latitude would move the camera by metres. Moving the centre moves MapLibre's near plane out too,
 * see `pullNearPlane`.
 */
export function recenter<T extends CenteredCamera>(
  cam: T,
  groundM: number,
  viewportHeightPx: number,
): T {
  const [lon, lat] = cam.center;
  const pxToCenter = viewportHeightPx / 2 / Math.tan((FOV_DEG / 2) * RAD);
  const mercAtZoom = (z: number) => pxToCenter / (TILE_SIZE * 2 ** z); // camera → centre
  const perM = 1 / (EARTH_CIRCUMFERENCE_M * Math.cos(lat * RAD)); // mercator units per metre
  const cos = Math.cos(cam.pitch * RAD);
  const d0 = mercAtZoom(cam.zoom);
  const camZ = cam.elevation * perM + d0 * cos;
  const groundZ = groundM * perM;
  const toGround = cos > 1e-6 && camZ > groundZ ? (camZ - groundZ) / cos : Infinity;
  const d = Math.max(d0, Math.min(toGround, MAX_CENTER_M * perM, mercAtZoom(MIN_MERCATOR_ZOOM)));
  if (d - d0 < perM) return cam; // less than a metre
  const step = (d - d0) * Math.sin(cam.pitch * RAD);
  const newLat = latOf(mercY(lat) - step * Math.cos(cam.bearing * RAD));
  return {
    ...cam,
    center: [lon + step * Math.sin(cam.bearing * RAD) * 360, newLat],
    elevation: (camZ - d * cos) * EARTH_CIRCUMFERENCE_M * Math.cos(newLat * RAD),
    zoom: Math.log2(pxToCenter / (TILE_SIZE * d)),
  };
}

/**
 * Pulls the near clipping plane of a perspective `projection × view × model` matrix (column-major,
 * OpenGL clip space, model in metres) in to `nearM` metres when it is farther; the far plane stays.
 * Returns whether it moved. Every point has clip z = −A·w + B, so two rows give A, B and the planes.
 */
export function pullNearPlane(e: Matrix4Tuple, nearM: number): boolean {
  const [, , z0, w0, , , z1, w1, , , z2, w2, , , z3, w3] = e;
  const [a0, a1, a2] = [Math.abs(w0), Math.abs(w1), Math.abs(w2)];
  const A = -(a0 >= a1 && a0 >= a2 ? z0 / w0 : a1 >= a2 ? z1 / w1 : z2 / w2);
  const B = z3 + A * w3;
  const near = B / (A - 1);
  const far = B / (A + 1);
  const want = nearM * Math.hypot(w0, w1, w2); // metres → eye units
  if (!(near > want) || !(far > want)) return false;
  const A2 = -(far + want) / (far - want);
  const B2 = (-2 * far * want) / (far - want);
  e[2] = -A2 * w0;
  e[6] = -A2 * w1;
  e[10] = -A2 * w2;
  e[14] = -A2 * w3 + B2;
  return true;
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
