import { addProtocol } from 'maplibre-gl';

let registered = false;

/**
 * MapLibre cancels a tile download as soon as the tile leaves the view. Turning the camera cancels
 * most of them, so the same tiles are fetched again and again and the ground shows holes (D27).
 * Tiles behind this protocol finish downloading anyway: MapLibre ignores the late result, but the
 * tile is then in the browser cache when it comes back into view. Returns the URL template to use.
 */
export function keepTiles(url: string): string {
  if (!registered) {
    registered = true;
    addProtocol('keep', async (params) => {
      // No abort signal on purpose: see above.
      const res = await fetch(params.url.replace('keep://', 'https://'));
      if (!res.ok) throw new Error(`tile ${params.url}: HTTP ${res.status}`);
      return { data: await res.arrayBuffer() };
    });
  }
  return url.replace('https://', 'keep://');
}
