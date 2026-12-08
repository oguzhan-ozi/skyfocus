import type { FlightPlan } from '@skyfocus/flight-core';

export interface RouteLine {
  t: number[];
  /** [lon, lat] with longitudes unwrapped (may exceed ±180) so lines never jump across the antimeridian. */
  coords: [number, number][];
}

/** Ground track of the plan, thinned to at most one point per `minStepSec`. */
export function routeLine(plan: FlightPlan, minStepSec = 15): RouteLine {
  const t: number[] = [];
  const coords: [number, number][] = [];
  let prevLon: number | null = null;
  let lastT = -Infinity;
  const s = plan.samples;
  s.forEach((p, i) => {
    if (p.t - lastT < minStepSec && i !== s.length - 1) return;
    let lon = p.lon;
    if (prevLon !== null) lon = prevLon + ((((lon - prevLon + 540) % 360) + 360) % 360) - 180;
    prevLon = lon;
    lastT = p.t;
    t.push(p.t);
    coords.push([lon, p.lat]);
  });
  return { t, coords };
}

/** Splits the route at time `now`, inserting the live position so both halves meet exactly. */
export function splitRoute(
  line: RouteLine,
  now: number,
  at: { lon: number; lat: number },
): { flown: [number, number][]; remaining: [number, number][] } {
  let i = 0;
  while (i < line.t.length && (line.t[i] ?? Infinity) <= now) i++;
  // Unwrap the live point next to its neighbour.
  const ref = line.coords[Math.max(0, i - 1)] ?? [at.lon, at.lat];
  const lon = ref[0] + ((((at.lon - ref[0] + 540) % 360) + 360) % 360) - 180;
  const here: [number, number] = [lon, at.lat];
  return { flown: [...line.coords.slice(0, i), here], remaining: [here, ...line.coords.slice(i)] };
}

/**
 * The route drawn as an SVG path fitted into w×h (equirectangular, x scaled by cos(mid-latitude)),
 * plus the fraction of its drawn length flown at plan time t — for the route-shaped progress bar.
 */
export function progressPath(line: RouteLine, w: number, h: number, pad = 4) {
  const lons = line.coords.map((c) => c[0]);
  const lats = line.coords.map((c) => c[1]);
  const k = Math.cos((((Math.min(...lats) + Math.max(...lats)) / 2) * Math.PI) / 180);
  const minX = Math.min(...lons) * k;
  const maxY = Math.max(...lats);
  const spanX = Math.max(1e-9, Math.max(...lons) * k - minX);
  const spanY = Math.max(1e-9, maxY - Math.min(...lats));
  const scale = Math.min((w - 2 * pad) / spanX, (h - 2 * pad) / spanY);
  const ox = (w - spanX * scale) / 2;
  const oy = (h - spanY * scale) / 2;
  const pts = line.coords.map(([lon, lat]): [number, number] => [
    ox + (lon * k - minX) * scale,
    oy + (maxY - lat) * scale,
  ]);
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1] ?? [0, 0];
    const [bx, by] = pts[i] ?? [0, 0];
    cum.push((cum[i - 1] ?? 0) + Math.hypot(bx - ax, by - ay));
  }
  const total = cum.at(-1) || 1;
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');
  const fractionAt = (t: number) => {
    let i = 0;
    while (i < line.t.length - 1 && (line.t[i + 1] ?? Infinity) <= t) i++;
    const t0 = line.t[i] ?? 0;
    const t1 = line.t[i + 1] ?? t0;
    const f = t1 > t0 ? Math.min(1, Math.max(0, (t - t0) / (t1 - t0))) : 0;
    return ((cum[i] ?? 0) + f * ((cum[i + 1] ?? cum[i] ?? 0) - (cum[i] ?? 0))) / total;
  };
  return { d, fractionAt };
}
