import { angleDiff, destinationPoint, norm360, type FlightSample } from '@skyfocus/flight-core';

/** Spec §4.4. */
export type CameraMode = 'chase' | 'window' | 'cockpit' | 'cinematic' | 'map';
export const CAMERA_MODES: CameraMode[] = ['chase', 'window', 'cockpit', 'cinematic', 'map'];
export const CAMERA_LABEL: Record<CameraMode, string> = {
  chase: 'Takip',
  window: 'Pencere',
  cockpit: 'Kokpit',
  cinematic: 'Sinematik',
  map: 'Harita',
};

/** What MapLibre's jumpTo needs; every mode produces one, transitions blend two. */
export interface CamOpts {
  center: [number, number];
  zoom: number;
  pitch: number;
  bearing: number;
  roll: number;
  /** Altitude (m) of the point the camera looks at. */
  elevation: number;
}

/** A camera placed in the world: position + orientation (MapLibre pitch: 0 = down, 90 = horizon). */
export interface Pose {
  lon: number;
  lat: number;
  altM: number;
  bearing: number;
  pitch: number;
  roll: number;
}

const FT = 0.3048;

/** Point `m` metres from `s` along `bearing` (negative = backwards). */
const offset = (s: { lat: number; lon: number }, bearing: number, m: number) =>
  destinationPoint(s, bearing, m / 1852);

/**
 * Window seat: on the right side over the wing root, looking out and slightly back and down so
 * the wing is in view, rolling with the aircraft, with a faint vibration.
 */
export function windowPose(s: FlightSample, altM: number, timeSec: number): Pose {
  const side = offset(s, s.headingDeg + 90, 1.7);
  const p = offset(side, s.headingDeg, -2);
  const shake = 0.12 * Math.sin(timeSec * 23) + 0.08 * Math.sin(timeSec * 37);
  return {
    lon: p.lon,
    lat: p.lat,
    altM: altM + 0.6,
    bearing: norm360(s.headingDeg + 100),
    pitch: 82 + shake,
    roll: s.bankDeg * 0.9,
  };
}

/** Cockpit: at the nose, looking ahead and a little down, rolling and pitching with the aircraft. */
export function cockpitPose(s: FlightSample, altM: number, lengthM: number): Pose {
  const fwd = lengthM * 0.47;
  const p = offset(s, s.headingDeg, fwd * Math.cos((s.pitchDeg * Math.PI) / 180));
  return {
    lon: p.lon,
    lat: p.lat,
    altM: altM + 1.2 + fwd * Math.sin((s.pitchDeg * Math.PI) / 180),
    bearing: s.headingDeg,
    pitch: Math.max(0, Math.min(95, 86 + s.pitchDeg)),
    roll: -s.bankDeg,
  };
}

/** Cinematic: a fixed sequence of chase-style shots, each held for SHOT_SEC with a slow orbit. */
export const SHOT_SEC = 12;
const SHOTS = [
  { bearing: 150, pitch: 82, distanceM: 70 }, // low front-quarter
  { bearing: 90, pitch: 88, distanceM: 140 }, // side-on, eye level
  { bearing: -35, pitch: 60, distanceM: 260 }, // high rear-left
  { bearing: 200, pitch: 70, distanceM: 600 }, // wide front
  { bearing: 0, pitch: 84, distanceM: 45 }, // tight tail
];
export function cinematicShot(timeSec: number) {
  const i = Math.floor(timeSec / SHOT_SEC);
  const shot = SHOTS[((i % SHOTS.length) + SHOTS.length) % SHOTS.length] ?? SHOTS[0];
  const within = timeSec - i * SHOT_SEC;
  return {
    index: i,
    bearing: (shot?.bearing ?? 0) + within * 1.5,
    pitch: shot?.pitch ?? 75,
    distanceM: shot?.distanceM ?? 110,
  };
}

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const ease = (k: number) => {
  const t = Math.max(0, Math.min(1, k));
  return t * t * (3 - 2 * t);
};

/** Blends two camera states; angles and longitude take the short way round. */
export function blendCam(a: CamOpts, b: CamOpts, k: number): CamOpts {
  return {
    center: [
      a.center[0] + angleDiff(a.center[0], b.center[0]) * k,
      lerp(a.center[1], b.center[1], k),
    ],
    zoom: lerp(a.zoom, b.zoom, k),
    pitch: lerp(a.pitch, b.pitch, k),
    bearing: norm360(a.bearing + angleDiff(a.bearing, b.bearing) * k),
    roll: lerp(a.roll, b.roll, k),
    elevation: lerp(a.elevation, b.elevation, k),
  };
}

/** Distance from camera to aircraft per mode, for the LOD switch. */
export function cameraDistanceM(mode: CameraMode, chaseM: number, timeSec: number): number {
  if (mode === 'map') return Infinity;
  if (mode === 'window' || mode === 'cockpit') return 0;
  if (mode === 'cinematic') return cinematicShot(timeSec).distanceM;
  return chaseM;
}

export const altMOf = (s: { altFt: number }) => s.altFt * FT;
