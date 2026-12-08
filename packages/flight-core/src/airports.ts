export interface Runway {
  /** Runway end designator, e.g. "35L". */
  ident: string;
  /** Threshold (runway end) position. Displaced thresholds are ignored. */
  lat: number;
  lon: number;
  headingDegT: number;
  lengthFt: number;
  elevationFt: number;
}

export interface Airport {
  iata: string;
  icao: string;
  name: string;
  city: string;
  /** ISO 3166-1 alpha-2 */
  country: string;
  /** OurAirports continent code: AF AN AS EU NA OC SA */
  continent: string;
  lat: number;
  lon: number;
  elevationFt: number;
  /** IANA time zone, e.g. "Europe/Istanbul". */
  tz: string;
  /** One entry per usable runway end; may be empty when OurAirports lacks threshold coordinates. */
  runways: Runway[];
}

/** Compact on-the-wire form of `airports.min.json` (keys cost ~40% of the file). */
export type RunwayTuple = [
  ident: string,
  lat: number,
  lon: number,
  hdg: number,
  lenFt: number,
  elevFt: number,
];
export type AirportTuple = [
  iata: string,
  icao: string,
  name: string,
  city: string,
  country: string,
  continent: string,
  lat: number,
  lon: number,
  elevFt: number,
  runways: RunwayTuple[],
  /** IANA time zone (build-time lookup, see DATA_SOURCES). */
  tz: string,
];

export const AIRPORTS_FORMAT_VERSION = 2;

export interface AirportsFile {
  v: typeof AIRPORTS_FORMAT_VERSION;
  /** Source snapshot date, YYYY-MM-DD */
  source: string;
  airports: AirportTuple[];
}

export function decodeAirports(file: unknown): Airport[] {
  if (
    typeof file !== 'object' ||
    file === null ||
    (file as { v?: unknown }).v !== AIRPORTS_FORMAT_VERSION ||
    !Array.isArray((file as { airports?: unknown }).airports)
  ) {
    throw new Error('airports.min.json: unsupported format');
  }
  return (file as AirportsFile).airports.map(
    ([iata, icao, name, city, country, continent, lat, lon, elevationFt, rws, tz]) => ({
      iata,
      icao,
      name,
      city,
      country,
      continent,
      lat,
      lon,
      elevationFt,
      tz,
      runways: rws.map(([ident, rlat, rlon, headingDegT, lengthFt, relev]) => ({
        ident,
        lat: rlat,
        lon: rlon,
        headingDegT,
        lengthFt,
        elevationFt: relev,
      })),
    }),
  );
}
