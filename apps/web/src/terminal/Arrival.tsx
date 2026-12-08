import { AIRCRAFT, type Airport, type FlightPlan } from '@skyfocus/flight-core';
import { useState } from 'react';
import { formatDuration, localTime } from '../flight/labels';
import { locale, useT } from '../i18n';
import { focusSecOf } from '../logbook/entry';
import { Stamp } from '../passport/Stamp';
import type { ActiveFlight } from '../session/db';

interface Props {
  flight: ActiveFlight;
  plan: FlightPlan;
  dest: Airport;
  longBreak: boolean;
  onLayover: () => void;
}

/** Arrival (spec §6.1-8): welcome, local time, passport stamp, flight summary. */
export function Arrival({ flight, plan, dest, longBreak, onLayover }: Props) {
  const [now] = useState(() => new Date());
  const dict = useT();
  const d = dict.arrival;
  const t = flight.ticket;
  const live = flight.live;
  const focusSec = focusSecOf(flight, plan, now.getTime());
  const date = new Intl.DateTimeFormat(locale(), {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: dest.tz,
  }).format(now);
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-6 p-6">
      <header className="flex items-start justify-between gap-4">
        <h1 className="text-3xl">
          {d.welcome}
          <span className="block text-4xl font-semibold text-[var(--sf-amber)]">
            {dest.city || dest.name}
          </span>
          <span className="mt-1 block font-mono text-base opacity-80">
            {d.localTime(localTime(now, dest.tz))}
          </span>
        </h1>
        <Stamp country={dest.country} iata={dest.iata} date={date} animate />
      </header>
      {t?.goal && <p className="opacity-80">{d.focused(t.goal, formatDuration(focusSec))}</p>}
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 font-mono text-sm">
        <dt className="opacity-60">{d.route}</dt>
        <dd>
          {flight.origin} → {dest.iata}
          {dest.iata !== flight.dest && d.planned(flight.dest)}
        </dd>
        {live && (
          <>
            <dt className="opacity-60">{d.flight}</dt>
            <dd>{d.live(live.callsign)}</dd>
          </>
        )}
        {t && (
          <>
            <dt className="opacity-60">{d.flight}</dt>
            <dd>
              {t.airline} {t.flightNo} · {t.seat}
            </dd>
          </>
        )}
        <dt className="opacity-60">{d.focusTime}</dt>
        <dd>{formatDuration(focusSec)}</dd>
        <dt className="opacity-60">{d.distance}</dt>
        <dd>{Math.round(plan.distanceNm * 1.852).toLocaleString(locale())} km</dd>
        <dt className="opacity-60">{d.aircraft}</dt>
        <dd>{AIRCRAFT[plan.aircraft].name}</dd>
        <dt className="opacity-60">{live ? d.break : d.holding}</dt>
        <dd>
          {dict.common.minutes(
            Math.round((live ? live.breakMs : flight.clock.pausedMsTotal) / 60_000),
          )}
        </dd>
        <dt className="opacity-60">{d.turbulence}</dt>
        <dd>{flight.turbulence}</dd>
      </dl>
      <button
        type="button"
        autoFocus
        onClick={onLayover}
        className="rounded bg-[var(--sf-amber)] px-4 py-3 font-mono font-semibold text-black focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
      >
        {longBreak ? d.toNight : d.toLayover}
      </button>
    </main>
  );
}
