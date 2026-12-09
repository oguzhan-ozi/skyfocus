import { t } from '../i18n';

/** MapLibre's own labels (map region, credits toggle, marker) in the app's language. */
export const mapLocale = () => {
  const d = t().map;
  return {
    'Map.Title': d.title,
    'AttributionControl.ToggleAttribution': d.credits,
    'Marker.Title': d.marker,
  };
};

/** OpenFreeMap's Liberty style, the base of the flight map and the scenery map. */
export const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';

/**
 * Liberty layers both maps drop: road shields only log filter warnings and are unreadable from an
 * aircraft; bus and rail stop icons cover the ground on climb-out (airports have their own layer).
 */
export const keepLayer = (l: { id: string }) => !/shield|^poi_transit$/.test(l.id);

/**
 * Narrow screens: MapLibre shows the credits open and folds them on the first drag. Maps nobody
 * drags (the scenery, the flight map we orbit ourselves) fold them once they have been on screen a
 * while, before they cover the page or the controls. A plain timer: a map that moves every frame is
 * rarely 'idle'. Returns the cancel for teardown.
 */
export function foldCreditsLater(container: HTMLElement) {
  const timer = setTimeout(
    () =>
      container
        .querySelector('.maplibregl-compact-show')
        ?.classList.remove('maplibregl-compact-show'),
    8000,
  );
  return () => clearTimeout(timer);
}
