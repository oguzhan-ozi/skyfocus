import { distanceNm, type Airport, type FlightPlan } from '@skyfocus/flight-core';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { nearestAirport } from '../search/client';
import { armAlarm } from '../session/alarm';
import { saveActiveFlight, type ActiveFlight, type LiveLink } from '../session/db';
import { notifyArrival } from '../session/notify';
import { useWakeLock } from '../session/useWakeLock';
import { fetchAircraft, toFix } from './client';
import { LiveTracker } from './tracker';
import { usePoll } from './usePoll';
import { t } from '../i18n';

const FlightView = lazy(() => import('../flight/FlightView'));

/** Spec §3.4: after boarding, only this aircraft, every 10–15 s. */
const FOLLOW_POLL_MS = 12_000;
/** Landed further than this from the planned destination → it diverted; log where it really is. */
const DIVERT_NM = 15;

interface Props {
  flight: ActiveFlight & { live: LiveLink };
  plan: FlightPlan;
  origin: Airport;
  dest: Airport;
  debug: boolean;
  wakeLock: boolean;
  onArrive: (f: ActiveFlight, landedAt: Airport) => void;
  onCancel: () => void;
}

/** Mode B counterpart of FlightSession: follows one real aircraft until it lands. */
export function LiveSession({
  flight: initial,
  plan,
  origin,
  dest,
  debug,
  wakeLock,
  onArrive,
  onCancel,
}: Props) {
  useWakeLock(wakeLock);
  const [tracker] = useState(() => new LiveTracker(initial.live.lastFix, origin, dest));
  // Boarded seconds ago (not a reload of a flight in progress): greet the passenger.
  const [welcome] = useState(() => Date.now() - initial.startedAt < 15_000);
  const flightRef = useRef(initial);
  const save = useCallback((live: Partial<LiveLink>) => {
    const f = flightRef.current;
    flightRef.current = { ...f, live: { ...f.live, ...live } };
    void saveActiveFlight(flightRef.current);
  }, []);

  const poll = useCallback(async () => {
    const a = await fetchAircraft(initial.live.hex);
    // Not in the answer = out of coverage right now; the tracker dead-reckons / simulates.
    if (!a) return;
    tracker.push(toFix(a), Date.now());
    save({ lastFix: tracker.lastFix });
    // While the tab is hidden no frames run: let the alarm worker ring at the ETA.
    const eta = tracker.status(Date.now()).etaMs;
    armAlarm(eta, () => notifyArrival(dest.city || dest.name));
  }, [initial.live.hex, tracker, save, dest]);
  usePoll(poll, FOLLOW_POLL_MS);
  useEffect(() => () => armAlarm(null, () => undefined), []);

  const arrive = useCallback(() => {
    const landedAt = Date.now();
    save({ landedAt });
    const f = tracker.lastFix;
    const done = (at: Airport) => onArrive(flightRef.current, at);
    if (distanceNm(f, dest) <= DIVERT_NM) return done(dest);
    void nearestAirport(f.lat, f.lon)
      .then((a) => done(a ?? dest))
      .catch(() => done(dest));
  }, [tracker, dest, save, onArrive]);

  // Breaks: the aircraft keeps flying; only the time is recorded (spec §6.2).
  const [breakFrom, setBreakFrom] = useState<number | null>(null);
  const toggleBreak = useCallback(() => {
    setBreakFrom((from) => {
      if (from === null) return Date.now();
      save({ breakMs: flightRef.current.live.breakMs + (Date.now() - from) });
      return null;
    });
  }, [save]);

  const live = useMemo(
    () => ({
      tracker,
      callsign: initial.live.callsign,
      onBreak: breakFrom !== null,
      onToggleBreak: toggleBreak,
    }),
    [tracker, initial.live.callsign, breakFrom, toggleBreak],
  );

  return (
    <Suspense fallback={<p className="p-6 font-mono">{t().common.loadingMap}</p>}>
      <FlightView
        plan={plan}
        title={`${origin.iata} → ${dest.iata} · ${initial.live.callsign}`}
        clock={initial.clock}
        debug={debug}
        fpsCap={30}
        onClockChange={() => undefined}
        onArrive={arrive}
        onCancel={onCancel}
        live={live}
        dest={dest}
        welcome={welcome}
      />
    </Suspense>
  );
}
