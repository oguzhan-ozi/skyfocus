import { Geodesic } from 'geographiclib-geodesic';

/** Lat/lon in degrees. */
export interface LatLon {
  lat: number;
  lon: number;
}

export const M_PER_NM = 1852;
const WGS84 = Geodesic.WGS84;

/** WGS84 (Karney) geodesic distance in nautical miles. */
export function distanceNm(a: LatLon, b: LatLon): number {
  return (WGS84.Inverse(a.lat, a.lon, b.lat, b.lon, Geodesic.DISTANCE).s12 ?? NaN) / M_PER_NM;
}

/** WGS84 initial bearing a → b, degrees [0, 360). */
export function initialBearing(a: LatLon, b: LatLon): number {
  return norm360(WGS84.Inverse(a.lat, a.lon, b.lat, b.lon, Geodesic.AZIMUTH).azi1 ?? NaN);
}

/** Point at `fraction` (0..1) of the geodesic a → b. */
export function intermediatePoint(a: LatLon, b: LatLon, fraction: number): LatLon {
  const line = WGS84.InverseLine(a.lat, a.lon, b.lat, b.lon);
  const p = line.Position(line.s13 * fraction, Geodesic.LATITUDE | Geodesic.LONGITUDE);
  return { lat: p.lat2 ?? NaN, lon: normLon(p.lon2 ?? NaN) };
}

export function destinationPoint(p: LatLon, bearingDeg: number, distNm: number): LatLon {
  const r = WGS84.Direct(p.lat, p.lon, bearingDeg, distNm * M_PER_NM);
  return { lat: r.lat2 ?? NaN, lon: normLon(r.lon2 ?? NaN) };
}

/** Haversine distance in nm — quick estimates/filters only (≤ 0.5 % off). */
export function haversineNm(a: LatLon, b: LatLon): number {
  return sph.dist(a, b) / M_PER_NM;
}

export const norm360 = (d: number) => ((d % 360) + 360) % 360;
export const normLon = (d: number) => norm360(d + 180) - 180;
/** Signed smallest difference b − a in degrees, (−180, 180]. */
export const angleDiff = (a: number, b: number) => {
  const d = norm360(b - a);
  return d > 180 ? d - 360 : d;
};

const R = 6_371_008.8;
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

/**
 * Spherical helpers for the per-second simulation loop (cheap, antimeridian/pole safe).
 * Sphere vs. ellipsoid differs ≤ 0.5 %; the simulator is self-consistent, public distances use WGS84.
 */
export const sph = {
  dist(a: LatLon, b: LatLon): number {
    const dLat = rad(b.lat - a.lat);
    const dLon = rad(b.lon - a.lon);
    const h =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  },
  bearing(a: LatLon, b: LatLon): number {
    const y = Math.sin(rad(b.lon - a.lon)) * Math.cos(rad(b.lat));
    const x =
      Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) -
      Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lon - a.lon));
    return norm360(deg(Math.atan2(y, x)));
  },
  move(p: LatLon, bearingDeg: number, distM: number): LatLon {
    const d = distM / R;
    const b = rad(bearingDeg);
    const lat1 = rad(p.lat);
    const lat2 = Math.asin(
      Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(b),
    );
    const lon2 =
      rad(p.lon) +
      Math.atan2(
        Math.sin(b) * Math.sin(d) * Math.cos(lat1),
        Math.cos(d) - Math.sin(lat1) * Math.sin(lat2),
      );
    return { lat: deg(lat2), lon: normLon(deg(lon2)) };
  },
  /** Cross-track (m, + = right of a→b) and along-track (m) of p relative to great circle a→b. */
  track(a: LatLon, b: LatLon, p: LatLon): { xt: number; at: number } {
    const d13 = sph.dist(a, p) / R;
    const dTheta = rad(sph.bearing(a, p) - sph.bearing(a, b));
    const xt = Math.asin(Math.sin(d13) * Math.sin(dTheta));
    const at =
      Math.acos(Math.max(-1, Math.min(1, Math.cos(d13) / Math.cos(xt)))) *
      Math.sign(Math.cos(dTheta));
    return { xt: xt * R, at: at * R };
  },
};
