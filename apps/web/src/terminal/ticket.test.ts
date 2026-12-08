import { describe, expect, it } from 'vitest';
import { aircraftFor, barcodeBars, cabinLayout, ticketInfo } from './ticket';

describe('ticket', () => {
  it('is stable for the same route and day, and different for another day', () => {
    const a = ticketInfo('AYT', 'IST', '2026-12-04', 'A320N');
    expect(ticketInfo('AYT', 'IST', '2026-12-04', 'A320N')).toEqual(a);
    expect(ticketInfo('AYT', 'IST', '2026-12-05', 'A320N')).not.toEqual(a);
    expect(a.flightNo).toMatch(/^[1-9]\d{2}$/);
    expect(a.gate).toMatch(/^[A-F]([1-9]|[1-3]\d|40)$/);
  });

  it('gives a window seat that exists on the type', () => {
    for (const type of ['ATR72', 'A320N', 'B789'] as const) {
      for (const d of ['2026-01-01', '2026-01-02', '2026-01-03', '2026-01-04']) {
        const { seat } = ticketInfo('IST', 'LHR', d, type);
        const letters = cabinLayout(type).filter(Boolean);
        expect([letters[0], letters.at(-1)]).toContain(seat.slice(-1));
      }
    }
  });

  it('offers only types with enough range', () => {
    expect(aircraftFor(300)).toEqual(['ATR72', 'B738', 'A320N', 'A321N', 'B789']);
    expect(aircraftFor(5000)).toEqual(['B789']);
  });

  it('makes a deterministic decorative barcode', () => {
    expect(barcodeBars('X')).toEqual(barcodeBars('X'));
    expect(barcodeBars('X').every((w) => w >= 1 && w <= 3)).toBe(true);
  });
});
