/// <reference lib="webworker" />
import {
  decodeAirports,
  findDepartures,
  haversineNm,
  type Airport,
  type Departure,
  type DepartureQuery,
} from '@skyfocus/flight-core';
import { buildIndex, searchAirports, type AirportIndex } from './search';

export type SearchRequest =
  | { id: number; type: 'search'; query: string; limit?: number }
  | { id: number; type: 'get'; iata: string[] }
  | { id: number; type: 'departures'; origin: string; query: DepartureQuery }
  | { id: number; type: 'nearest'; lat: number; lon: number };
export type SearchResponse =
  | { id: number; airports: Airport[] }
  | { id: number; departures: Departure[] }
  | { id: number; error: string };

declare const self: DedicatedWorkerGlobalScope;

let ready: Promise<{
  airports: Airport[];
  index: AirportIndex;
  byIata: Map<string, Airport>;
}> | null = null;

function load() {
  ready ??= fetch(`${import.meta.env.BASE_URL}data/airports.min.json`)
    .then((r) => {
      if (!r.ok) throw new Error(`airports.min.json: HTTP ${r.status}`);
      return r.json() as Promise<unknown>;
    })
    .then((json) => {
      const airports = decodeAirports(json);
      return {
        airports,
        index: buildIndex(airports),
        byIata: new Map(airports.map((a) => [a.iata, a])),
      };
    });
  return ready;
}

self.onmessage = async ({ data }: MessageEvent<SearchRequest>) => {
  try {
    const { airports: all, index, byIata } = await load();
    if (data.type === 'departures') {
      const origin = byIata.get(data.origin);
      const departures = origin ? findDepartures(origin, all, data.query) : [];
      self.postMessage({ id: data.id, departures } satisfies SearchResponse);
      return;
    }
    if (data.type === 'nearest') {
      let best: Airport | undefined;
      let bestNm = Infinity;
      for (const a of all) {
        const d = haversineNm(a, data);
        if (d < bestNm) [best, bestNm] = [a, d];
      }
      self.postMessage({ id: data.id, airports: best ? [best] : [] } satisfies SearchResponse);
      return;
    }
    const airports =
      data.type === 'search'
        ? searchAirports(index, data.query, data.limit)
        : data.iata.flatMap((c) => byIata.get(c.toUpperCase()) ?? []);
    self.postMessage({ id: data.id, airports } satisfies SearchResponse);
  } catch (e) {
    ready = null; // allow a retry after a network failure
    self.postMessage({ id: data.id, error: String(e) } satisfies SearchResponse);
  }
};
