import { describe, expect, it } from 'vitest';
import { cuesBetween } from './cues';

describe('cuesBetween', () => {
  it('stays quiet while nothing changes', () => {
    expect(cuesBetween({ phase: 'CRUISE', belt: false }, { phase: 'CRUISE', belt: false })).toEqual(
      [],
    );
  });
  it('chimes when the seat-belt sign changes', () => {
    expect(cuesBetween({ phase: 'CLIMB', belt: true }, { phase: 'CLIMB', belt: false })).toEqual([
      'belt',
    ]);
  });
  it('announces cruise, descent and landing, not every phase', () => {
    expect(cuesBetween({ phase: 'CLIMB', belt: false }, { phase: 'CRUISE', belt: false })).toEqual([
      'cruise',
    ]);
    expect(
      cuesBetween({ phase: 'CRUISE', belt: false }, { phase: 'DESCENT', belt: false }),
    ).toEqual(['descent']);
    expect(cuesBetween({ phase: 'LANDING', belt: true }, { phase: 'TAXI_IN', belt: true })).toEqual(
      ['landed'],
    );
    expect(
      cuesBetween({ phase: 'TAXI_OUT', belt: true }, { phase: 'TAKEOFF', belt: true }),
    ).toEqual([]);
  });
  it('can ring and announce at once', () => {
    expect(
      cuesBetween({ phase: 'DESCENT', belt: false }, { phase: 'APPROACH', belt: true }),
    ).toEqual(['belt']);
    expect(cuesBetween({ phase: 'CLIMB', belt: true }, { phase: 'CRUISE', belt: false })).toEqual([
      'belt',
      'cruise',
    ]);
  });
});
