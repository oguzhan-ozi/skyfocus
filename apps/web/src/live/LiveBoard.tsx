import { distanceNm, estimateRemaining, type Airport } from '@skyfocus/flight-core';
import { useCallback, useState } from 'react';
import { formatDuration } from '../flight/labels';
import { getAirports } from '../search/client';
import { fetchArea, RateLimited, routeFor, toFix } from './client';
import type { LiveAircraft } from './schema';
import { usePoll } from './usePoll';

/** Spec §3.4: the list refreshes at most every 30 s. */
const LIST_POLL_MS = 30_000;
const RADII = [
  [50, 'Yakın · 50 nm'],
  [100, 'Bölge · 100 nm'],
  [250, 'Geniş · 250 nm'],
] as const;
const DURATIONS: [label: string, min: number, max: number][] = [
  ['Tümü', 0, Infinity],
  ['≤ 30 dk', 0, 30],
  ['30–60 dk', 30, 60],
  ['1–2 sa', 60, 120],
  ['2 sa +', 120, Infinity],
];
/** Too little flight left to be worth a focus session. */
const MIN_REMAINING_SEC = 8 * 60;

export interface LiveCandidate {
  aircraft: LiveAircraft;
  origin: Airport;
  dest: Airport;
  remainingSec: number;
}

/** Airborne, identifiable aircraft whose route is known and plausible, with time to touchdown. */
async function candidates(list: LiveAircraft[]): Promise<LiveCandidate[]> {
  const flying = list.filter((a) => !a.onGround && a.callsign && a.gsKt > 120);
  const routes = await Promise.all(flying.map((a) => routeFor(a.callsign).catch(() => null)));
  const codes = [...new Set(routes.flatMap((r) => (r ? [r.origin, r.dest] : [])))];
  const byIata = new Map((await getAirports(codes)).map((x) => [x.iata, x]));
  return flying
    .flatMap((a, i): LiveCandidate[] => {
      const r = routes[i];
      const origin = r && byIata.get(r.origin);
      const dest = r && byIata.get(r.dest);
      if (!origin || !dest || origin === dest) return [];
      // A stale or reused callsign route: the aircraft must be roughly between the two airports.
      const leg = distanceNm(origin, dest);
      if (distanceNm(a, dest) > leg * 1.15 + 30 || distanceNm(a, origin) > leg * 1.15 + 30)
        return [];
      const est = estimateRemaining(toFix(a), dest, a.gsKt);
      if (!Number.isFinite(est.remainingSec) || est.remainingSec < MIN_REMAINING_SEC) return [];
      return [{ aircraft: a, origin, dest, remainingSec: est.remainingSec }];
    })
    .sort((x, y) => x.remainingSec - y.remainingSec);
}

interface Props {
  around: Airport;
  onBack: () => void;
  onBoard: (c: LiveCandidate) => void;
}

type State =
  | { kind: 'loading' }
  | { kind: 'done'; list: LiveCandidate[]; at: number }
  | { kind: 'error'; message: string };

