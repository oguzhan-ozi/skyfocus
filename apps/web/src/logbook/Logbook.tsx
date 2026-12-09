import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { formatDuration } from '../flight/labels';
import { getLang, locale, t, useT } from '../i18n';
import { Stamp } from '../passport/Stamp';
import { deleteAllData, importData, listFlights, listSettings } from '../session/db';
import { backupFileName, makeBackup, parseBackup, type Backup } from './backup';
import { heatmap, stampsOf, stats, streak, type LogEntry } from './entry';

const WorldMap = lazy(() => import('./WorldMap'));

const TABS = ['summary', 'world', 'passport', 'data'] as const;
type Tab = (typeof TABS)[number];

const day = (ms: number) =>
  new Intl.DateTimeFormat(locale(), { day: '2-digit', month: '2-digit', year: 'numeric' }).format(
    ms,
  );
const km = (nm: number) => Math.round(nm * 1.852).toLocaleString(locale());
const countryName = (code: string) => {
  try {
    return new Intl.DisplayNames([getLang()], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
};

/** Logbook, "my world", passport and data (spec §6.4). */
export default function Logbook({ onBack }: { onBack: () => void }) {
  const [tab, setTab] = useState<Tab>('summary');
  const [entries, setEntries] = useState<LogEntry[] | null>(null);
  const reload = () => void listFlights().then(setEntries);
  useEffect(reload, []);
  const dict = useT();
  const d = dict.logbook;

  return (
    <main className="mx-auto flex min-h-dvh max-w-4xl flex-col gap-6 p-4 sm:p-6">
      <header className="flex items-center gap-4">
        <button
          type="button"
          onClick={onBack}
          aria-label={dict.common.backToTerminal}
          className="rounded px-2 py-1 font-mono text-xl opacity-70 hover:opacity-100"
        >
          ←
        </button>
        <h1 className="font-mono text-xl tracking-widest text-[var(--sf-amber)]">{d.title}</h1>
      </header>
      <div role="tablist" aria-label={d.sections} className="flex flex-wrap gap-2">
        {TABS.map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`tab-${id}`}
            aria-selected={tab === id}
            aria-controls="logbook-panel"
            onClick={() => setTab(id)}
            className="rounded px-3 py-1 font-mono text-sm bg-white/10 aria-selected:bg-[var(--sf-amber)] aria-selected:text-black"
          >
            {d.tabs[id]}
          </button>
        ))}
      </div>
      <section id="logbook-panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {entries === null ? (
          <p className="font-mono opacity-70">{dict.common.loading}</p>
        ) : tab === 'summary' ? (
          <Summary entries={entries} />
        ) : tab === 'world' ? (
          entries.length ? (
            <Suspense fallback={<p className="font-mono opacity-70">{dict.common.loadingMap}</p>}>
              <WorldMap entries={entries} />
            </Suspense>
          ) : (
            <Empty />
          )
        ) : tab === 'passport' ? (
          <Passport entries={entries} />
        ) : (
          <Data entries={entries} onChanged={reload} />
        )}
      </section>
    </main>
  );
}

const Empty = () => <p className="opacity-80">{t().logbook.empty}</p>;

