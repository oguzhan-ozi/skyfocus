import type { FlightPhase } from '@skyfocus/flight-core';

// shortcut: Turkish-only labels until i18n lands in M11.
export const PHASE_TR: Record<FlightPhase, string> = {
  TAXI_OUT: 'Taksi',
  TAKEOFF: 'Kalkış',
  CLIMB: 'Tırmanış',
  CRUISE: 'Seyir',
  DESCENT: 'Alçalma',
  APPROACH: 'Yaklaşma',
  LANDING: 'İniş',
  TAXI_IN: 'Taksi',
};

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

/** "48 dk", "1 sa 06 dk" — ticket and board durations. */
export function formatDuration(sec: number): string {
  const m = Math.round(sec / 60);
  const h = Math.floor(m / 60);
  return h > 0 ? `${h} sa ${String(m % 60).padStart(2, '0')} dk` : `${m} dk`;
}

/** Wall-clock time at an airport, e.g. "14:05". Falls back to the device zone for an unknown zone. */
export function localTime(date: Date, tz: string): string {
  const opts = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } as const;
  try {
    return new Intl.DateTimeFormat('tr-TR', { ...opts, timeZone: tz }).format(date);
  } catch {
    return new Intl.DateTimeFormat('tr-TR', opts).format(date);
  }
}

/** Seat-belt sign: on the ground, in takeoff/approach/landing, and below 10,000 ft. */
export const seatbeltOn = (s: { phase: FlightPhase; altFt: number }) =>
  !(s.phase === 'CRUISE' || ((s.phase === 'CLIMB' || s.phase === 'DESCENT') && s.altFt >= 10000));
