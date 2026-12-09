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
