import {
  blendSamples,
  deadReckon,
  distanceNm,
  ema,
  estimateRemaining,
  GS_TAU_SEC,
  intermediatePoint,
  isLanded,
  liveSample,
  SIGNAL_LOST_SEC,
  syntheticFix,
  type Airport,
  type FlightSample,
  type LiveFix,
} from '@skyfocus/flight-core';
import type { RouteLine } from '../map/route';

/** A new report is eased in over this long instead of making the aircraft jump (spec §5.6). */
const CONVERGE_MS = 4000;
/** The shown ETA only moves when the estimate drifts more than this (no second-by-second jitter). */
const ETA_HYSTERESIS_MS = 30_000;

export interface LiveStatus {
  remainingSec: number;
  etaMs: number;
  landed: boolean;
  signalLost: boolean;
}

/** Great-circle route origin → destination; `t` is the distance along it in nm (LIVE convention). */
export function liveRoute(origin: Airport, dest: Airport, points = 64): RouteLine {
  const total = distanceNm(origin, dest);
  const t: number[] = [];
  const coords: [number, number][] = [];
  let prevLon: number | null = null;
  for (let i = 0; i <= points; i++) {
    const p = intermediatePoint(origin, dest, i / points);
    let lon = p.lon;
    if (prevLon !== null) lon = prevLon + ((((lon - prevLon + 540) % 360) + 360) % 360) - 180;
    prevLon = lon;
    t.push((total * i) / points);
    coords.push([lon, p.lat]);
  }
  return { t, coords };
}

/**
 * Turns sparse ADS-B reports (every 10–15 s, sometimes none) into a smooth per-frame position and a
 * calm ETA. Times are wall-clock ms on this device; fixes are already converted to device time.
 */
export class LiveTracker {
  readonly route: RouteLine;
  private readonly routeNm: number;
  private prev: LiveFix | null = null;
  private cur: LiveFix;
  private switchedAt = 0;
  private gs: number | null = null;
  private etaShown: number | null = null;

  constructor(
    first: LiveFix,
    origin: Airport,
    private readonly dest: Airport,
  ) {
    this.cur = first;
    this.route = liveRoute(origin, dest);
    this.routeNm = distanceNm(origin, dest);
    this.gs = first.gsKt;
  }

  get lastFix(): LiveFix {
    return this.cur;
  }

  push(fix: LiveFix, wallMs: number): void {
    if (fix.t <= this.cur.t) return; // duplicate or out-of-order report
    this.gs = ema(this.gs, fix.gsKt, fix.t - this.cur.t, GS_TAU_SEC);
    this.prev = this.cur;
    this.cur = fix;
    this.switchedAt = wallMs;
  }

  /** Dead reckoning for up to 2 min, then a synthetic approach to the destination. */
  private predict(fix: LiveFix, nowSec: number): LiveFix {
    if (isLanded(fix)) return fix;
    if (nowSec - fix.t <= SIGNAL_LOST_SEC) return deadReckon(fix, nowSec);
    const lostAt = deadReckon(fix, fix.t + SIGNAL_LOST_SEC);
    return syntheticFix(lostAt, this.dest, this.gs ?? fix.gsKt, nowSec);
  }

  sample(nowMs: number): FlightSample {
    const nowSec = nowMs / 1000;
    const target = liveSample(this.predict(this.cur, nowSec), this.dest, this.routeNm);
    const k = (nowMs - this.switchedAt) / CONVERGE_MS;
    if (!this.prev || k >= 1) return target;
    const from = liveSample(this.predict(this.prev, nowSec), this.dest, this.routeNm);
    return blendSamples(from, target, Math.max(0, k));
  }

  status(nowMs: number): LiveStatus {
    const nowSec = nowMs / 1000;
    const fix = this.predict(this.cur, nowSec);
    const landed = isLanded(fix);
    const est = estimateRemaining(fix, this.dest, this.gs ?? fix.gsKt);
    if (landed) this.etaShown = nowMs;
    else if (Number.isFinite(est.remainingSec)) {
      const eta = nowMs + est.remainingSec * 1000;
      if (this.etaShown === null || Math.abs(eta - this.etaShown) > ETA_HYSTERESIS_MS)
        this.etaShown = eta;
    }
    const etaMs = this.etaShown ?? nowMs;
    return {
      remainingSec: Math.max(0, (etaMs - nowMs) / 1000),
      etaMs,
      landed,
      signalLost: nowSec - this.cur.t > SIGNAL_LOST_SEC,
    };
  }
}