function Summary({ entries }: { entries: LogEntry[] }) {
  if (!entries.length) return <Empty />;
  const d = t().logbook;
  const s = stats(entries);
  const cells: [string, string][] = [
    [d.totalFocus, formatDuration(s.focusSec)],
    [d.flights, `${s.flights} (A ${s.modeA} · B ${s.modeB})`],
    [d.distance, `${km(s.distanceNm)} km · ${s.distanceNm.toLocaleString(locale())} nm`],
    [
      d.longest,
      s.longest
        ? `${s.longest.origin.iata} → ${s.longest.dest.iata} · ${formatDuration(s.longest.focusSec)}`
        : '—',
    ],
    [d.countries, String(s.countries.length)],
    [d.cities, String(s.cities.length)],
  ];
  return (
    <div className="flex flex-col gap-6">
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {cells.map(([k, v]) => (
          <div key={k} className="rounded-lg bg-[#0b1220] p-4 ring-1 ring-white/10">
            <dt className="text-xs tracking-widest opacity-60">{k.toLocaleUpperCase(locale())}</dt>
            {/* Narrow cards: break between the parts, never inside "35 nm" or "23 min". */}
            <dd className="font-mono text-lg">
              {v
                .split(' · ')
                .map((part) => part.replaceAll(' ', ' '))
                .join(' · ')}
            </dd>
          </div>
        ))}
      </dl>
      <Heatmap entries={entries} />
      <p className="text-sm opacity-80">
        <span className="opacity-60">{d.visited}</span>
        {s.cities.join(' · ')}
      </p>
      <table className="w-full font-mono text-sm">
        <caption className="pb-2 text-left text-xs tracking-widest opacity-60">{d.recent}</caption>
        <thead className="text-left text-xs opacity-60">
          <tr>
            <th className="py-1 font-normal">{d.cols[0]}</th>
            <th className="font-normal">{d.cols[1]}</th>
            <th className="font-normal">{d.cols[2]}</th>
            <th className="hidden font-normal sm:table-cell">{d.cols[3]}</th>
          </tr>
        </thead>
        <tbody>
          {[...entries]
            .reverse()
            .slice(0, 30)
            .map((e) => (
              <tr key={e.id} className="border-t border-white/5">
                <td className="py-1">{day(e.startedAt)}</td>
                <td>
                  {e.origin.iata} → {e.dest.iata}
                  {e.mode === 'B' && <span className="opacity-60"> · {e.callsign}</span>}
                </td>
                <td>{formatDuration(e.focusSec)}</td>
                <td className="hidden opacity-70 sm:table-cell">{d.status[e.status]}</td>
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  );
}

function Heatmap({ entries }: { entries: LogEntry[] }) {
  const d = t().logbook;
  const [now] = useState(() => Date.now());
  const days = heatmap(entries, now, 12);
  const run = streak(entries, now);
  const level = (sec: number) =>
    sec === 0 ? 0 : sec < 1800 ? 1 : sec < 3600 ? 2 : sec < 7200 ? 3 : 4;
  const COLORS = ['#ffffff12', '#ffb54740', '#ffb54780', '#ffb547c0', '#ffb547'];
  return (
    <figure className="flex flex-col gap-2">
      <figcaption className="text-xs tracking-widest opacity-60">
        {d.last12}
        {run.best > 0 && ` · ${d.streak(run.current, run.best)}`}
      </figcaption>
      <div className="flex gap-2">
        <div aria-hidden className="grid grid-rows-7 gap-1 text-[10px] leading-3 opacity-60">
          {d.weekdays.map((w) => (
            <span key={w}>{w}</span>
          ))}
        </div>
        <div className="grid grid-flow-col grid-rows-7 gap-1">
          {days.map((x) => (
            <span
              key={x.date}
              role="img"
              aria-label={`${x.date}: ${x.sec ? formatDuration(x.sec) : d.noFocus}`}
              title={`${x.date}: ${x.sec ? formatDuration(x.sec) : d.noFocus}`}
              className="h-3 w-3 rounded-sm"
              style={{ background: COLORS[level(x.sec)] }}
            />
          ))}
        </div>
      </div>
    </figure>
  );
}

function Passport({ entries }: { entries: LogEntry[] }) {
  const stamps = stampsOf(entries);
  if (!stamps.length) return <p className="opacity-80">{t().logbook.passportEmpty}</p>;
  return (
    <ul className="grid grid-cols-2 gap-6 rounded-lg bg-[#f4efe3] p-6 text-black sm:grid-cols-4">
      {stamps.map((s) => (
        <li key={s.country} className="flex flex-col items-center gap-1">
          <Stamp country={s.country} iata={s.iata} date={day(s.at)} />
          <span className="text-xs">{countryName(s.country)}</span>
        </li>
      ))}
    </ul>
  );
}

/** Saves a file: share sheet where files can be shared (mobile), otherwise a download. */
async function saveFile(backup: Backup) {
  const name = backupFileName();
  const blob = new Blob([JSON.stringify(backup, null, 1)], { type: 'application/json' });
  const file = new File([blob], name, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
      return;
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return;
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

const currentBackup = async () =>
  makeBackup(await listFlights(), await listSettings(), __APP_VERSION__);

function Data({ entries, onChanged }: { entries: LogEntry[]; onChanged: () => void }) {
  const [pending, setPending] = useState<Backup | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const dict = t();
  const d = dict.logbook;

  const pick = async (f: File | undefined) => {
    if (!f) return;
    const r = parseBackup(await f.text());
    if (input.current) input.current.value = '';
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    setMsg(null);
    setPending(r.backup);
  };
  const apply = async (how: 'merge' | 'replace') => {
    if (!pending) return;
    if (how === 'replace') {
      if (!confirm(d.confirmReplace)) return;
      await saveFile(await currentBackup());
    }
    try {
      const n = await importData(pending.flights, pending.settings, how);
      setMsg({
        ok: true,
        text: how === 'merge' ? d.merged(n) : d.replaced(n),
      });
      setPending(null);
      onChanged();
    } catch {
      setMsg({ ok: false, text: d.saveFailed });
    }
  };

  const btn =
    'rounded px-4 py-2 font-mono text-sm ring-1 ring-white/20 hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-[var(--sf-amber)] focus-visible:outline-none';
  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-2">
        <h2 className="font-semibold">{d.backup}</h2>
        <p className="text-sm opacity-80">{d.backupText(entries.length)}</p>
        <button
          type="button"
          className={`${btn} self-start`}
          onClick={() => void currentBackup().then(saveFile)}
        >
          {d.download}
        </button>
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="font-semibold">{d.restore}</h2>
        <label className="text-sm opacity-80">
          {d.pickFile}
          <input
            ref={input}
            type="file"
            accept="application/json,.json"
            // Tailwind's reset strips the native button: give it the look of the buttons around it.
            className="mt-1 block text-sm file:mr-3 file:rounded file:border file:border-white/20 file:px-4 file:py-2 file:font-mono file:text-sm hover:file:bg-white/10"
            onChange={(e) => void pick(e.target.files?.[0])}
          />
        </label>
        {pending && (
          <div className="flex flex-col gap-2 rounded-lg bg-[#0b1220] p-4 ring-1 ring-[var(--sf-amber)]">
            <p className="text-sm">
              {d.pending(
                pending.flights.length,
                new Date(pending.exportedAt).toLocaleString(locale()),
                pending.appVersion,
              )}
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={btn} onClick={() => void apply('merge')}>
                {d.merge}
              </button>
              <button type="button" className={btn} onClick={() => void apply('replace')}>
                {d.replace}
              </button>
              <button type="button" className={btn} onClick={() => setPending(null)}>
                {dict.common.cancel}
              </button>
            </div>
            <p className="text-xs opacity-60">{d.mergeHelp}</p>
          </div>
        )}
        {msg && (
          <p
            role={msg.ok ? 'status' : 'alert'}
            className={msg.ok ? 'text-emerald-300' : 'text-red-300'}
          >
            {msg.text}
          </p>
        )}
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="font-semibold">{d.deleteAll}</h2>
        <p className="text-sm opacity-80">{d.deleteText}</p>
        <button
          type="button"
          className={`${btn} self-start text-red-300 ring-red-400/40`}
          onClick={() => {
            if (!confirm(d.confirmDelete)) return;
            void deleteAllData().then(() => location.reload());
          }}
        >
          {d.deleteAll}
        </button>
      </section>
    </div>
  );
}
