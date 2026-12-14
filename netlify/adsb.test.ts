import { describe, expect, it } from 'vitest';
import { handle, parseQuery, upstreamUrl } from './functions/adsb';

const q = (s: string) => parseQuery(new URLSearchParams(s));

// Synthetic adsb.lol v2 payload (shape as observed 2026-12-04; values invented).
const upstream = {
  now: 1_800_000_000_000,
  ac: [
    {
      hex: 'abc123',
      flight: 'TST123  ',
      t: 'A321',
      lat: 41.4,
      lon: 28.2,
      alt_baro: 11025,
      gs: 304,
      track: 232.7,
      baro_rate: -576,
      seen_pos: 0.4,
    },
    { hex: 'def456', flight: 'TST9', lat: 41.27, lon: 28.74, alt_baro: 'ground', gs: 3, track: 10 },
    { hex: '~1a2b3c', lat: 41, lon: 28, gs: 100 }, // TIS-B, not trackable
    { hex: 'bad', lat: 999, lon: 28 }, // invalid
    { hex: '0f0f0f', lat: 41, lon: 28 }, // no ground speed
  ],
};

describe('adsb proxy', () => {
  it('snaps areas to a 0.5° grid and fixed radii (shared CDN cache)', () => {
    expect(q('lat=41.27&lon=28.74&r=40')).toEqual({ kind: 'area', lat: 41.5, lon: 28.5, r: 50 });
    expect(q('lat=-33.9&lon=151.2&r=900')).toEqual({ kind: 'area', lat: -34, lon: 151, r: 250 });
    expect(upstreamUrl({ kind: 'area', lat: 41.5, lon: 28.5, r: 50 })).toBe(
      'https://api.adsb.lol/v2/point/41.5/28.5/50',
    );
  });

  it('rejects anything that is not a clean query', () => {
    expect(q('hex=ABC123')).toBeNull();
    expect(q('hex=abc12/')).toBeNull();
    expect(q('lat=95&lon=0')).toBeNull();
    expect(q('lat=41')).toBeNull();
    expect(q('')).toBeNull();
    expect(q('hex=abc123')).toEqual({ kind: 'hex', hex: 'abc123' });
  });

  it('validates and trims the upstream answer, dropping bad aircraft', async () => {
    const res = await handle(
      new URL('http://x/?lat=41&lon=28&r=50'),
      async () => new Response(JSON.stringify(upstream)),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('Netlify-CDN-Cache-Control')).toContain('s-maxage=25');
    const body = (await res.json()) as { aircraft: { hex: string; onGround: boolean }[] };
    expect(body.aircraft.map((a) => a.hex)).toEqual(['abc123', 'def456']);
    expect(body.aircraft[0]).toMatchObject({
      callsign: 'TST123',
      altFt: 11025,
      vsFpm: -576,
      t: 1_799_999_999.6,
    });
    expect(body.aircraft[1]).toMatchObject({ onGround: true, altFt: 0 });
  });

  it('passes 429 through with Retry-After, and maps failures to 502', async () => {
    const limited = await handle(
      new URL('http://x/?hex=abc123'),
      async () => new Response('', { status: 429, headers: { 'Retry-After': '120' } }),
    );
    expect(limited.status).toBe(429);
    expect(limited.headers.get('Retry-After')).toBe('120');
    const down = await handle(new URL('http://x/?hex=abc123'), async () => {
      throw new Error('offline');
    });
    expect(down.status).toBe(502);
    const junk = await handle(new URL('http://x/?hex=abc123'), async () => new Response('<html>'));
    expect(junk.status).toBe(502);
  });
});