/** Mode B list (spec §6.1-4): real flights around you, with how long they still have to fly. */
export function LiveBoard({ around, onBack, onBoard }: Props) {
  const [radius, setRadius] = useState<number>(100);
  const [range, setRange] = useState(0);
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [picked, setPicked] = useState<LiveCandidate | null>(null);

  const load = useCallback(async () => {
    if (!navigator.onLine) throw new Error('offline');
    const list = await candidates(await fetchArea(around.lat, around.lon, radius));
    setState({ kind: 'done', list, at: Date.now() });
  }, [around.lat, around.lon, radius]);
  const onError = useCallback((e: unknown) => {
    setState((s) =>
      s.kind === 'done' && !(e instanceof RateLimited)
        ? s // keep showing the last list on a transient error
        : {
            kind: 'error',
            message: !navigator.onLine
              ? 'Çevrimdışısın — canlı mod internet ister. Rota Seç modu çevrimdışı da çalışır.'
              : e instanceof RateLimited
                ? 'Canlı veri kotası şimdilik doldu (adsb.lol günlük sınırı). Birazdan kendiliğinden tekrar denenecek; bu arada Rota Seç modunu kullanabilirsin.'
                : 'Canlı uçuş verisine ulaşılamadı. Birazdan tekrar denenecek.',
          },
    );
  }, []);
  usePoll(load, LIST_POLL_MS, onError);

  const [label, min, max] = DURATIONS[range] ?? ['Tümü', 0, Infinity];
  const list =
    state.kind === 'done'
      ? state.list.filter((c) => c.remainingSec >= min * 60 && c.remainingSec < max * 60)
      : [];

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
          <span className="text-[var(--sf-amber)]">CANLI UÇUŞLAR</span> · {around.iata}{' '}
          <span className="text-sm opacity-70">{around.city} çevresi</span>
        </h1>
      </header>

      <p className="text-sm opacity-80">
        Bunlar şu an havada olan gerçek uçaklar. Odak süren, seçtiğin uçağın inişine kalan süre
        olur; rüzgâr ve trafik yüzünden biraz değişebilir.
      </p>

      <div className="flex flex-wrap gap-2 text-sm">
        <div role="group" aria-label="Arama alanı" className="flex flex-wrap gap-2">
          {RADII.map(([r, text]) => (
            <button
              key={r}
              type="button"
              aria-pressed={radius === r}
              onClick={() => {
                setState({ kind: 'loading' });
                setRadius(r);
              }}
              className="rounded-full px-3 py-1 ring-1 ring-white/20 aria-pressed:bg-white/20"
            >
              {text}
            </button>
          ))}
        </div>
        <div role="group" aria-label="Kalan süre" className="flex flex-wrap gap-2 sm:ml-auto">
          {DURATIONS.map(([text], i) => (
            <button
              key={text}
              type="button"
              aria-pressed={range === i}
              onClick={() => setRange(i)}
              className="rounded px-3 py-1 font-mono aria-pressed:bg-[var(--sf-amber)] aria-pressed:text-black bg-white/10"
            >
              {text}
            </button>
          ))}
        </div>
      </div>

      {picked && (
        <section
          aria-label="Seçilen uçuş"
          className="flex flex-col gap-3 rounded-lg bg-[#0b1220] p-5 ring-1 ring-[var(--sf-amber)]"
        >
          <p className="font-mono text-2xl">
            <span className="text-[var(--sf-amber)]">{picked.aircraft.callsign}</span> ·{' '}
            {picked.origin.iata} → {picked.dest.iata}
          </p>
          <p className="text-sm opacity-80">
            {picked.origin.city || picked.origin.name} → {picked.dest.city || picked.dest.name} ·
            inişe yaklaşık {formatDuration(picked.remainingSec)}
            {picked.aircraft.type && ` · ${picked.aircraft.type}`}
          </p>
          <p className="text-sm opacity-70">
            Bu gerçek bir uçak: duraklatamazsın (mola verirsen o uçmaya devam eder) ve süre uçağa
            göre değişebilir. Sinyal kesilirse uçuş simülasyonla tamamlanır.
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              autoFocus
              onClick={() => onBoard(picked)}
              className="rounded bg-[var(--sf-amber)] px-4 py-2 font-mono font-semibold text-black"
            >
              Uçağa bin
            </button>
            <button type="button" onClick={() => setPicked(null)} className="rounded px-4 py-2">
              Vazgeç
            </button>
          </div>
        </section>
      )}

      <section aria-label="Canlı uçuş listesi" aria-busy={state.kind === 'loading'}>
        <div
          aria-hidden
          className="grid grid-cols-[6rem_1fr_6rem] gap-2 border-b border-white/20 px-3 pb-2 font-mono text-xs tracking-widest opacity-60 sm:grid-cols-[7rem_1fr_6rem_7rem]"
        >
          <span>ÇAĞRI</span>
          <span>ROTA</span>
          <span className="hidden sm:block">İRTİFA</span>
          <span>KALAN</span>
        </div>
        {state.kind === 'loading' && (
          <p className="p-3 font-mono opacity-70">Gökyüzü taranıyor, rotalar bulunuyor…</p>
        )}
        {state.kind === 'error' && (
          <p role="alert" className="p-3">
            {state.message}
          </p>
        )}
        {state.kind === 'done' && list.length === 0 && (
          <p className="p-3 opacity-80">
            {label === 'Tümü'
              ? 'Bu alanda şu an rotası bilinen uygun uçuş yok. Alanı genişlet ya da biraz sonra tekrar bak.'
              : 'Bu süre aralığında uçuş yok; başka bir aralık seç.'}
          </p>
        )}
        <ol className="font-mono">
          {list.map((c) => (
            <li key={c.aircraft.hex}>
              <button
                type="button"
                onClick={() => setPicked(c)}
                aria-label={`${c.aircraft.callsign}, ${c.origin.iata}'dan ${c.dest.iata}'a, inişe ${formatDuration(c.remainingSec)}`}
                className="grid w-full grid-cols-[6rem_1fr_6rem] items-center gap-2 border-b border-white/5 px-3 py-3 text-left hover:bg-white/5 focus-visible:bg-white/10 focus-visible:outline-none sm:grid-cols-[7rem_1fr_6rem_7rem]"
              >
                <span className="text-[var(--sf-amber)]">{c.aircraft.callsign}</span>
                <span className="truncate">
                  {c.origin.iata} → {c.dest.iata}{' '}
                  <span className="text-sm opacity-60">{c.dest.city || c.dest.name}</span>
                </span>
                <span className="hidden opacity-80 sm:block">
                  FL{String(Math.round(c.aircraft.altFt / 100)).padStart(3, '0')}
                </span>
                <span>{formatDuration(c.remainingSec)}</span>
              </button>
            </li>
          ))}
        </ol>
        {state.kind === 'done' && (
          <p className="p-3 text-xs opacity-50">
            Konum verisi: adsb.lol (ODbL) · Rotalar: adsbdb · Her 30 sn yenilenir
          </p>
        )}
      </section>
    </main>
  );
}
