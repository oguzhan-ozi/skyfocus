import { destinationPoint, distanceNm, initialBearing, type LatLon } from './geodesy';
import type { FlightPhase, FlightSample } from './profile';

/** One ADS-B position report, already validated. `t` is epoch seconds of the position. */
export interface LiveFix {
  t: number;
  lat: number;
  lon: number;
  altFt: number;
  gsKt: number;
  trackDeg: number;
  vsFpm: number;
  onGround: boolean;
}

/** No report for this long → stop trusting dead reckoning and fly a synthetic profile (spec §5.6). */
export const SIGNAL_LOST_SEC = 120;

const APPROACH_NM = 12;
const APPROACH_KT = 150;
/** Typical 3:1 descent profile: 3 nm per 1000 ft. */
const DESCENT_NM_PER_KFT = 3;
const DESCENT_FPM = 1800;

/** Exponential moving average with a time constant, robust to irregular update intervals. */
export function ema(prev: number | null, x: number, dtSec: number, tauSec: number): number {
  if (prev === null || !Number.isFinite(prev)) return x;
  const k = 1 - Math.exp(-Math.max(0, dtSec) / tauSec);
  return prev + (x - prev) * k;
}

/** Ground speed EMA time constant: smooths gusts and turns, still follows a real slowdown. */
export const GS_TAU_SEC = 90;

export interface RemainingEstimate {
  remainingSec: number;
  distanceNm: number;
  confidence: 'high' | 'medium' | 'low';
}

/**
 * Time to touchdown at `dest`: cruise at the smoothed ground speed, a descent leg sized from the
 * current altitude, and a slow final approach. Pure; tested with synthetic ADS-B tracks.
 */
export function estimateRemaining(
  fix: LiveFix,
  dest: LatLon & { elevationFt: number },
  smoothedGsKt: number,
): RemainingEstimate {
  const dist = distanceNm(fix, dest);
  if (fix.onGround) {
    // Still at the origin (taxi) — not enough to estimate; or already landed near dest.
    return { remainingSec: dist < 5 ? 0 : Infinity, distanceNm: dist, confidence: 'low' };
  }
  const gs = Math.max(APPROACH_KT, smoothedGsKt);
  const approachNm = Math.min(dist, APPROACH_NM);
  const aboveFt = Math.max(0, fix.altFt - dest.elevationFt - 3000);
  const descentNm = Math.min(dist - approachNm, (aboveFt / 1000) * DESCENT_NM_PER_KFT);
  const cruiseNm = Math.max(0, dist - approachNm - descentNm);
  const descentKt = (gs + 250) / 2;
  const sec =
    (cruiseNm / gs) * 3600 + (descentNm / descentKt) * 3600 + (approachNm / APPROACH_KT) * 3600;
  const confidence =
    smoothedGsKt < 120 ? 'low' : dist > 50 && Math.abs(fix.vsFpm) < 3000 ? 'high' : 'medium';
  return { remainingSec: sec, distanceNm: dist, confidence };
}

/** Projects a fix forward along its track at its ground speed and vertical rate. */
export function deadReckon(fix: LiveFix, tSec: number): LiveFix {
  const dt = Math.max(0, tSec - fix.t);
  if (dt === 0) return fix;
  const p = destinationPoint(fix, fix.trackDeg, (fix.gsKt * dt) / 3600);
  const altFt = fix.onGround ? fix.altFt : Math.max(0, fix.altFt + (fix.vsFpm * dt) / 60);
  return { ...fix, ...p, t: tSec, altFt };
}

/**
 * Signal lost: fly from `from` straight to `dest` at `gsKt`, descending on a normal profile so the
 * aircraft arrives on the ground. Keeps the Pomodoro going when ADS-B coverage ends (spec §5.6).
 */
export function syntheticFix(
  from: LiveFix,
  dest: LatLon & { elevationFt: number },
  gsKt: number,
  tSec: number,
): LiveFix {
  const total = distanceNm(from, dest);
  const flown = Math.min(total, (Math.max(APPROACH_KT, gsKt) * Math.max(0, tSec - from.t)) / 3600);
  const left = total - flown;
  if (left < 0.5) {
    return {
      ...from,
      ...dest,
      t: tSec,
      altFt: dest.elevationFt,
      gsKt: 0,
      vsFpm: 0,
      onGround: true,
    };
  }
  const p = destinationPoint(from, initialBearing(from, dest), flown);
  // Altitude cap from the 3:1 profile towards the field; never climbs.
  const profileFt = dest.elevationFt + (left / DESCENT_NM_PER_KFT) * 1000;
  const altFt = Math.min(from.altFt, profileFt);
  return {
    ...from,
    ...p,
    t: tSec,
    altFt,
    trackDeg: initialBearing(p, dest),
    vsFpm: altFt < from.altFt - 1 ? -DESCENT_FPM : 0,
  };
}

/** Landing per spec §5.6: on the ground and slower than 50 kt. */
export const isLanded = (fix: LiveFix) => fix.onGround && fix.gsKt < 50;

function phaseOf(fix: LiveFix, aboveDestFt: number): FlightPhase {
  if (fix.onGround) return fix.gsKt > 40 ? 'LANDING' : 'TAXI_IN';
  if (fix.vsFpm > 400) return 'CLIMB';
  if (fix.vsFpm < -400) return aboveDestFt < 4000 ? 'APPROACH' : 'DESCENT';
  return 'CRUISE';
}

/**
 * Converts a fix into the sample type the 3D view and HUD already use. In LIVE mode `t` is the
 * distance flown along the route line (nm), because that is what places the split on the route.
 */
export function liveSample(
  fix: LiveFix,
  dest: LatLon & { elevationFt: number },
  routeNm: number,
): FlightSample {
  const left = distanceNm(fix, dest);
  return {
    t: Math.max(0, Math.min(routeNm, routeNm - left)),
    lat: fix.lat,
    lon: fix.lon,
    altFt: fix.altFt,
    gsKt: fix.gsKt,
    headingDeg: fix.trackDeg,
    pitchDeg: fix.onGround ? 0 : Math.max(-4, Math.min(12, fix.vsFpm / 300)),
    bankDeg: 0,
    vsFpm: fix.vsFpm,
    phase: phaseOf(fix, fix.altFt - dest.elevationFt),
  };
}
