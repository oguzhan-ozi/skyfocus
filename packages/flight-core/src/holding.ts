import { angleDiff, destinationPoint, M_PER_NM, norm360, normLon } from './geodesy';
import type { FlightPhase, FlightSample } from './profile';

/** ICAO holding: right turns at 3°/s (rate one) and 1-minute straight legs → one lap every 4 minutes. */
export const HOLD_LAP_SEC = 240;
const TURN_SEC = 60;
const LEG_SEC = 60;
const MAX_HOLD_KT = 230;
const HOLD_BANK_DEG = 25;
const AIRBORNE: ReadonlySet<FlightPhase> = new Set(['CLIMB', 'CRUISE', 'DESCENT', 'APPROACH']);

/**
 * Where the aircraft is `elapsedSec` after entering a hold at `fix` (paused focus session, spec §6.2).
 * The pattern starts and closes at the fix along its heading; on the ground the aircraft simply waits.
 */
export function holdingSample(fix: FlightSample, elapsedSec: number): FlightSample {
  if (!AIRBORNE.has(fix.phase)) return { ...fix, gsKt: 0, vsFpm: 0, pitchDeg: 0, bankDeg: 0 };

  const kt = Math.min(fix.gsKt, MAX_HOLD_KT);
  const v = (kt * M_PER_NM) / 3600; // m/s
  const r = (v * TURN_SEC) / Math.PI; // 180° in one minute
  const L = v * LEG_SEC;
  const tau = ((elapsedSec % HOLD_LAP_SEC) + HOLD_LAP_SEC) % HOLD_LAP_SEC;

  // Local frame: x forward along the inbound heading, y to the right; turn angle θ in radians.
  let x: number, y: number, turnDeg: number, bank: number;
  if (tau < TURN_SEC) {
    const th = (Math.PI * tau) / TURN_SEC;
    [x, y, turnDeg, bank] = [
      r * Math.sin(th),
      r - r * Math.cos(th),
      (180 * tau) / TURN_SEC,
      HOLD_BANK_DEG,
    ];
  } else if (tau < TURN_SEC + LEG_SEC) {
    [x, y, turnDeg, bank] = [-v * (tau - TURN_SEC), 2 * r, 180, 0];
  } else if (tau < 2 * TURN_SEC + LEG_SEC) {
    const s = tau - TURN_SEC - LEG_SEC;
    const th = (Math.PI * s) / TURN_SEC;
    [x, y, turnDeg, bank] = [
      -L - r * Math.sin(th),
      r + r * Math.cos(th),
      180 + (180 * s) / TURN_SEC,
      HOLD_BANK_DEG,
    ];
  } else {
    [x, y, turnDeg, bank] = [-L + v * (tau - 2 * TURN_SEC - LEG_SEC), 0, 0, 0];
  }

  const dist = Math.hypot(x, y);
  const p =
    dist < 0.01
      ? fix
      : destinationPoint(fix, fix.headingDeg + (Math.atan2(y, x) * 180) / Math.PI, dist / M_PER_NM);
  return {
    ...fix,
    lat: p.lat,
    lon: p.lon,
    gsKt: kt,
    vsFpm: 0,
    pitchDeg: 2,
    bankDeg: bank,
    headingDeg: norm360(fix.headingDeg + turnDeg),
  };
}

/** Linear blend a→b (k ∈ [0,1]); used to fly smoothly from the hold back onto the planned track. */
export function blendSamples(a: FlightSample, b: FlightSample, k: number): FlightSample {
  const f = Math.max(0, Math.min(1, k));
  return {
    ...b,
    lat: a.lat + (b.lat - a.lat) * f,
    lon: normLon(a.lon + normLon(b.lon - a.lon) * f),
    altFt: a.altFt + (b.altFt - a.altFt) * f,
    gsKt: a.gsKt + (b.gsKt - a.gsKt) * f,
    headingDeg: norm360(a.headingDeg + angleDiff(a.headingDeg, b.headingDeg) * f),
    bankDeg: a.bankDeg + (b.bankDeg - a.bankDeg) * f,
  };
}
