import type { Airport } from '@skyfocus/flight-core';
import { lazy, Suspense, useEffect, useState, useSyncExternalStore } from 'react';
import { formatDuration } from '../flight/labels';
import { getLang, setLang, useT, type Lang } from '../i18n';
import { focusToday, streak, type LogEntry } from '../logbook/entry';
import { listFlights } from '../session/db';
import { AirportField } from './AirportField';
import { ClearMapCache } from './ClearMapCache';

const Scenery = lazy(() => import('./Scenery'));

const subscribeOnline = (cb: () => void) => {
  addEventListener('online', cb);
  addEventListener('offline', cb);
  return () => {
    removeEventListener('online', cb);
    removeEventListener('offline', cb);
  };
};
const useOnline = () => useSyncExternalStore(subscribeOnline, () => navigator.onLine);

/** Each language named in itself, so a reader of either can find their own. */
const LANGS: [Lang, string][] = [
  ['tr', 'Türkçe'],
  ['en', 'English'],
];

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
  const online = useOnline();
  const d = useT();
  const [log, setLog] = useState<LogEntry[]>([]);
  const [now] = useState(Date.now);
  useEffect(() => void listFlights().then(setLog), []);
  const today = focusToday(log, now);
  const lang = getLang();
  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col gap-8 p-6 pb-20">
      <header>
        <div className="flex items-start justify-between gap-4">
          <h1 className="font-mono text-3xl tracking-widest text-[var(--sf-amber)]">SKYFOCUS</h1>
          <div role="group" aria-label={d.terminal.language} className="flex gap-1 text-sm">
            {LANGS.map(([code, name]) => (
              <button
                key={code}
                type="button"
                lang={code}
                aria-pressed={lang === code}
                onClick={() => setLang(code)}
                className="rounded px-2 py-1 opacity-70 hover:opacity-100 focus-visible:ring-2 focus-visible:ring-[var(--sf-amber)] focus-visible:outline-none aria-pressed:bg-white/15 aria-pressed:opacity-100"
              >
                {name}
              </button>
            ))}
          </div>
        </div>
        <p className="mt-2 text-2xl">{d.terminal.question}</p>
      </header>

      <section aria-label={d.terminal.yourAirport} className="flex flex-col gap-2">
        {editing || !home ? (
          <>
            <AirportField
              label={home ? d.terminal.yourAirport : d.terminal.pickAirportFirst}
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
                {d.common.cancel}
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
              {d.terminal.change}
            </button>
          </div>
        )}
      </section>

      <section aria-label={d.terminal.flightMode} className="grid gap-4 sm:grid-cols-2">
        <button
          type="button"
          disabled={!home}
          onClick={onPlanned}
          className="flex flex-col gap-2 rounded-lg bg-[#0b1220]/85 p-6 text-left ring-1 ring-white/10 backdrop-blur-sm hover:ring-[var(--sf-amber)] focus-visible:ring-2 focus-visible:ring-[var(--sf-amber)] focus-visible:outline-none disabled:opacity-40"
        >
          <span className="font-mono text-xs tracking-widest text-[var(--sf-amber)]">
            {d.terminal.modeA}
          </span>
          <span className="text-xl font-semibold">{d.terminal.planned}</span>
          <span className="text-sm opacity-75">{d.terminal.plannedText}</span>
        </button>
        <button
          type="button"
          disabled={!home || !online}
          onClick={onLive}
          className="flex flex-col gap-2 rounded-lg bg-[#0b1220]/85 p-6 text-left ring-1 ring-white/10 backdrop-blur-sm hover:ring-[var(--sf-amber)] focus-visible:ring-2 focus-visible:ring-[var(--sf-amber)] focus-visible:outline-none disabled:opacity-40"
        >
          <span className="font-mono text-xs tracking-widest text-[var(--sf-amber)]">
            {d.terminal.modeB}
          </span>
          <span className="text-xl font-semibold">{d.terminal.live}</span>
          <span className="text-sm opacity-75">
            {d.terminal.liveText} {online ? d.terminal.needsInternet : d.terminal.offline}
          </span>
        </button>
      </section>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button
          type="button"
          onClick={onLogbook}
          className="rounded px-4 py-2 font-mono text-sm ring-1 ring-white/20 bg-[#0b1220]/85 hover:ring-[var(--sf-amber)] focus-visible:ring-2 focus-visible:ring-[var(--sf-amber)] focus-visible:outline-none"
        >
          {d.terminal.logbook}
        </button>
        <ClearMapCache />
        {log.length > 0 && (
          <p className="rounded bg-[#0b1220]/85 px-3 py-1 font-mono text-sm text-white/80">
            {d.terminal.today(today ? formatDuration(today) : null, streak(log, now).current)}
          </p>
        )}
      </div>
      {/* Last: drawn behind everything, its map credits come last in the reading order. */}
      {home && (
        <Suspense fallback={null}>
          <Scenery lat={home.lat} lon={home.lon} mode="globe" />
        </Suspense>
      )}
    </main>
  );
}
