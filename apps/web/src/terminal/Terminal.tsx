import type { Airport } from '@skyfocus/flight-core';
import { lazy, Suspense, useState } from 'react';
import { AirportField } from './AirportField';

const Scenery = lazy(() => import('./Scenery'));

interface Props {
  home: Airport | null;
  onHomeChange: (a: Airport) => void;
  onPlanned: () => void;
  onLive: () => void;
  onLogbook: () => void;
}

/** Home screen (spec §6.1-1/2): where you are, and how you want to fly today. */
export function Terminal({ home, onHomeChange, onPlanned, onLive, onLogbook }: Props) {
  const [editing, setEditing] = useState(!home);
  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col gap-8 p-6">
      {home && (
        <Suspense fallback={null}>
          <Scenery lat={home.lat} lon={home.lon} mode="globe" />
        </Suspense>
      )}
      <header>
        <h1 className="font-mono text-3xl tracking-widest text-[var(--sf-amber)]">SKYFOCUS</h1>
        <p className="mt-2 text-2xl">Bugün nereye uçuyoruz?</p>
      </header>

      <section aria-label="Bulunduğun havalimanı" className="flex flex-col gap-2">
        {editing || !home ? (
          <>
            <AirportField
              label={home ? 'Bulunduğun havalimanı' : 'Önce bulunduğun havalimanını seç'}
              value={null}
              autoFocus
              onChange={(a) => {
                if (!a) return;
                onHomeChange(a);
                setEditing(false);
              }}
            />
            {home && (
              <button
                type="button"
                className="self-start text-sm opacity-70"
                onClick={() => setEditing(false)}
              >
                Vazgeç
              </button>
            )}
          </>
        ) : (
          <div className="flex items-baseline gap-3 rounded bg-[#0b1220]/85 p-4 backdrop-blur-sm">
            <span className="font-mono text-4xl text-[var(--sf-amber)]">{home.iata}</span>
            <span className="flex-1">
              {home.city || home.name}
              <span className="block text-sm opacity-70">{home.name}</span>
            </span>
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="rounded px-3 py-1 text-sm opacity-80 hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-[var(--sf-amber)] focus-visible:outline-none"
            >
              Değiştir
            </button>
          </div>
        )}
      </section>

      <section aria-label="Uçuş modu" className="grid gap-4 sm:grid-cols-2">
        <button
          type="button"
          disabled={!home}
          onClick={onPlanned}
          className="flex flex-col gap-2 rounded-lg bg-[#0b1220]/85 p-6 text-left ring-1 ring-white/10 backdrop-blur-sm hover:ring-[var(--sf-amber)] focus-visible:ring-2 focus-visible:ring-[var(--sf-amber)] focus-visible:outline-none disabled:opacity-40"
        >
          <span className="font-mono text-xs tracking-widest text-[var(--sf-amber)]">MOD A</span>
          <span className="text-xl font-semibold">Rota Seç</span>
          <span className="text-sm opacity-75">
            Odak süreni seç, o sürede gidebileceğin bir uçuşa bin. İnternet kesilse de uçuş sürer.
          </span>
        </button>
        <button
          type="button"
          disabled={!home}
          onClick={onLive}
          className="flex flex-col gap-2 rounded-lg bg-[#0b1220]/85 p-6 text-left ring-1 ring-white/10 backdrop-blur-sm hover:ring-[var(--sf-amber)] focus-visible:ring-2 focus-visible:ring-[var(--sf-amber)] focus-visible:outline-none disabled:opacity-40"
        >
          <span className="font-mono text-xs tracking-widest text-[var(--sf-amber)]">MOD B</span>
          <span className="text-xl font-semibold">Canlı Uçuşa Bin</span>
          <span className="text-sm opacity-75">
            Şu an havada olan gerçek bir uçağa bin; odak süren onun inişine kalan süre olsun.
            İnternet gerekir.
          </span>
        </button>
      </section>
      <button
        type="button"
        onClick={onLogbook}
        className="self-start rounded px-4 py-2 font-mono text-sm ring-1 ring-white/20 bg-[#0b1220]/85 hover:ring-[var(--sf-amber)] focus-visible:ring-2 focus-visible:ring-[var(--sf-amber)] focus-visible:outline-none"
      >
        📖 Seyir defteri · Pasaport
      </button>
    </main>
  );
}
