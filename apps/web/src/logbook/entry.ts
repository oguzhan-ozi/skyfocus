import type { Airport, FlightPlan } from '@skyfocus/flight-core';
import { planTime } from '../session/clock';
import type { ActiveFlight } from '../session/db';

/** The parts of an airport the logbook needs, so old entries survive airport-data updates. */
export interface AirportRef {
  iata: string;
  city: string;
  country: string;
  lat: number;
  lon: number;
}

/**
 * One logbook line (spec §6.4). `completed` gets a stamp; `diverted` (Mode A cancel: back to the
 * departure) and `left` (Mode B: got off the plane) do not.
 */
export interface LogEntry {
  /** Stable across devices: export/import merges on it. */
  id: string;
  mode: 'A' | 'B';
  status: 'completed' | 'diverted' | 'left';
  origin: AirportRef;
  /** Where the flight really ended (Mode B divert, Mode A return to the departure). */
  dest: AirportRef;
  /** Only when it differs from `dest`. */
  plannedDest?: string;
  aircraft: string;
  startedAt: number;
  endedAt: number;
  focusSec: number;
  distanceNm: number;
  turbulence: number;
  /** Mode B: the real callsign and the time spent on breaks. */
  callsign?: string;
  breakSec?: number;
  goal?: string;
}

export const ref = (a: Airport): AirportRef => ({
  iata: a.iata,
  city: a.city || a.name,
  country: a.country,
  lat: a.lat,
  lon: a.lon,
});

/** Focus time of a flight: Mode B = followed time minus breaks; Mode A = plan time flown. */
export function focusSecOf(flight: ActiveFlight, plan: FlightPlan, now: number): number {
  if (flight.live) {
    const end = flight.live.landedAt ?? now;
    return Math.max(0, (end - flight.startedAt - flight.live.breakMs) / 1000);
  }
  return Math.min(plan.blockTimeSec, planTime(flight.clock, plan.blockTimeSec, now));
}

export function entryFor(
  flight: ActiveFlight,
  plan: FlightPlan,
  origin: Airport,
  dest: Airport,
  status: LogEntry['status'],
  now: number,
): LogEntry {
  const focusSec = focusSecOf(flight, plan, now);
  // Mode A cancel returns to the departure; the distance is the share of the route flown.
  const end = status === 'diverted' ? origin : dest;
  const share = status === 'completed' || flight.live ? 1 : focusSec / plan.blockTimeSec;
  return {
    id: `${flight.startedAt.toString(36)}-${flight.origin}-${flight.dest}`,
    mode: flight.mode,
    status,
    origin: ref(origin),
    dest: ref(end),
    ...(end.iata !== flight.dest ? { plannedDest: flight.dest } : {}),
    aircraft: flight.aircraft,
    startedAt: flight.startedAt,
    endedAt: flight.live?.landedAt ?? now,
    focusSec: Math.round(focusSec),
    distanceNm: Math.round(plan.distanceNm * share),
    turbulence: flight.turbulence,
    ...(flight.live
      ? { callsign: flight.live.callsign, breakSec: Math.round(flight.live.breakMs / 1000) }
      : {}),
    ...(flight.ticket?.goal ? { goal: flight.ticket.goal } : {}),
  };
}

const dayKey = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export interface Stats {
  flights: number;
  focusSec: number;
  distanceNm: number;
  modeA: number;
  modeB: number;
  longest: LogEntry | null;
  countries: string[];
  cities: string[];
}

/** Logbook totals (spec §6.4). Countries/cities: everywhere you departed from or landed. */
export function stats(entries: LogEntry[]): Stats {
  const countries = new Set<string>();
  const cities = new Set<string>();
  let longest: LogEntry | null = null;
  for (const e of entries) {
    for (const a of e.status === 'completed' ? [e.origin, e.dest] : [e.origin]) {
      countries.add(a.country);
      cities.add(a.city);
    }
    if (!longest || e.focusSec > longest.focusSec) longest = e;
  }
  return {
    flights: entries.length,
    focusSec: entries.reduce((s, e) => s + e.focusSec, 0),
    distanceNm: entries.reduce((s, e) => s + e.distanceNm, 0),
    modeA: entries.filter((e) => e.mode === 'A').length,
    modeB: entries.filter((e) => e.mode === 'B').length,
    longest,
    countries: [...countries].sort(),
    cities: [...cities].sort((a, b) => a.localeCompare(b, 'tr')),
  };
}

/**
 * Focus seconds per local day for the last `weeks` weeks, Monday-first, oldest first; days after
 * `now` are omitted. Column = week, row = weekday.
 */
export function heatmap(entries: LogEntry[], now: number, weeks = 12) {
  const perDay = new Map<string, number>();
  for (const e of entries)
    perDay.set(dayKey(e.startedAt), (perDay.get(dayKey(e.startedAt)) ?? 0) + e.focusSec);
  const today = new Date(now);
  const monday = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate() - ((today.getDay() + 6) % 7),
  );
  const start = new Date(
    monday.getFullYear(),
    monday.getMonth(),
    monday.getDate() - 7 * (weeks - 1),
  );
  const days: { date: string; sec: number; week: number; weekday: number }[] = [];
  for (let i = 0; i < weeks * 7; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    if (d.getTime() > now) break;
    const date = dayKey(d.getTime());
    days.push({ date, sec: perDay.get(date) ?? 0, week: Math.floor(i / 7), weekday: i % 7 });
  }
  return days;
}

/** The local calendar day of `t` as a day number; counted in UTC so DST shifts do not break a run. */
const dayNo = (t: number) => {
  const d = new Date(t);
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000;
};

/**
 * Days in a row with focus (local calendar days). The current run survives a day without a flight
 * yet: it ends only once a whole day passes without one.
 */
export function streak(entries: LogEntry[], now: number) {
  const days = [
    ...new Set(entries.filter((e) => e.focusSec > 0).map((e) => dayNo(e.startedAt))),
  ].sort((a, b) => a - b);
  let best = 0;
  let run = 0;
  let prev = Number.NaN;
  for (const d of days) {
    run = d === prev + 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  const has = new Set(days);
  const today = dayNo(now);
  let current = 0;
  for (let d = has.has(today) ? today : today - 1; has.has(d); d--) current++;
  return { current, best };
}

/** Focus seconds of the flights that started on the local calendar day of `now`. */
export const focusToday = (entries: LogEntry[], now: number) =>
  entries.filter((e) => dayNo(e.startedAt) === dayNo(now)).reduce((s, e) => s + e.focusSec, 0);

/** One stamp per country, from the first completed arrival there (spec §6.4). */
export function stampsOf(entries: LogEntry[]) {
  const first = new Map<string, LogEntry>();
  for (const e of [...entries].sort((a, b) => a.endedAt - b.endedAt))
    if (e.status === 'completed' && !first.has(e.dest.country)) first.set(e.dest.country, e);
  return [...first.values()].map((e) => ({
    country: e.dest.country,
    iata: e.dest.iata,
    at: e.endedAt,
  }));
}
