import { Map as MapLibreMap, setWorkerUrl } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { foldCreditsLater, keepLayer, mapLocale, STYLE_URL } from './style';

setWorkerUrl(workerUrl);

export type SceneryMode = 'globe' | 'city';
const VIEW: Record<SceneryMode, { zoom: number; pitch: number; degPerSec: number }> = {
  globe: { zoom: 2.3, pitch: 20, degPerSec: 2 },
  city: { zoom: 14.2, pitch: 62, degPerSec: 3 },
};
/** Background scenery is ambient: a slow 15 fps step, not a continuous render loop (spec §8). */
const STEP_MS = 1000 / 15;

/** Non-interactive background map turning slowly around a point (terminal globe, layover city). */
export function createSceneryMap(
  container: HTMLElement,
  at: { lat: number; lon: number },
  mode: SceneryMode,
): () => void {
  const v = VIEW[mode];
  const map = new MapLibreMap({
    container,
    center: [at.lon, at.lat],
    zoom: v.zoom,
    pitch: v.pitch,
    bearing: 0,
    interactive: false,
    attributionControl: { compact: true },
    locale: mapLocale(),
    pixelRatio: Math.min(window.devicePixelRatio, 1.5),
  });
  // Decorative: screen readers skip the picture; the credits stay reachable.
  map.getCanvasContainer().setAttribute('aria-hidden', 'true');
  const cancelFold = foldCreditsLater(container);
  map.setStyle(STYLE_URL, {
    transformStyle: (_prev, next) => ({
      ...next,
      projection: { type: 'globe' },
      sources: {
        ...next.sources,
        here: { type: 'geojson', data: { type: 'Point', coordinates: [at.lon, at.lat] } },
      },
      layers: [
        ...next.layers.filter(keepLayer),

        {
          id: 'here',
          type: 'circle',
          source: 'here',
          paint: {
            'circle-radius': mode === 'globe' ? 6 : 0,
            'circle-color': '#ffb547',
            'circle-stroke-color': '#0b1220',
            'circle-stroke-width': 2,
          },
        },
      ],
    }),
  });

  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const start = performance.now();
  const timer = still
    ? undefined
    : setInterval(() => {
        if (document.hidden) return;
        map.jumpTo({ bearing: (((performance.now() - start) / 1000) * v.degPerSec) % 360 });
      }, STEP_MS);

  return () => {
    clearInterval(timer);
    cancelFold();
    map.remove();
  };
}
