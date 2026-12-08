import {
  AIRCRAFT,
  buildFlightPlan,
  distanceNm,
  type AircraftId,
  type Airport,
  type FlightPlan,
} from '@skyfocus/flight-core';
import { useMemo, useState } from 'react';
import { formatDuration, localTime } from '../flight/labels';
import { unlockAudio } from '../audio/cabin';
import { useT } from '../i18n';
import type { Ticket } from '../session/db';
import { aircraftFor, barcodeBars, cabinLayout, cabinRows, dateKey, ticketInfo } from './ticket';

interface Props {
  origin: Airport;
  dest: Airport;
  passenger: string;
  onPassengerChange: (name: string) => void;
  wakeLock: boolean;
  onWakeLockChange: (on: boolean) => void;
  onBoard: (ticket: Ticket, plan: FlightPlan) => void;
  onBack: () => void;
}

const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Boarding pass (spec §6.1-5) + boarding scan (§6.1-6). */
export function BoardingPass(props: Props) {
  const { origin, dest, passenger, onPassengerChange, onBoard, onBack } = props;
  const [now] = useState(() => new Date());
  const d = useT().pass;
  const types = useMemo(() => aircraftFor(distanceNm(origin, dest)), [origin, dest]);
  const [aircraft, setAircraft] = useState<AircraftId | null>(null);
  const plan = useMemo(
    () => buildFlightPlan(origin, dest, aircraft ?? undefined),
    [origin, dest, aircraft],
  );
  const info = useMemo(
    () => ticketInfo(origin.iata, dest.iata, dateKey(now), plan.aircraft),
    [origin.iata, dest.iata, now, plan.aircraft],
  );
  const [seat, setSeat] = useState<string | null>(null);
  const [goal, setGoal] = useState('');
  const [scanning, setScanning] = useState(false);
  const [approved, setApproved] = useState(false);
  const seatNow = seat ?? info.seat;
  const arrival = new Date(now.getTime() + plan.blockTimeSec * 1000);

  const board = () => {
    unlockAudio(); // inside the click: some browsers start audio only from a gesture
    setScanning(true);
    const ticket: Ticket = {
      airline: info.airline,
      flightNo: info.flightNo,
      gate: info.gate,
      seat: seatNow,
      passenger: passenger.trim() || d.defaultName,
      goal: goal.trim(),
    };
    const fast = reduceMotion();
    setTimeout(() => setApproved(true), fast ? 200 : 1700);
    setTimeout(() => onBoard(ticket, plan), fast ? 600 : 3000);
  };

  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col gap-4 p-4 sm:p-6">
      <button
        type="button"
        onClick={onBack}
        disabled={scanning}
        className="self-start rounded px-2 py-1 font-mono opacity-70 hover:opacity-100"
      >
        {d.back}
      </button>

      <article
        aria-label={d.label}
        className={`relative overflow-hidden rounded-xl bg-[#f4f1ea] text-[#14213a] shadow-2xl ${scanning ? 'scan' : ''}`}
      >
        <header className="flex items-center justify-between bg-[#14213a] px-5 py-3 text-[#f4f1ea]">
          <span className="font-semibold tracking-wide">{info.airline}</span>
          <span className="font-mono text-sm">{d.header}</span>
        </header>
        <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2 px-5 pt-5">
          <div>
            <div className="text-xs opacity-70">{d.from}</div>
            <div className="font-mono text-5xl font-bold">{origin.iata}</div>
            <div className="truncate text-sm">{origin.city || origin.name}</div>
          </div>
          <div className="pb-6 text-center font-mono text-sm opacity-70">
            ✈<div>{formatDuration(plan.blockTimeSec)}</div>
          </div>
          <div className="text-right">
            <div className="text-xs opacity-70">{d.to}</div>
            <div className="font-mono text-5xl font-bold">{dest.iata}</div>
            <div className="truncate text-sm">{dest.city || dest.name}</div>
          </div>
        </div>

        <dl className="grid grid-cols-3 gap-x-4 gap-y-3 px-5 py-5 font-mono text-sm sm:grid-cols-4">
          <Field label={d.passenger} wide>
            <input
              value={passenger}
              onChange={(e) => onPassengerChange(e.target.value)}
              maxLength={32}
              placeholder={d.namePlaceholder}
              aria-label={d.nameLabel}
              disabled={scanning}
              className="w-full rounded bg-black/5 px-1 uppercase outline-none focus-visible:ring-2 focus-visible:ring-[#14213a]"
            />
          </Field>
          <Field label={d.flight}>{info.flightNo}</Field>
          <Field label={d.gate}>{info.gate}</Field>
          <Field label={d.boarding}>{localTime(now, origin.tz)}</Field>
          <Field label={d.arrival}>{localTime(arrival, dest.tz)}</Field>
          <Field label={d.seat}>
            <span className="text-lg font-bold">{seatNow}</span>
          </Field>
          <Field label={d.aircraft} wide>
            <select
              value={plan.aircraft}
              onChange={(e) => setAircraft(e.target.value as AircraftId)}
              aria-label={d.aircraftLabel}
              disabled={scanning}
              className="w-full rounded bg-black/5 outline-none focus-visible:ring-2 focus-visible:ring-[#14213a]"
            >
              {types.map((id) => (
                <option key={id} value={id}>
                  {AIRCRAFT[id].name}
                </option>
              ))}
            </select>
          </Field>
        </dl>

        <details className="px-5 pb-3 text-sm">
          <summary className="cursor-pointer opacity-70">{d.pickSeat}</summary>
          <SeatMap aircraft={plan.aircraft} seat={seatNow} onSeat={setSeat} />
        </details>

        <label className="mx-5 mb-4 flex flex-col gap-1 text-sm">
          <span className="text-xs opacity-70">{d.goal}</span>
          <input
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            maxLength={80}
            disabled={scanning}
            placeholder={d.goalPlaceholder}
            className="rounded bg-black/5 px-2 py-2 outline-none focus-visible:ring-2 focus-visible:ring-[#14213a]"
          />
        </label>

        <div className="flex items-end justify-between border-t-2 border-dashed border-[#14213a]/30 px-5 py-4">
          <svg aria-hidden viewBox="0 0 160 40" className="h-10 w-48">
            {
              barcodeBars(`${info.flightNo}${origin.iata}${dest.iata}${seatNow}`).reduce<{
                x: number;
                bars: React.ReactNode[];
              }>(
                (acc, w, i) => {
                  if (i % 2 === 0)
                    acc.bars.push(<rect key={i} x={acc.x} y={0} width={w} height={40} />);
                  acc.x += w + 0.4;
                  return acc;
                },
                { x: 0, bars: [] },
              ).bars
            }
          </svg>
          <span className="font-mono text-xs opacity-70">{dateKey(now)}</span>
        </div>
      </article>

      <p role="status" className="min-h-6 text-center font-mono text-sm">
        {approved ? d.approved : scanning ? d.scanning : ''}
      </p>
      <label className="flex items-center gap-2 self-center text-sm opacity-80">
        <input
          type="checkbox"
          checked={props.wakeLock}
          onChange={(e) => props.onWakeLockChange(e.target.checked)}
          className="accent-[var(--sf-amber)]"
        />
        {d.wakeLock}
      </label>
      <button
        type="button"
        onClick={board}
        disabled={scanning}
        autoFocus
        className="rounded bg-[var(--sf-amber)] px-4 py-3 font-mono text-lg font-semibold text-black focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none disabled:opacity-50"
      >
        {d.board}
      </button>
    </main>
  );
}

