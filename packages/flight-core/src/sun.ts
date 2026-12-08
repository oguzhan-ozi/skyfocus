/**
 * Apparent solar position (low-precision almanac, ~0.01°/±1 min accuracy, plenty for lighting).
 * Source: U.S. Naval Observatory "Approximate Solar Coordinates" + standard alt/az conversion.
 */
export interface SunPosition {
  /** Degrees above the horizon (negative at night). */
  altitudeDeg: number;
  /** Degrees clockwise from true north. */
  azimuthDeg: number;
}

const RAD = Math.PI / 180;

export function sunPosition(epochMs: number, lat: number, lon: number): SunPosition {
  const d = epochMs / 86_400_000 + 2440587.5 - 2451545.0; // days since J2000.0
  const g = (357.529 + 0.98560028 * d) * RAD;
  const q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const e = (23.439 - 0.00000036 * d) * RAD;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gmstDeg = (18.697374558 + 24.06570982441908 * d) * 15;
  const ha = (gmstDeg + lon) * RAD - ra;
  const phi = lat * RAD;
  const alt = Math.asin(
    Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(ha),
  );
  const az = Math.atan2(
    -Math.sin(ha),
    Math.tan(dec) * Math.cos(phi) - Math.sin(phi) * Math.cos(ha),
  );
  return { altitudeDeg: alt / RAD, azimuthDeg: (((az / RAD) % 360) + 360) % 360 };
}
