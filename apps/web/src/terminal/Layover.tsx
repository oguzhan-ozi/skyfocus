import type { Airport } from '@skyfocus/flight-core';
import { lazy, Suspense, useEffect, useState } from 'react';
import { formatRemaining } from '../flight/labels';
import { armAlarm } from '../session/alarm';
import { t, useT } from '../i18n';
import { notify } from '../session/notify';

const Scenery = lazy(() => import('./Scenery'));

interface Props {
  airport: Airport;
  endsAt: number;
  long: boolean;
  onDone: () => void;
}

/** Layover = break (spec §6.1-9): the camera drifts over the city; then the board opens from here. */
export function Layover({ airport, endsAt, long, onDone }: Props) {
  const [left, setLeft] = useState(() => Math.max(0, endsAt - Date.now()));
  const d = useT().layover;

  useEffect(() => {
    const id = setInterval(() => setLeft(Math.max(0, endsAt - Date.now())), 1000);
    armAlarm(endsAt, () => {
      notify(t().notify.breakOver);
      onDone();
    });
    return () => {
      clearInterval(id);
      armAlarm(null, () => undefined);
    };
  }, [endsAt, onDone]);

  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-end gap-4 p-6 pb-16">
      <Suspense fallback={null}>
        <Scenery lat={airport.lat} lon={airport.lon} mode="city" />
      </Suspense>
      <p className="font-mono text-sm tracking-widest text-[var(--sf-amber)]">
        {long ? d.night : d.layover} · {airport.iata}
      </p>
      <h1 className="text-3xl">{airport.city || airport.name}</h1>
      <p className="opacity-80">{long ? d.longText : d.shortText}</p>
      <div className="font-mono text-6xl tabular-nums" aria-live="off" data-testid="layover-left">
        {formatRemaining(left / 1000)}
      </div>
      <button
        type="button"
        onClick={onDone}
        className="rounded bg-white/10 px-4 py-3 font-mono backdrop-blur-sm hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-[var(--sf-amber)] focus-visible:outline-none"
      >
        {left > 0 ? d.endEarly : d.go}
      </button>
    </main>
  );
}
