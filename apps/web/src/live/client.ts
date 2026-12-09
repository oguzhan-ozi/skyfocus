import type { AircraftId, LiveFix } from '@skyfocus/flight-core';
import { adsbdbRoute, fromProxy, type LiveAircraft } from './schema';

const PROXY = '/.netlify/functions/adsb';
const ADSBDB = 'https://api.adsbdb.com/v0/callsign/';

export class RateLimited extends Error {
  constructor(readonly retryAfterSec: number) {
    super('rate limited');
  }
}

/** Fetches through our proxy and shifts report times onto this device's clock (skew-safe). */
async function proxy(query: string): Promise<LiveAircraft[]> {
  const res = await fetch(`${PROXY}?${query}`, { signal: AbortSignal.timeout(12_000) });
  if (res.status === 429) throw new RateLimited(Number(res.headers.get('Retry-After')) || 60);
  if (!res.ok) throw new Error(`live data: HTTP ${res.status}`);
  const body = fromProxy(await res.json());
  const skew = Date.now() / 1000 - body.now;
  return body.aircraft.map((a) => ({ ...a, t: a.t + skew }));
}

export const fetchArea = (lat: number, lon: number, radiusNm: number) =>
  proxy(`lat=${lat.toFixed(2)}&lon=${lon.toFixed(2)}&r=${radiusNm}`);

export const fetchAircraft = (hex: string) =>
  proxy(`hex=${hex}`).then((list) => list.find((a) => a.hex === hex) ?? null);

export const toFix = (a: LiveAircraft): LiveFix => ({
  t: a.t,
  lat: a.lat,
  lon: a.lon,
  altFt: a.altFt,
  gsKt: a.gsKt,
  trackDeg: a.trackDeg,
  vsFpm: a.vsFpm,
  onGround: a.onGround,
});

export interface Route {
  origin: string;
  dest: string;
}

/**
 * Callsign → origin/destination IATA via adsbdb, directly from the browser (CORS *). Results live
 * in memory for this session only: the route data may not be stored or republished (DECISIONS D7).
 */
const routes = new Map<string, Promise<Route | null>>();
let active = 0;
const queue: (() => void)[] = [];
const MAX_PARALLEL = 4;

async function limited<T>(job: () => Promise<T>): Promise<T> {
  if (active >= MAX_PARALLEL) await new Promise<void>((r) => queue.push(r));
  active++;
  try {
    return await job();
  } finally {
    active--;
    queue.shift()?.();
  }
}

/**
 * Airline flights fly under an ICAO airline code + flight number (THY4KZ, BAW12). adsbdb has no route
 * for registrations (TCJRA, N123AB): skipping them saves requests and a console 404 each.
 */
export const isAirlineCallsign = (cs: string) => /^[A-Z]{3}\d[A-Z0-9]{0,4}$/.test(cs);

export function routeFor(callsign: string): Promise<Route | null> {
  const cs = callsign.trim().toUpperCase();
  if (!isAirlineCallsign(cs)) return Promise.resolve(null);
  let r = routes.get(cs);
  if (!r) {
    r = limited(async () => {
      const res = await fetch(ADSBDB + cs, { signal: AbortSignal.timeout(10_000) });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`adsbdb: HTTP ${res.status}`);
      const p = adsbdbRoute.safeParse(await res.json());
      if (!p.success) return null;
      const f = p.data.response.flightroute;
      return { origin: f.origin.iata_code, dest: f.destination.iata_code };
    });
    routes.set(cs, r);
    r.catch(() => routes.delete(cs)); // transient failure: retry on the next poll
  }
  return r;
}

/** Exponential backoff for polling (spec §3.4): resets on success, honours Retry-After. */
export class Backoff {
  private failures = 0;
  constructor(
    private readonly baseMs: number,
    private readonly maxMs = 10 * 60_000,
  ) {}

  succeeded(): void {
    this.failures = 0;
  }

  /** Delay before the next attempt after an error. */
  failed(e: unknown): number {
    this.failures++;
    const exp = Math.min(this.maxMs, this.baseMs * 2 ** this.failures);
    return e instanceof RateLimited ? Math.max(exp, e.retryAfterSec * 1000) : exp;
  }
}

/** ICAO type designator (from ADS-B) → the closest aircraft we model in 3D and in the planner. */
export function aircraftForType(type: string): AircraftId {
  const t = type.toUpperCase();
  if (/^(AT[4-7]|DH8|E1|CRJ|SF3|D328)/.test(t)) return 'ATR72';
  if (/^(A321|A21N)/.test(t)) return 'A321N';
  if (/^(B73|B3[89]M|B37M)/.test(t)) return 'B738';
  if (/^(B7[4-8]|B77|A3[3-8]|A35|B78|IL9|MD11)/.test(t)) return 'B789';
  return 'A320N';
}
