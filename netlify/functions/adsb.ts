import { fromUpstream } from '../../apps/web/src/live/schema.ts';

/**
 * The only server code: a CORS-less adsb.lol (ODbL, 500 req/day/IP, no CORS) behind our own origin.
 * Requests are snapped to a coarse grid and cached at Netlify's CDN, so many users looking at the
 * same area share one upstream call. Output is validated and trimmed (see live/schema.ts).
 */
const UPSTREAM = 'https://api.adsb.lol/v2';
const RADII_NM = [50, 100, 250];
const GRID_DEG = 0.5;

export type ProxyQuery =
  { kind: 'hex'; hex: string } | { kind: 'area'; lat: number; lon: number; r: number };

/** Parses and normalises the query; null = bad request. Pure, so it is unit-tested. */
export function parseQuery(params: URLSearchParams): ProxyQuery | null {
  const hex = params.get('hex');
  if (hex !== null) return /^[0-9a-f]{6}$/.test(hex) ? { kind: 'hex', hex } : null;
  const lat = Number(params.get('lat'));
  const lon = Number(params.get('lon'));
  const r = Number(params.get('r') ?? 100);
  if (!params.has('lat') || !params.has('lon')) return null;
  if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && r > 0)) return null;
  const snap = (v: number) => Math.round(v / GRID_DEG) * GRID_DEG;
  return {
    kind: 'area',
    lat: snap(lat),
    lon: snap(lon),
    r: RADII_NM.find((x) => x >= r) ?? 250,
  };
}

export const upstreamUrl = (q: ProxyQuery) =>
  q.kind === 'hex' ? `${UPSTREAM}/hex/${q.hex}` : `${UPSTREAM}/point/${q.lat}/${q.lon}/${q.r}`;

const json = (body: unknown, status: number, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers },
  });

export async function handle(url: URL, fetchImpl: typeof fetch = fetch): Promise<Response> {
  const q = parseQuery(url.searchParams);
  if (!q) return json({ error: 'bad query' }, 400);
  let res: Response;
  try {
    res = await fetchImpl(upstreamUrl(q), {
      headers: { Accept: 'application/json', 'User-Agent': 'SkyFocus (open-source focus timer)' },
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    return json({ error: 'upstream unreachable' }, 502);
  }
  if (res.status === 429) {
    const retry = res.headers.get('Retry-After') ?? '60';
    // Cache the refusal briefly too, so a crowd cannot keep hammering an exhausted quota.
    return json({ error: 'rate limited' }, 429, {
      'Retry-After': retry,
      'Netlify-CDN-Cache-Control': 'public, durable, s-maxage=60',
    });
  }
  if (!res.ok) return json({ error: `upstream ${res.status}` }, 502);
  try {
    const body = fromUpstream(await res.json());
    const ttl = q.kind === 'hex' ? 8 : 25;
    return json(body, 200, {
      'Cache-Control': 'public, max-age=0, must-revalidate',
      'Netlify-CDN-Cache-Control': `public, durable, s-maxage=${ttl}, stale-while-revalidate=30`,
    });
  } catch {
    return json({ error: 'upstream data invalid' }, 502);
  }
}

export default (req: Request) => handle(new URL(req.url));
