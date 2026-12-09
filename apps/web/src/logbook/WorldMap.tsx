import { intermediatePoint } from '@skyfocus/flight-core';
import { Map as MapLibreMap, setWorkerUrl } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { useEffect, useRef } from 'react';
import type { LogEntry } from './entry';
import { t } from '../i18n';
import { mapLocale } from '../map/style';

setWorkerUrl(workerUrl);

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
        style: 'https://tiles.openfreemap.org/styles/liberty',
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
    map.on('style.load', () => {
      map.setProjection({ type: 'globe' });
      map.addSource('flights', {
        type: 'geojson',
        data: {
          type: 'FeatureCollection',
          features: flown.map((e) => ({
            type: 'Feature',
            properties: { done: e.status === 'completed' },
            geometry: { type: 'LineString', coordinates: arc(e) },
          })),
        },
      });
      map.addSource('airports', {
        type: 'geojson',
        data: {
          type: 'FeatureCollection',
          features: [...airports.values()].map((a) => ({
            type: 'Feature',
            properties: { iata: a.iata },
            geometry: { type: 'Point', coordinates: [a.lon, a.lat] },
          })),
        },
      });
      map.addLayer({
        id: 'flights',
        type: 'line',
        source: 'flights',
        paint: {
          'line-color': ['case', ['get', 'done'], '#ea580c', '#64748b'],
          'line-width': 2.5,
          'line-opacity': 0.9,
        },
      });
      map.addLayer({
        id: 'airports',
        type: 'circle',
        source: 'airports',
        paint: {
          'circle-radius': 5,
          'circle-color': '#ffb547',
          'circle-stroke-color': '#0b1220',
          'circle-stroke-width': 1.5,
        },
      });
      map.addLayer({
        id: 'airport-codes',
        type: 'symbol',
        source: 'airports',
        layout: {
          'text-field': ['get', 'iata'],
          'text-font': ['Noto Sans Bold'],
          'text-size': 12,
          'text-offset': [0, 1.1],
        },
        paint: { 'text-color': '#0b1220', 'text-halo-color': '#fff', 'text-halo-width': 1.5 },
      });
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
