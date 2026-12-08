import type { FlightPhase } from '@skyfocus/flight-core';
import { locale, t } from '../i18n';

export function formatRemaining(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

export function altitudeLabel(altFt: number, phase: FlightPhase): string {
  return phase === 'CRUISE'
    ? `FL${Math.round(altFt / 100)}`
    : `${Math.round(altFt / 100) * 100} ft`;
}

/** "48 dk", "1 sa 06 dk" ("48 min", "1 h 06 min") — ticket and board durations. */
export const formatDuration = (sec: number): string => t().common.duration(Math.round(sec / 60));

/** Wall-clock time at an airport, e.g. "14:05". Falls back to the device zone for an unknown zone. */
export function localTime(date: Date, tz: string): string {
  const opts = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } as const;
  try {
    return new Intl.DateTimeFormat(locale(), { ...opts, timeZone: tz }).format(date);
  } catch {
    return new Intl.DateTimeFormat(locale(), opts).format(date);
  }
}

/** Seat-belt sign: on the ground, in takeoff/approach/landing, and below 10,000 ft. */
export const seatbeltOn = (s: { phase: FlightPhase; altFt: number }) =>
  !(s.phase === 'CRUISE' || ((s.phase === 'CLIMB' || s.phase === 'DESCENT') && s.altFt >= 10000));
