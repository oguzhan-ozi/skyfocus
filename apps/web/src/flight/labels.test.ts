import { beforeEach, describe, expect, it } from 'vitest';
import { setLang } from '../i18n';
import { altitudeLabel, formatDuration, formatRemaining, localTime, seatbeltOn } from './labels';

describe('labels', () => {
  it('formats remaining time', () => {
    expect(formatRemaining(0)).toBe('0:00');
    expect(formatRemaining(59.2)).toBe('1:00');
    expect(formatRemaining(25 * 60)).toBe('25:00');
    expect(formatRemaining(3 * 3600 + 5 * 60 + 7)).toBe('3:05:07');
    expect(formatRemaining(-5)).toBe('0:00');
  });

  it('shows flight levels only in cruise', () => {
    expect(altitudeLabel(36000, 'CRUISE')).toBe('FL360');
    expect(altitudeLabel(4321, 'CLIMB')).toBe('4300 ft');
  });
});

describe('formatDuration / localTime', () => {
  beforeEach(() => setLang('tr'));
  it('speaks English too', () => {
    setLang('en');
    expect(formatDuration(48 * 60)).toBe('48 min');
    expect(formatDuration(3969)).toBe('1 h 06 min');
    expect(localTime(new Date(Date.UTC(2026, 0, 1, 12)), 'Europe/Istanbul')).toBe('15:00');
  });

  it('formats board durations', () => {
    expect(formatDuration(48 * 60)).toBe('48 dk');
    expect(formatDuration(3969)).toBe('1 sa 06 dk');
  });
  it('shows the airport wall clock and survives a bad zone', () => {
    const d = new Date('2026-12-04T12:00:00Z');
    expect(localTime(d, 'Europe/Istanbul')).toBe('15:00');
    expect(localTime(d, 'Asia/Kathmandu')).toBe('17:45');
    expect(localTime(d, 'Not/AZone')).toMatch(/^\d\d:\d\d$/);
  });
});

describe('seatbeltOn', () => {
  it('is off only well above the ground', () => {
    expect(seatbeltOn({ phase: 'TAXI_OUT', altFt: 200 })).toBe(true);
    expect(seatbeltOn({ phase: 'CLIMB', altFt: 6000 })).toBe(true);
    expect(seatbeltOn({ phase: 'CLIMB', altFt: 15000 })).toBe(false);
    expect(seatbeltOn({ phase: 'CRUISE', altFt: 36000 })).toBe(false);
    expect(seatbeltOn({ phase: 'APPROACH', altFt: 12000 })).toBe(true);
  });
});