function Field({
  label,
  wide,
  children,
}: {
  label: string;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={wide ? 'col-span-2' : ''}>
      <dt className="text-xs opacity-70">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function SeatMap({
  aircraft,
  seat,
  onSeat,
}: {
  aircraft: AircraftId;
  seat: string;
  onSeat: (s: string) => void;
}) {
  const cols = cabinLayout(aircraft);
  const d = useT().pass;
  return (
    <div
      role="group"
      aria-label={d.seatMap}
      className="mt-2 grid max-h-48 gap-1 overflow-auto rounded bg-black/5 p-2"
      style={{ gridTemplateColumns: `2rem repeat(${cols.length}, minmax(0, 1.6rem))` }}
    >
      {Array.from({ length: cabinRows(aircraft) }, (_, r) => (
        <div key={r} className="contents">
          <span className="text-right font-mono text-xs opacity-70">{r + 1}</span>
          {cols.map((c, i) =>
            c === '' ? (
              <span key={i} />
            ) : (
              <button
                key={i}
                type="button"
                aria-label={d.seatLabel(`${r + 1}${c}`)}
                aria-pressed={seat === `${r + 1}${c}`}
                onClick={() => onSeat(`${r + 1}${c}`)}
                className="h-6 rounded-sm bg-[#14213a]/15 text-[10px] hover:bg-[#14213a]/30 aria-pressed:bg-[#14213a] aria-pressed:text-white"
              >
                {c}
              </button>
            ),
          )}
        </div>
      ))}
    </div>
  );
}
