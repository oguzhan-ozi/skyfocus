import { useState } from 'react';
import { useT } from '../i18n';

/** Deletes the service worker's map caches (`map-*`, D18): tiles, styles, fonts. Flights and logbook stay. */
async function clearMapCache(): Promise<number> {
  const used = async () => (await navigator.storage?.estimate?.())?.usage ?? 0;
  const before = await used();
  const names = (await caches.keys()).filter((n) => n.startsWith('map-'));
  await Promise.all(names.map((n) => caches.delete(n)));
  return Math.max(0, before - (await used()));
}

export function ClearMapCache() {
  const d = useT();
  const [freed, setFreed] = useState<number | null>(null);
  if (!('caches' in window)) return null;
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <button
        type="button"
        onClick={() => void clearMapCache().then(setFreed)}
        className="rounded px-4 py-2 font-mono text-sm ring-1 ring-white/20 bg-[#0b1220]/85 hover:ring-[var(--sf-amber)] focus-visible:ring-2 focus-visible:ring-[var(--sf-amber)] focus-visible:outline-none"
      >
        {d.terminal.clearCache}
      </button>
      <span
        role="status"
        className={
          freed === null ? '' : 'rounded bg-[#0b1220]/85 px-3 py-1 font-mono text-sm text-white/80'
        }
      >
        {freed !== null && d.terminal.cacheCleared(Math.round(freed / 1e6))}
      </span>
    </span>
  );
}
