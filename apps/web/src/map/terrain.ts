import { addProtocol } from 'maplibre-gl';

const SOURCE = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium';
export const TERRAIN_TILES = 'terrarium-land://{z}/{x}/{y}';

/**
 * Terrarium tiles include bathymetry (ocean floor down to −10 km). Draped water then renders kilometres
 * below sea level and tile seams show as black streaks, so every elevation below 0 m becomes 0 m.
 * shortcut: also flattens the few land areas below sea level (AMS −3 m, Dead Sea); fine at map scale.
 */
export function clampBelowSeaLevel(rgba: Uint8ClampedArray): void {
  for (let i = 0; i < rgba.length; i += 4) {
    // Terrarium: h = R·256 + G + B/256 − 32768, so h < 0 ⇔ R < 128.
    if ((rgba[i] ?? 128) < 128) {
      rgba[i] = 128;
      rgba[i + 1] = 0;
      rgba[i + 2] = 0;
    }
  }
}

let registered = false;
export function registerTerrainProtocol(): void {
  if (registered) return;
  registered = true;
  addProtocol('terrarium-land', async (params, abort) => {
    const path = params.url.replace('terrarium-land://', '');
    // Not aborted with the tile: the download still lands in the browser cache for later (D27).
    const res = await fetch(`${SOURCE}/${path}.png`);
    if (!res.ok) throw new Error(`terrain ${path}: HTTP ${res.status}`);
    const blob = await res.blob();
    if (abort.signal.aborted) throw new DOMException('aborted', 'AbortError');
    const bmp = await createImageBitmap(blob);
    try {
      const canvas = new OffscreenCanvas(bmp.width, bmp.height);
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('2d canvas unavailable');
      ctx.drawImage(bmp, 0, 0);
      const img = ctx.getImageData(0, 0, bmp.width, bmp.height);
      clampBelowSeaLevel(img.data);
      ctx.putImageData(img, 0, 0);
      return { data: await createImageBitmap(canvas) };
    } finally {
      bmp.close();
    }
  });
}
