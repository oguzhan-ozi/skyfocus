import { intermediatePoint } from '@skyfocus/flight-core';
import { Map as MapLibreMap, setWorkerUrl } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { useEffect, useRef } from 'react';
import type { LogEntry } from './entry';
import { t } from '../i18n';
import { keepLayer, mapLocale, STYLE_URL } from '../map/style';

setWorkerUrl(workerUrl);

const WORLD_SHADE = {
  type: 'Polygon' as const,
  coordinates: [
    [
      [-180, -85],
      [180, -85],
      [180, 85],
      [-180, 85],
      [-180, -85],
    ],
  ],
};

/** Great-circle arc with unwrapped longitudes, so the globe draws it across the antimeridian. */
function arc(e: LogEntry): [number, number][] {
  const pts: [number, number][] = [];
  let prev = e.origin.lon;
  for (let i = 0; i <= 48; i++) {
    const p = intermediatePoint(e.origin, e.dest, i / 48);
    let lon = p.lon;
    while (lon - prev > 180) lon -= 360;
    while (lon - prev < -180) lon += 360;
    pts.push([lon, p.lat]);
    prev = lon;
  }
  return pts;
}

/** "Benim dünyam" (spec §6.4): every flight as an arc, every airport as a dot. */
export default function WorldMap({ entries }: { entries: LogEntry[] }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const flown = entries.filter((e) => e.origin.iata !== e.dest.iata);
    const airports = new Map(entries.flatMap((e) => [e.origin, e.dest]).map((a) => [a.iata, a]));
    let map: MapLibreMap;
    try {
      map = new MapLibreMap({
        container: el,
        center: [
          airports.values().next().value?.lon ?? 29,
          airports.values().next().value?.lat ?? 41,
        ],
        zoom: 1.6,
        attributionControl: { compact: true },
        locale: mapLocale(),
      });
    } catch {
      el.textContent = t().logbook.worldNoGl;
      return;
    }
    map.setStyle(STYLE_URL, {
      transformStyle: (_prev, next) => ({
        ...next,
        projection: { type: 'globe' },
        sky: {
          'sky-color': '#050b18',
          'horizon-color': '#2b63b8',
          'fog-color': '#0a1428',
          'sky-horizon-blend': 0.55,
          'horizon-fog-blend': 0.65,
          'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 5, 0.9, 8, 0.2],
        },
        sources: {
          ...next.sources,
          'world-shade': { type: 'geojson', data: WORLD_SHADE },
          flights: {
            type: 'geojson',
            data: {
              type: 'FeatureCollection',
              features: flown.map((e) => ({
                type: 'Feature',
                properties: { done: e.status === 'completed' },
                geometry: { type: 'LineString', coordinates: arc(e) },
              })),
            },
          },
          airports: {
            type: 'geojson',
            data: {
              type: 'FeatureCollection',
              features: [...airports.values()].map((a) => ({
                type: 'Feature',
                properties: { iata: a.iata },
                geometry: { type: 'Point', coordinates: [a.lon, a.lat] },
              })),
            },
          },
        },
        layers: [
          ...next.layers.filter(keepLayer),
          {
            id: 'world-shade',
            type: 'fill',
            source: 'world-shade',
            paint: { 'fill-color': '#071124', 'fill-opacity': 0.52 },
          },
          {
            id: 'flights-glow',
            type: 'line',
            source: 'flights',
            paint: {
              'line-color': ['case', ['get', 'done'], '#ffb547', '#94a3b8'],
              'line-width': 7,
              'line-opacity': 0.32,
              'line-blur': 4,
            },
          },
          {
            id: 'flights',
            type: 'line',
            source: 'flights',
            paint: {
              'line-color': ['case', ['get', 'done'], '#ffb547', '#94a3b8'],
              'line-width': 2.2,
              'line-opacity': 0.95,
            },
          },
          {
            id: 'airports-glow',
            type: 'circle',
            source: 'airports',
            paint: {
              'circle-radius': 10,
              'circle-color': '#ffb547',
              'circle-opacity': 0.28,
              'circle-blur': 0.7,
            },
          },
          {
            id: 'airports',
            type: 'circle',
            source: 'airports',
            paint: {
              'circle-radius': 4.5,
              'circle-color': '#ffb547',
              'circle-stroke-color': '#0b1220',
              'circle-stroke-width': 1.5,
            },
          },
          {
            id: 'airport-codes',
            type: 'symbol',
            source: 'airports',
            layout: {
              'text-field': ['get', 'iata'],
              'text-font': ['Noto Sans Bold'],
              'text-size': 12,
              'text-offset': [0, 1.15],
            },
            paint: {
              'text-color': '#f8fafc',
              'text-halo-color': '#0b1220',
              'text-halo-width': 1.8,
            },
          },
        ],
      }),
    });
    return () => map.remove();
  }, [entries]);
  return (
    <div
      ref={ref}
      // Not "img": the globe inside pans, zooms and holds attribution links (axe nested-interactive).
      role="region"
      aria-label={t().logbook.world(entries.length)}
      className="h-[60vh] w-full overflow-hidden rounded-lg bg-[#0b1220]"
    />
  );
}
