import { addProtocol } from 'maplibre-gl';

/** NASA GIBS VIIRS Black Marble (city lights), public domain, native z8. */
const VIIRS_BASE =
  'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8';

export const NIGHT_LIGHTS_TILES = 'night-lights://{z}/{y}/{x}';

/**
 * Transforms an opaque NASA VIIRS Black Marble RGBA buffer in-place into realistic transparent
 * warm city-light emission:
 * - Dark / unlit ocean & rural pixels become fully transparent (alpha = 0) so moonlit coastlines
 *   and terrain remain visible underneath with zero rectangular tile seams.
 * - Lit areas follow a warm sodium-vapour → amber-gold → incandescent cream colour ramp.
 */
export function stylizeNightLights(rgba: Uint8ClampedArray): void {
  for (let i = 0; i < rgba.length; i += 4) {
    const r = rgba[i] ?? 0;
    const g = rgba[i + 1] ?? 0;
    const b = rgba[i + 2] ?? 0;
    // Perceived luminance normalized to [0, 1]
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    if (lum <= 0.055) {
      rgba[i] = 0;
      rgba[i + 1] = 0;
      rgba[i + 2] = 0;
      rgba[i + 3] = 0;
      continue;
    }
    const t = Math.min(1, (lum - 0.055) / 0.945);
    // Warm colour temperature ramp: dim outskirts orange-amber → urban gold → bright cream core
    const cr = Math.min(255, Math.round(235 + 20 * t));
    const cg = Math.min(255, Math.round(118 + 124 * Math.pow(t, 0.72)));
    const cb = Math.min(255, Math.round(28 + 185 * Math.pow(t, 1.9)));
    const alpha = Math.min(255, Math.round(255 * Math.pow(t, 0.78)));
    rgba[i] = cr;
    rgba[i + 1] = cg;
    rgba[i + 2] = cb;
    rgba[i + 3] = alpha;
  }
}

let registered = false;

/**
 * Registers the `night-lights://` MapLibre protocol: fetches VIIRS Black Marble tiles, converts
 * luminance to warm transparent city glow, and composites a subtle soft bloom pass so z8 pixels
 * read as natural atmospheric light pollution rather than hard squares.
 */
export function registerNightLightsProtocol(): void {
  if (registered) return;
  registered = true;
  addProtocol('night-lights', async (params, abort) => {
    const path = params.url.replace('night-lights://', '');
    // Let the fetch finish into the browser/SW cache even if the camera turns away (D27).
    const res = await fetch(`${VIIRS_BASE}/${path}.png`);
    if (!res.ok) throw new Error(`night-lights ${path}: HTTP ${res.status}`);
    const blob = await res.blob();
    if (abort.signal.aborted) throw new DOMException('aborted', 'AbortError');
    const bmp = await createImageBitmap(blob);
    try {
      const w = bmp.width;
      const h = bmp.height;
      const src = new OffscreenCanvas(w, h);
      const sctx = src.getContext('2d', { willReadFrequently: true });
      if (!sctx) throw new Error('2d canvas unavailable');
      sctx.drawImage(bmp, 0, 0);
      const img = sctx.getImageData(0, 0, w, h);
      stylizeNightLights(img.data);
      sctx.putImageData(img, 0, 0);

      // Composite a soft outer light-pollution halo underneath the crisp city cores.
      // Slight 2 px overscan on the blur pass keeps tile edges from darkening into seams.
      const out = new OffscreenCanvas(w, h);
      const octx = out.getContext('2d');
      if (!octx) return { data: await createImageBitmap(src) };
      octx.save();
      octx.filter = 'blur(1.8px)';
      octx.globalAlpha = 0.65;
      octx.drawImage(src, -2, -2, w + 4, h + 4);
      octx.restore();
      octx.globalAlpha = 0.95;
      octx.drawImage(src, 0, 0);
      return { data: await createImageBitmap(out) };
    } finally {
      bmp.close();
    }
  });
}
