import { addProtocol } from 'maplibre-gl';

let registered = false;

/**
 * Exact fingerprint of Esri World Imagery's 2,521-byte "Map data not yet available" JPEG returned
 * for z14+ tiles over open ocean. Returning a 1×1 transparent PNG lets the underlying z0–z8
 * ocean bathymetry base layer show through seamlessly with zero grey placeholder tiles or 404s.
 */
const ESRI_PLACEHOLDER_LEN = 2521;
const ESRI_PLACEHOLDER_SIG = [222, 24, 230, 246, 181, 227, 221, 152] as const;
const ESRI_PLACEHOLDER_OFFSET = 1200;

export function isEsriPlaceholder(buf: ArrayBuffer): boolean {
  if (buf.byteLength !== ESRI_PLACEHOLDER_LEN) return false;
  const view = new Uint8Array(buf, ESRI_PLACEHOLDER_OFFSET, ESRI_PLACEHOLDER_SIG.length);
  for (let i = 0; i < ESRI_PLACEHOLDER_SIG.length; i++) {
    if (view[i] !== ESRI_PLACEHOLDER_SIG[i]) return false;
  }
  return true;
}

/** Minimal valid 1×1 fully transparent PNG (67 bytes). */
const TRANSPARENT_PNG = new Uint8Array([
  137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0,
  0, 31, 21, 196, 137, 0, 0, 0, 11, 73, 68, 65, 84, 120, 156, 99, 96, 0, 2, 0, 0, 5, 0, 1, 13, 10,
  45, 180, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
]);

/**
 * MapLibre cancels a tile download as soon as the tile leaves the view. Turning the camera cancels
 * most of them, so the same tiles are fetched again and again and the ground shows holes (D27).
 * Tiles behind this protocol finish downloading anyway: MapLibre ignores the late result, but the
 * tile is then in the browser cache when it comes back into view. Also masks Esri ocean
 * placeholders transparently. Returns the URL template to use.
 */
export function keepTiles(url: string): string {
  if (!registered) {
    registered = true;
    addProtocol('keep', async (params) => {
      // No abort signal on purpose: see above.
      const res = await fetch(params.url.replace('keep://', 'https://'));
      if (!res.ok) throw new Error(`tile ${params.url}: HTTP ${res.status}`);
      const buf = await res.arrayBuffer();
      if (isEsriPlaceholder(buf)) return { data: TRANSPARENT_PNG.slice().buffer };
      return { data: buf };
    });
  }
  return url.replace('https://', 'keep://');
}
