import { describe, expect, it } from 'vitest';
import { setLang } from '../i18n';
import { backupFileName, makeBackup, parseBackup } from './backup';
import type { LogEntry } from './entry';

setLang('tr'); // the error messages below are asserted in Turkish

const e: LogEntry = {
  id: 'x-AYT-IST',
  mode: 'A',
  status: 'completed',
  origin: { iata: 'AYT', city: 'Antalya', country: 'TR', lat: 36.9, lon: 30.8 },
  dest: { iata: 'IST', city: 'İstanbul', country: 'TR', lat: 41.26, lon: 28.74 },
  aircraft: 'A320N',
  startedAt: 1,
  endedAt: 2,
  focusSec: 3600,
  distanceNm: 260,
  turbulence: 0,
};

describe('backup', () => {
  it('round-trips through JSON', () => {
    const b = makeBackup([e], [{ key: 'homeAirport', value: 'IST' }], '0.9.0');
    const r = parseBackup(JSON.stringify(b));
    expect(r.ok && r.backup.flights).toEqual([e]);
    expect(backupFileName(new Date(2026, 11, 4))).toBe('skyfocus-backup-2026-12-04.json');
  });

  it('rejects broken, foreign and future files with a readable message', () => {
    const bad = (x: string) => {
      const r = parseBackup(x);
      return r.ok ? '' : r.error;
    };
    expect(bad('{oops')).toMatch(/JSON/);
    expect(bad('{"hello":1}')).toMatch(/SkyFocus yedek/);
    expect(bad(JSON.stringify({ ...makeBackup([], [], '1'), schemaVersion: 99 }))).toMatch(/yeni/);
    const broken = makeBackup([{ ...e, focusSec: -5 }], [], '1');
    expect(bad(JSON.stringify(broken))).toMatch(/flights\.0\.focusSec/);
    expect(
      bad(JSON.stringify({ ...makeBackup([], [], '1'), settings: [{ key: 'evil', value: 1 }] })),
    ).toMatch(/bozuk/);
  });
});
