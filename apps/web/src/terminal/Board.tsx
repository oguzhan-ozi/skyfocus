import {
  AIRCRAFT,
  buildFlightPlan,
  FlightPlanError,
  type Airport,
  type Departure,
} from '@skyfocus/flight-core';
import { useEffect, useState } from 'react';
import { formatDuration, localTime } from '../flight/labels';
import { findDepartures } from '../search/client';
import { AirportField } from './AirportField';
import { SplitFlap } from './SplitFlap';
import { dateKey, ticketInfo } from './ticket';

const PRESETS = [25, 50, 90] as const;
const CONTINENTS: [code: string, label: string][] = [
  ['EU', 'Avrupa'],
  ['AS', 'Asya'],
  ['AF', 'Afrika'],
  ['NA', 'K. Amerika'],
  ['SA', 'G. Amerika'],
  ['OC', 'Okyanusya'],
];
const PLAN_ERROR: Record<FlightPlanError['code'], string> = {
  SAME_AIRPORT: 'Zaten buradasın — başka bir varış seç.',
  TOO_SHORT: 'Bu rota çok kısa (en az 25 nm).',
  OUT_OF_RANGE: 'Bu rota tek uçuşla menzil dışında; aktarmalı gitmeyi dene.',
};

// Turkish casing (i → İ) only for Turkish names; "Cairo" must not become "CAİRO".
const upper = (s: string, country: string) =>
  country === 'TR' ? s.toLocaleUpperCase('tr') : s.toLocaleUpperCase('en');

interface Props {
  origin: Airport;
  onPick: (dest: Airport) => void;
  onBack: () => void;
}

