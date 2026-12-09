import type { Airport, FlightPlan } from '@skyfocus/flight-core';
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { armAlarm } from './alarm';
import { dueAt, type FlightClock } from './clock';
import { saveActiveFlight, type ActiveFlight } from './db';
import { notifyArrival } from './notify';
import { useWakeLock } from './useWakeLock';
import { t } from '../i18n';

const FlightView = lazy(() => import('../flight/FlightView'));

interface Props {
  flight: ActiveFlight;
  plan: FlightPlan;
  dest: Airport;
  debug: boolean;
  wakeLock: boolean;
  intro: boolean;
  onArrive: (f: ActiveFlight) => void;
  onCancel: () => void;
}

/** Owns the active flight: persistence, background alarm, notification, wake lock, tab-leave stats. */
export function FlightSession({
  intro,
  flight: initial,
  plan,
  dest,
  debug,
  wakeLock,
  onArrive,
  onCancel,
}: Props) {
  const [flight, setFlight] = useState(initial);
  useWakeLock(wakeLock);

  const update = useCallback((f: ActiveFlight) => {
    setFlight(f);
    void saveActiveFlight(f);
  }, []);

  const arrive = useCallback(() => {
    notifyArrival(dest.city || dest.name);
    onArrive(flight);
  }, [dest, flight, onArrive]);

  // Re-arm the wall-clock alarm whenever the clock changes (start, pause, resume, debug speed).
  useEffect(() => {
    armAlarm(dueAt(flight.clock, plan.blockTimeSec, Date.now()), arrive);
    return () => armAlarm(null, () => undefined);
  }, [flight.clock, plan.blockTimeSec, arrive]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) update({ ...flight, turbulence: flight.turbulence + 1 });
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [flight, update]);

  const onClockChange = useCallback(
    (clock: FlightClock) => update({ ...flight, clock }),
    [flight, update],
  );
  const debugFps = debug && Number(new URLSearchParams(location.search).get('fps'));

  return (
    <Suspense fallback={<p className="p-6 font-mono">{t().common.loadingMap}</p>}>
      <FlightView
        plan={plan}
        title={`${flight.origin} → ${flight.dest}`}
        clock={flight.clock}
        debug={debug}
        {...(debugFps ? { fpsCap: debugFps } : {})}
        onClockChange={onClockChange}
        onArrive={arrive}
        onCancel={onCancel}
        intro={intro}
        welcome={intro}
        dest={dest}
        {...(flight.ticket?.goal ? { goal: flight.ticket.goal } : {})}
      />
    </Suspense>
  );
}
