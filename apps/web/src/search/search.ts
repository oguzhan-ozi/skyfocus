import type { Airport } from '@skyfocus/flight-core';
import { normalize } from './normalize';

interface Entry {
  airport: Airport;
  iata: string;
  icao: string;
  city: string;
  cityWords: string[];
  nameWords: string[];
  countryWords: string[];
  /** Longest runway in kft: tie-breaker that ranks major airports first. */
  size: number;
}

export type AirportIndex = Entry[];

const countryNames = ['tr', 'en'].map((l) => new Intl.DisplayNames([l], { type: 'region' }));

export function buildIndex(airports: Airport[]): AirportIndex {
  return airports.map((a) => {
    const city = normalize(a.city);
    const country = countryNames.map((d) => d.of(a.country) ?? '').join(' ');
    return {
      airport: a,
      iata: a.iata.toLowerCase(),
      icao: a.icao.toLowerCase(),
      city,
      cityWords: city.split(' '),
      nameWords: normalize(a.name).split(' '),
      countryWords: normalize(country).split(' '),
      size: Math.max(0, ...a.runways.map((r) => r.lengthFt)) / 1000,
    };
  });
}

/** Levenshtein distance with early exit once it exceeds `max`. */
function withinEdits(a: string, b: string, max: number): boolean {
  if (Math.abs(a.length - b.length) > max) return false;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const v = Math.min(
        (prev[j] ?? 0) + 1,
        (cur[j - 1] ?? 0) + 1,
        (prev[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      cur.push(v);
      rowMin = Math.min(rowMin, v);
    }
    if (rowMin > max) return false;
    prev = cur;
  }
  return (prev[b.length] ?? Infinity) <= max;
}

const startsAny = (words: string[], t: string) => words.some((w) => w.startsWith(t));

function scoreToken(e: Entry, t: string): number {
  if (t === e.iata) return 1000;
  if (t === e.icao) return 900;
  if (e.city.startsWith(t)) return 500;
  if (startsAny(e.cityWords, t)) return 400;
  if (startsAny(e.nameWords, t)) return 300;
  if (startsAny(e.countryWords, t)) return 150;
  if (e.city.includes(t) || e.nameWords.some((w) => w.includes(t))) return 100;
  if (t.length >= 4) {
    // Typo tolerance against the same-length word prefix: "istnbul" → "istanbul".
    const max = t.length >= 7 ? 2 : 1;
    const fuzzy = (w: string) =>
      withinEdits(t, w.slice(0, t.length + 1), max) || withinEdits(t, w, max);
    if (e.cityWords.some(fuzzy) || e.nameWords.some(fuzzy)) return 50;
  }
  return 0;
}

/** Every query token must match some field; results ranked by total score, then airport size. */
export function searchAirports(index: AirportIndex, query: string, limit = 20): Airport[] {
  const tokens = normalize(query).split(' ').filter(Boolean);
  if (tokens.length === 0) return [];
  const hits: { e: Entry; score: number }[] = [];
  for (const e of index) {
    let score = 0;
    for (const t of tokens) {
      const s = scoreToken(e, t);
      if (s === 0) {
        score = 0;
        break;
      }
      score += s;
    }
    if (score > 0) hits.push({ e, score: score + e.size });
  }
  return hits
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((h) => h.e.airport);
}
