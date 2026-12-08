import { useEffect, useRef } from 'react';
import { createSceneryMap, type SceneryMode } from '../map/sceneryMap';

/** Lazy-loaded background (MapLibre chunk). Silent if WebGL or the tiles are unavailable. */
export default function Scenery({
  lat,
  lon,
  mode,
}: {
  lat: number;
  lon: number;
  mode: SceneryMode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    try {
      return createSceneryMap(ref.current, { lat, lon }, mode);
    } catch {
      return undefined; // background only: the screen works without it
    }
  }, [lat, lon, mode]);
  return (
    <div aria-hidden className="fixed inset-0 isolate -z-10 opacity-70">
      <div ref={ref} className="h-full w-full" />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#0b1220cc] via-transparent to-[#0b1220ee]" />
    </div>
  );
}
