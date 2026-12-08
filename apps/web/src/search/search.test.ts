import { decodeAirports, type Airport } from '@skyfocus/flight-core';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { normalize } from './normalize';
import { buildIndex, searchAirports } from './search';

const airports: Airport[] = decodeAirports(
  JSON.parse(
    readFileSync(resolve(import.meta.dirname, '../../public/data/airports.min.json'), 'utf8'),
  ),
);
const index = buildIndex(airports);
const top = (q: string, n = 3) => searchAirports(index, q, n).map((a) => a.iata);

describe('normalize', () => {
  it('folds Turkish and other diacritics regardless of case', () => {
    for (const s of ['İstanbul', 'ISTANBUL', 'istanbul', 'ıstanbul', 'İSTANBUL']) {
      expect(normalize(s)).toBe('istanbul');
    }
    expect(normalize('Sabiha Gökçen')).toBe('sabiha gokcen');
    expect(normalize('Şanlıurfa–GAP')).toBe('sanliurfa gap');
    expect(normalize('Zürich')).toBe('zurich');
  });
});

describe('searchAirports (real data)', () => {
  it('exact IATA / ICAO wins', () => {
    expect(top('ist', 1)).toEqual(['IST']);
    expect(top('LTAI', 1)).toEqual(['AYT']);
  });

  it('is Turkish-insensitive: "istanbul" = "İstanbul"; IST, SAW (and ISL Atatürk) on top', () => {
    for (const q of ['istanbul', 'İSTANBUL', 'ıstanbul']) {
      expect(top(q, 3).sort()).toEqual(['ISL', 'IST', 'SAW']);
    }
    expect(top('istanbul', 1)).toEqual(['IST']); // longest runway breaks the tie
  });

  it('matches name words and multi-token queries', () => {
    expect(top('gokcen', 1)).toEqual(['SAW']);
    expect(top('sabiha gökçen', 1)).toEqual(['SAW']);
  });

  it('tolerates typos', () => {
    expect(top('istnbul', 2)).toContain('IST');
    expect(top('antlya', 1)).toEqual(['AYT']);
  });

  it('matches country names in Turkish and English', () => {
    expect(searchAirports(index, 'türkiye', 50).every((a) => a.country === 'TR')).toBe(true);
    // CLDR names Turkey "Türkiye" in English too, so test with another country.
    expect(searchAirports(index, 'almanya', 20).every((a) => a.country === 'DE')).toBe(true);
    expect(searchAirports(index, 'germany', 20).every((a) => a.country === 'DE')).toBe(true);
  });

  it('returns nothing for empty / junk queries', () => {
    expect(top('')).toEqual([]);
    expect(top('zzzzqqq')).toEqual([]);
  });
});
