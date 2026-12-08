// npm run data:build — OurAirports (Public Domain) → apps/web/public/data/airports.min.json
// Time zones: timezone-boundary-builder (ODbL) via @photostructure/tz-lookup — see DATA_SOURCES.md.
// Raw CSVs are cached in data/raw (gitignored); delete them to refresh the snapshot.
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type {
  AirportTuple,
  AirportsFile,
  RunwayTuple,
} from '../../packages/flight-core/src/airports.ts';
import tzlookup from '@photostructure/tz-lookup';
import { parseCsv } from './csv.ts';

const root = resolve(import.meta.dirname, '../..');
const rawDir = `${root}/data/raw`;
const outFile = `${root}/apps/web/public/data/airports.min.json`;
const BASE = 'https://davidmegginson.github.io/ourairports-data';
const SIZE_BUDGET = 1.5 * 1024 * 1024;

async function load(name: string): Promise<Record<string, string>[]> {
  const file = `${rawDir}/${name}.csv`;
  if (!existsSync(file)) {
    const res = await fetch(`${BASE}/${name}.csv`);
    if (!res.ok) throw new Error(`${name}.csv: HTTP ${res.status}`);
    writeFileSync(file, await res.text());
  }
  return parseCsv(readFileSync(file, 'utf8'));
}

const num = (s: string | undefined): number | null => {
  if (s === undefined || s.trim() === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};
const round = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d;
const toRad = (d: number) => (d * Math.PI) / 180;

function bearing(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const y = Math.sin(toRad(lon2 - lon1)) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(toRad(lon2 - lon1));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

mkdirSync(rawDir, { recursive: true });
const airportsCsv = await load('airports');
const runwaysCsv = await load('runways');
const snapshot = statSync(`${rawDir}/airports.csv`).mtime.toISOString().slice(0, 10);

const runwaysByAirport = new Map<string, RunwayTuple[]>();
let droppedRunways = 0;
for (const r of runwaysCsv) {
  if (r.closed === '1') continue;
  const ends = (['le', 'he'] as const).map((e) => ({
    ident: r[`${e}_ident`] ?? '',
    lat: num(r[`${e}_latitude_deg`]),
    lon: num(r[`${e}_longitude_deg`]),
    hdg: num(r[`${e}_heading_degT`]),
    elev: num(r[`${e}_elevation_ft`]),
  }));
  const [le, he] = ends;
  const len = num(r.length_ft);
  if (
    !le ||
    !he ||
    le.lat === null ||
    le.lon === null ||
    he.lat === null ||
    he.lon === null ||
    !len
  ) {
    droppedRunways++;
    continue;
  }
  const list = runwaysByAirport.get(r.airport_ident ?? '') ?? [];
  for (const [a, b] of [
    [le, he],
    [he, le],
  ] as const) {
    if (a.lat === null || a.lon === null || b.lat === null || b.lon === null) continue;
    const hdg = a.hdg ?? bearing(a.lat, a.lon, b.lat, b.lon);
    list.push([
      a.ident,
      round(a.lat, 5),
      round(a.lon, 5),
      round(hdg, 1),
      Math.round(len),
      a.elev ?? NaN,
    ]);
  }
  runwaysByAirport.set(r.airport_ident ?? '', list);
}

const airports: AirportTuple[] = [];
for (const a of airportsCsv) {
  if (a.type !== 'large_airport' && a.type !== 'medium_airport') continue;
  const iata = (a.iata_code ?? '').trim();
  const lat = num(a.latitude_deg);
  const lon = num(a.longitude_deg);
  if (!/^[A-Z0-9]{3}$/.test(iata) || lat === null || lon === null) continue;
  const elev = Math.round(num(a.elevation_ft) ?? 0);
  const rws = (runwaysByAirport.get(a.ident ?? '') ?? []).map((t): RunwayTuple => [
    t[0],
    t[1],
    t[2],
    t[3],
    t[4],
    Number.isNaN(t[5]) ? elev : Math.round(t[5]),
  ]);
  airports.push([
    iata,
    a.icao_code || a.gps_code || a.ident || '',
    a.name ?? '',
    a.municipality ?? '',
    a.iso_country ?? '',
    a.continent ?? '',
    round(lat, 5),
    round(lon, 5),
    elev,
    rws,
    tzlookup(lat, lon),
  ]);
}
airports.sort((x, y) => x[0].localeCompare(y[0]));

const file: AirportsFile = { v: 2, source: snapshot, airports };
const json = JSON.stringify(file);
mkdirSync(resolve(outFile, '..'), { recursive: true });
writeFileSync(outFile, json);

const noRunway = airports.filter((a) => a[9].length === 0).length;
console.log(
  `${airports.length} airports, ${noRunway} without runway thresholds, ${droppedRunways} runways dropped (no coords), ` +
    `${(json.length / 1024).toFixed(0)} KB`,
);
if (json.length > SIZE_BUDGET) {
  throw new Error(`airports.min.json is over the 1.5 MB budget — split by region (spec §3.1)`);
}
