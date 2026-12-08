import type { AircraftId, LiveFix } from '@skyfocus/flight-core';
import Dexie, { type EntityTable } from 'dexie';
import type { LogEntry } from '../logbook/entry';
import type { FlightClock } from './clock';

/** What the boarding pass said; shown in flight and on arrival. */
export interface Ticket {
  airline: string;
  flightNo: string;
  gate: string;
  seat: string;
  passenger: string;
  /** Optional focus goal ("Veritabanı ödevi bölüm 3"). */
  goal: string;
}

/** Mode B: the real aircraft being followed. */
export interface LiveLink {
  hex: string;
  callsign: string;
  /** Latest report; lets a reload continue at once (and dead-reckon) before the first poll. */
  lastFix: LiveFix;
  /** Time spent on breaks — the real aircraft does not wait (spec §6.2). */
  breakMs: number;
  landedAt?: number;
}

/** The flight in progress. Only the inputs are stored; the plan is rebuilt (deterministically) on load. */
export interface ActiveFlight {
  id: 'current';
  mode: 'A' | 'B';
  origin: string;
  dest: string;
  aircraft: AircraftId;
  blockTimeSec: number;
  startedAt: number;
  clock: FlightClock;
  /** Times the user left the tab mid-flight (spec §6.2, statistics only). */
  turbulence: number;
  /** Absent on flights started before M6. */
  ticket?: Ticket;
  /** Mode B only. */
  live?: LiveLink;
}

export const SETTING_KEYS = [
  'wakeLock',
  'homeAirport',
  'passengerName',
  'layover',
  'journeyLegs',
  'imagery',
  'cameraMode',
  'sound',
] as const;

export interface Setting {
  key: (typeof SETTING_KEYS)[number];
  value: unknown;
}

class SkyDb extends Dexie {
  activeFlight!: EntityTable<ActiveFlight, 'id'>;
  settings!: EntityTable<Setting, 'key'>;
  flights!: EntityTable<LogEntry, 'id'>;
  constructor() {
    super('skyfocus');
    this.version(1).stores({ activeFlight: 'id', settings: 'key' });
    // v2 (M9): logbook. Stamps and journeys are derived from it (DECISIONS D17).
    this.version(2).stores({ flights: 'id, endedAt' });
  }
}

let db: SkyDb | null = null;
const open = () => (db ??= new SkyDb());

// IndexedDB can be missing or blocked (private modes, storage full). The flight must go on anyway, so
// every call degrades to "nothing stored" and logs once.
let warned = false;
async function safe<T>(fn: (d: SkyDb) => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn(open());
  } catch (e) {
    if (!warned) console.warn('SkyFocus: storage unavailable, continuing without it', e);
    warned = true;
    return fallback;
  }
}

export const loadActiveFlight = () => safe((d) => d.activeFlight.get('current'), undefined);
export const saveActiveFlight = (f: ActiveFlight) =>
  safe((d) => d.activeFlight.put(f).then(() => undefined), undefined);
export const clearActiveFlight = () => safe((d) => d.activeFlight.delete('current'), undefined);

export const getSetting = <T>(key: Setting['key'], fallback: T): Promise<T> =>
  safe((d) => d.settings.get(key).then((s) => (s ? (s.value as T) : fallback)), fallback);
export const setSetting = (key: Setting['key'], value: unknown) =>
  safe((d) => d.settings.put({ key, value }).then(() => undefined), undefined);

/** Logs a finished flight; idempotent (the id comes from the flight), so a reload cannot double it. */
export const logFlight = (e: LogEntry) =>
  safe(
    (d) =>
      d.transaction(
        'rw',
        d.flights,
        async () => void ((await d.flights.get(e.id)) ?? (await d.flights.add(e))),
      ),
    undefined,
  );
export const listFlights = () => safe((d) => d.flights.orderBy('endedAt').toArray(), []);
export const listSettings = () => safe((d) => d.settings.toArray(), []);

/** Import: `merge` keeps what is here and adds unknown flights; `replace` swaps logbook + settings. */
export async function importData(
  flights: LogEntry[],
  settings: Setting[],
  how: 'merge' | 'replace',
): Promise<number> {
  const d = open();
  return d.transaction('rw', d.flights, d.settings, async () => {
    if (how === 'replace') {
      await d.flights.clear();
      await d.settings.clear();
      await d.settings.bulkPut(settings);
      await d.flights.bulkPut(flights);
      return flights.length;
    }
    const have = new Set(await d.flights.toCollection().primaryKeys());
    const fresh = flights.filter((f) => !have.has(f.id));
    await d.flights.bulkPut(fresh);
    return fresh.length;
  });
}

/** "Delete all my data" (spec §6.4). */
export async function deleteAllData(): Promise<void> {
  db?.close();
  db = null;
  await Dexie.delete('skyfocus');
  try {
    localStorage.clear(); // the language choice lives here
  } catch {
    // storage blocked: nothing stored there either
  }
}
