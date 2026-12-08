import { AIRCRAFT, type AircraftId } from '@skyfocus/flight-core';

/** FNV-1a: small, stable hash so a route gets the same flight number / gate all day. */
export function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

// Fictional airlines only (spec §3.2). Shown by name: two/three-letter codes all belong to real carriers.
export const AIRLINES = ['SkyFocus Air', 'Pomodoro Airways'] as const;

export interface TicketInfo {
  airline: (typeof AIRLINES)[number];
  flightNo: string;
  gate: string;
  /** Default seat: a window seat. */
  seat: string;
}

/** Seat layout letters per row, '' = aisle. */
export function cabinLayout(aircraft: AircraftId): string[] {
  if (aircraft === 'ATR72') return ['A', 'C', '', 'D', 'F'];
  if (aircraft === 'B789') return ['A', 'B', 'C', '', 'D', 'E', 'F', 'G', '', 'H', 'J', 'K'];
  return ['A', 'B', 'C', '', 'D', 'E', 'F'];
}

export const cabinRows = (aircraft: AircraftId) =>
  aircraft === 'ATR72' ? 18 : aircraft === 'B789' ? 40 : 30;

export function ticketInfo(
  origin: string,
  dest: string,
  dateKey: string,
  aircraft: AircraftId,
): TicketInfo {
  const h = hash(`${origin}-${dest}-${dateKey}`);
  const letters = cabinLayout(aircraft).filter(Boolean);
  const row = 1 + ((h >>> 12) % cabinRows(aircraft));
  const window = (h >>> 20) % 2 === 0 ? letters[0] : letters[letters.length - 1];
  return {
    airline: AIRLINES[h % AIRLINES.length] ?? AIRLINES[0],
    flightNo: String(100 + ((h >>> 3) % 900)),
    gate: `${'ABCDEF'[(h >>> 8) % 6] ?? 'A'}${1 + ((h >>> 16) % 40)}`,
    seat: `${row}${window ?? 'A'}`,
  };
}

/** Types able to fly this distance, shortest-range first (spec §3.3: user may change the type). */
export const aircraftFor = (distanceNm: number): AircraftId[] =>
  Object.values(AIRCRAFT)
    .filter((a) => a.rangeNm >= distanceNm)
    .sort((a, b) => a.rangeNm - b.rangeNm)
    .map((a) => a.id);

/** Decorative barcode: bar widths (1–3) from a hash. Not a real symbology. */
export function barcodeBars(seed: string, count = 48): number[] {
  let h = hash(seed);
  return Array.from({ length: count }, () => {
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
    return 1 + (h % 3);
  });
}

export const dateKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
