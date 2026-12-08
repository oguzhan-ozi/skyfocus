import { z } from 'zod';

/**
 * Shared by the Netlify proxy (validating adsb.lol) and the browser (validating the proxy):
 * bad or partial data is dropped per aircraft, it never breaks a flight (spec §3.4).
 */

/** adsb.lol v2 (readsb "aircraft.json" style); only the fields we use, everything else ignored. */
const upstreamAircraft = z.object({
  hex: z.string().regex(/^~?[0-9a-f]{6}$/i),
  flight: z.string().optional(),
  t: z.string().optional(),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  alt_baro: z.union([z.number(), z.literal('ground')]).optional(),
  alt_geom: z.number().optional(),
  gs: z.number().min(0).max(1000).optional(),
  track: z.number().optional(),
  true_heading: z.number().optional(),
  baro_rate: z.number().optional(),
  geom_rate: z.number().optional(),
  seen_pos: z.number().min(0).optional(),
});

export const upstreamResponse = z.object({
  now: z.number(),
  ac: z.array(z.unknown()).default([]),
});

export const liveAircraft = z.object({
  hex: z.string().regex(/^[0-9a-f]{6}$/),
  callsign: z.string().max(8),
  type: z.string().max(4),
  /** Epoch seconds of the position. */
  t: z.number(),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  altFt: z.number(),
  gsKt: z.number().min(0),
  trackDeg: z.number().min(0).max(360),
  vsFpm: z.number(),
  onGround: z.boolean(),
});
export type LiveAircraft = z.infer<typeof liveAircraft>;

export const proxyResponse = z.object({ now: z.number(), aircraft: z.array(z.unknown()) });

/** Keeps the valid aircraft of an adsb.lol response, in our compact shape. */
export function fromUpstream(json: unknown): { now: number; aircraft: LiveAircraft[] } {
  const r = upstreamResponse.parse(json);
  const nowSec = r.now / 1000;
  const aircraft = r.ac.flatMap((raw) => {
    const a = upstreamAircraft.safeParse(raw);
    // "~" hexes are non-ICAO (TIS-B) addresses: not a single trackable aircraft.
    if (!a.success) return [];
    const d = a.data;
    if (d.hex.startsWith('~') || d.gs === undefined) return [];
    const onGround = d.alt_baro === 'ground';
    const alt = typeof d.alt_baro === 'number' ? d.alt_baro : (d.alt_geom ?? 0);
    return [
      {
        hex: d.hex.toLowerCase(),
        callsign: (d.flight ?? '').trim().toUpperCase().slice(0, 8),
        type: (d.t ?? '').slice(0, 4),
        t: Math.round((nowSec - (d.seen_pos ?? 0)) * 10) / 10,
        lat: d.lat,
        lon: d.lon,
        altFt: onGround ? 0 : alt,
        gsKt: d.gs,
        trackDeg: (((d.track ?? d.true_heading ?? 0) % 360) + 360) % 360,
        vsFpm: onGround ? 0 : (d.baro_rate ?? d.geom_rate ?? 0),
        onGround,
      },
    ];
  });
  return { now: nowSec, aircraft };
}

/** Browser side: re-validates the proxy's answer the same way. */
export function fromProxy(json: unknown): { now: number; aircraft: LiveAircraft[] } {
  const r = proxyResponse.parse(json);
  return {
    now: r.now,
    aircraft: r.aircraft.flatMap((a) => {
      const p = liveAircraft.safeParse(a);
      return p.success ? [p.data] : [];
    }),
  };
}

/** adsbdb `/v0/callsign/<cs>`: origin/destination airports. */
const adsbdbAirport = z.object({
  iata_code: z.string().length(3),
  icao_code: z.string(),
});
export const adsbdbRoute = z.object({
  response: z.object({
    flightroute: z.object({
      callsign: z.string(),
      origin: adsbdbAirport,
      destination: adsbdbAirport,
    }),
  }),
});
