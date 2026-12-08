/**
 * Timestamp-based flight clock (spec §2, §5.4): plan time is derived from wall-clock epoch ms, never
 * from counting ticks, so it survives background throttling, sleep and page reloads.
 * `rate` is 1 in normal use; only the `?debug=1` speed buttons change it.
 */
export interface FlightClock {
  anchorWall: number;
  anchorT: number;
  rate: number;
  /** Wall time the current pause began, or null while flying. */
  pausedAt: number | null;
  /** Completed pauses, for statistics. */
  pausedMsTotal: number;
}

/** shortcut: fixed pause cap (spec: "ayarlanabilir"); becomes a setting with the settings screen in M9. */
export const MAX_PAUSE_MS = 15 * 60_000;

export const startClock = (now: number, t0 = 0, rate = 1): FlightClock => ({
  anchorWall: now,
  anchorT: t0,
  rate,
  pausedAt: null,
  pausedMsTotal: 0,
});

/** Length of the current pause so far; a pause longer than MAX_PAUSE_MS resumes by itself. */
const pauseMs = (c: FlightClock, now: number) =>
  c.pausedAt === null ? 0 : Math.min(Math.max(0, now - c.pausedAt), MAX_PAUSE_MS);

export const isPaused = (c: FlightClock, now: number) =>
  c.pausedAt !== null && now - c.pausedAt < MAX_PAUSE_MS;

export function planTime(c: FlightClock, blockSec: number, now: number): number {
  const t = c.anchorT + ((now - c.anchorWall - pauseMs(c, now)) / 1000) * c.rate;
  return Math.max(0, Math.min(blockSec, t));
}

/** Seconds spent holding in the current pause (0 when flying). */
export const holdElapsedSec = (c: FlightClock, now: number) =>
  isPaused(c, now) ? (pauseMs(c, now) / 1000) * c.rate : 0;

export const pause = (c: FlightClock, now: number): FlightClock =>
  isPaused(c, now) ? c : { ...resume(c, now), pausedAt: now };

export function resume(c: FlightClock, now: number, blockSec = Infinity): FlightClock {
  if (c.pausedAt === null) return c;
  return {
    anchorWall: now,
    anchorT: planTime(c, blockSec, now),
    rate: c.rate,
    pausedAt: null,
    pausedMsTotal: c.pausedMsTotal + pauseMs(c, now),
  };
}

/** Change speed without moving the aircraft. Works while paused too. */
export function setRate(c: FlightClock, rate: number, now: number, blockSec: number): FlightClock {
  const r = resume(c, now, blockSec);
  const anchored = { ...r, anchorWall: now, anchorT: planTime(r, blockSec, now), rate };
  return isPaused(c, now) ? { ...anchored, pausedAt: now } : anchored;
}

/** Wall time at which the flight reaches the gate, or null while paused. */
export function dueAt(c: FlightClock, blockSec: number, now: number): number | null {
  if (isPaused(c, now)) return null;
  const t = planTime(c, blockSec, now);
  return now + ((blockSec - t) / c.rate) * 1000;
}