/** Departures board (spec §6.1-3): flights from here that last about as long as you want to focus. */
export function Board({ origin, onPick, onBack }: Props) {
  const [minutes, setMinutes] = useState<number>(50);
  const [custom, setCustom] = useState('');
  const [continent, setContinent] = useState<string | null>(null);
  const [state, setState] = useState<
    { kind: 'loading' } | { kind: 'done'; list: Departure[] } | { kind: 'error' }
  >({ kind: 'loading' });
  const [directError, setDirectError] = useState<string | null>(null);
  const [now] = useState(() => new Date());

  useEffect(() => {
    let stale = false;
    findDepartures(origin.iata, {
      targetSec: minutes * 60,
      ...(continent ? { continents: [continent] } : {}),
    })
      .then((list) => !stale && setState({ kind: 'done', list }))
      .catch(() => !stale && setState({ kind: 'error' }));
    return () => {
      stale = true;
    };
  }, [origin.iata, minutes, continent]);

  // Only show "loading" when the query really changes: the effect won't re-run otherwise.
  const choose = (m: number) => {
    if (m === minutes) return;
    setState({ kind: 'loading' });
    setMinutes(m);
  };
  const list = state.kind === 'done' ? state.list : [];
  const time = localTime(now, origin.tz);
  const day = dateKey(now);

  return (
    <main className="mx-auto flex min-h-dvh max-w-4xl flex-col gap-6 p-4 sm:p-6">
      <header className="flex items-center gap-4">
        <button
          type="button"
          onClick={onBack}
          aria-label="Terminale dön"
          className="rounded px-2 py-1 font-mono text-xl opacity-70 hover:opacity-100"
        >
          ←
        </button>
        <h1 className="font-mono text-xl tracking-widest">
          <span className="text-[var(--sf-amber)]">KALKIŞLAR</span> · {origin.iata}{' '}
          <span className="text-sm opacity-70">{origin.city}</span>
        </h1>
        <span className="ml-auto font-mono text-xl tabular-nums">{time}</span>
      </header>

      <fieldset className="flex flex-wrap items-center gap-2">
        <legend className="mb-2 text-sm opacity-80">Kaç dakika çalışacaksın?</legend>
        {PRESETS.map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={minutes === m && custom === ''}
            onClick={() => {
              setCustom('');
              choose(m);
            }}
            className="rounded px-4 py-2 font-mono aria-pressed:bg-[var(--sf-amber)] aria-pressed:text-black bg-white/10"
          >
            {m} dk
          </button>
        ))}
        <form
          className="flex items-center gap-1"
          onSubmit={(e) => {
            e.preventDefault();
            const m = Math.round(Number(custom));
            if (m >= 15 && m <= 900) choose(m);
          }}
        >
          <input
            type="number"
            inputMode="numeric"
            min={15}
            max={900}
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            placeholder="özel"
            aria-label="Özel süre (dakika, 15–900)"
            className="w-20 rounded bg-white/10 px-2 py-2 font-mono outline-none focus-visible:ring-2 focus-visible:ring-[var(--sf-amber)]"
          />
          <button type="submit" className="rounded bg-white/10 px-3 py-2 text-sm">
            Ara
          </button>
        </form>
        <button
          type="button"
          disabled={list.length === 0}
          onClick={() => {
            const pick = list[Math.floor(Math.random() * list.length)];
            if (pick) onPick(pick.destination);
          }}
          className="ml-auto rounded px-4 py-2 ring-1 ring-[var(--sf-amber)] disabled:opacity-30"
        >
          🎲 Sürpriz rota
        </button>
      </fieldset>

      <div role="group" aria-label="Kıta" className="flex flex-wrap gap-2 text-sm">
        {[[null, 'Tümü'] as const, ...CONTINENTS].map(([code, label]) => (
          <button
            key={label}
            type="button"
            aria-pressed={continent === code}
            onClick={() => {
              if (code === continent) return;
              setState({ kind: 'loading' });
              setContinent(code);
            }}
            className="rounded-full px-3 py-1 ring-1 ring-white/20 aria-pressed:bg-white/20"
          >
            {label}
          </button>
        ))}
      </div>

      <section aria-label="Uygun uçuşlar" aria-busy={state.kind === 'loading'}>
        <div
          aria-hidden
          className="grid grid-cols-[3.5rem_1fr_6.5rem] gap-2 border-b border-white/20 px-3 pb-2 font-mono text-xs tracking-widest opacity-60 sm:grid-cols-[3.5rem_1fr_9rem_7rem_5.5rem_7rem_3rem]"
        >
          <span>SAAT</span>
          <span>VARIŞ</span>
          <span className="hidden sm:block">UÇUŞ</span>
          <span>SÜRE</span>
          <span className="hidden sm:block">MESAFE</span>
          <span className="hidden sm:block">UÇAK</span>
          <span className="hidden sm:block">KAPI</span>
        </div>
        {state.kind === 'loading' && <p className="p-3 font-mono opacity-70">Uçuşlar aranıyor…</p>}
        {state.kind === 'error' && (
          <p role="alert" className="p-3">
            Havalimanı verisi yüklenemedi. Bağlantını kontrol edip tekrar dene.
          </p>
        )}
        {state.kind === 'done' && list.length === 0 && (
          <p className="p-3 opacity-80">Bu süreye uygun uçuş yok. Süreyi ya da kıtayı değiştir.</p>
        )}
        <ol className="font-mono">
          {list.map((d, row) => {
            const t = ticketInfo(origin.iata, d.destination.iata, day, d.aircraft);
            const dest = d.destination;
            const o = row * 2;
            return (
              <li key={dest.iata}>
                <button
                  type="button"
                  onClick={() => onPick(dest)}
                  aria-label={`${dest.city || dest.name} ${dest.iata}, ${formatDuration(d.blockTimeSec)}, ${t.airline} ${t.flightNo}, kapı ${t.gate}`}
                  className="grid w-full grid-cols-[3.5rem_1fr_6.5rem] items-center gap-2 border-b border-white/5 px-3 py-3 text-left hover:bg-white/5 focus-visible:bg-white/10 focus-visible:outline-none sm:grid-cols-[3.5rem_1fr_9rem_7rem_5.5rem_7rem_3rem]"
                >
                  <span className="opacity-80">{time}</span>
                  <span className="truncate text-[var(--sf-amber)]">
                    <SplitFlap
                      text={`${upper(dest.city || dest.name, dest.country)} ${dest.iata}`}
                      offset={o}
                    />
                  </span>
                  <span className="hidden truncate text-sm opacity-80 sm:block">
                    {t.airline.split(' ')[0]} {t.flightNo}
                  </span>
                  <span>
                    <SplitFlap text={formatDuration(d.blockTimeSec)} offset={o + 2} />
                  </span>
                  <span className="hidden text-sm opacity-80 sm:block">
                    {Math.round(d.distanceNm * 1.852).toLocaleString('tr')} km
                  </span>
                  <span className="hidden truncate text-sm opacity-80 sm:block">
                    {AIRCRAFT[d.aircraft].name.replace(/^(Airbus|Boeing) /, '')}
                  </span>
                  <span className="hidden sm:block">{t.gate}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </section>

      <section className="flex flex-col gap-2 border-t border-white/10 pt-4">
        <AirportField
          label="Ya da doğrudan varış seç"
          value={null}
          onChange={(a) => {
            if (!a) return;
            try {
              buildFlightPlan(origin, a);
              setDirectError(null);
              onPick(a);
            } catch (e) {
              setDirectError(e instanceof FlightPlanError ? PLAN_ERROR[e.code] : String(e));
            }
          }}
        />
        {directError && (
          <p role="alert" className="text-sm text-[var(--sf-amber)]">
            {directError}
          </p>
        )}
      </section>
    </main>
  );
}
