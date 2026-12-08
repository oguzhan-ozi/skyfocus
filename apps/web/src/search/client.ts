import type { Departure, DepartureQuery } from '@skyfocus/flight-core';
import type { SearchRequest, SearchResponse } from './search.worker';

type Pending = { resolve: (r: SearchResponse) => void; reject: (e: Error) => void };
type Request = SearchRequest extends infer R
  ? R extends SearchRequest
    ? Omit<R, 'id'>
    : never
  : never;

let worker: Worker | null = null;
const pending = new Map<number, Pending>();
let nextId = 1;

function call(req: Request): Promise<SearchResponse> {
  if (!worker) {
    worker = new Worker(new URL('./search.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<SearchResponse>) => {
      const p = pending.get(data.id);
      pending.delete(data.id);
      if ('error' in data) p?.reject(new Error(data.error));
      else p?.resolve(data);
    };
  }
  const id = nextId++;
  const w = worker;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    w.postMessage({ ...req, id } as SearchRequest);
  });
}

const airportsOf = (r: SearchResponse) => ('airports' in r ? r.airports : []);

/** Turkish-insensitive fuzzy airport search, run off the main thread. */
export const searchAirports = (query: string, limit?: number) =>
  call(limit === undefined ? { type: 'search', query } : { type: 'search', query, limit }).then(
    airportsOf,
  );

export const getAirports = (iata: string[]) => call({ type: 'get', iata }).then(airportsOf);

/** Flights from `origin` (IATA) that last about `query.targetSec`. */
export const findDepartures = (origin: string, query: DepartureQuery): Promise<Departure[]> =>
  call({ type: 'departures', origin, query }).then((r) => ('departures' in r ? r.departures : []));

/** The airport closest to a position (where a live flight actually landed). */
export const nearestAirport = (lat: number, lon: number) =>
  call({ type: 'nearest', lat, lon }).then((r) => airportsOf(r)[0] ?? null);
