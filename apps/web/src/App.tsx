import {
  buildFlightPlan,
  type AircraftId,
  type Airport,
  type FlightPlan,
} from '@skyfocus/flight-core';
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { aircraftForType, toFix } from './live/client';
import { LiveBoard, type LiveCandidate } from './live/LiveBoard';
import { LiveSession } from './live/LiveSession';
import { entryFor } from './logbook/entry';
import { unlockAudio } from './audio/cabin';
import { t } from './i18n';
import { getAirports } from './search/client';
import { planTime, startClock } from './session/clock';
import {
  clearActiveFlight,
  getSetting,
  loadActiveFlight,
  logFlight,
  saveActiveFlight,
  setSetting,
  type ActiveFlight,
  type Ticket,
} from './session/db';
import { FlightSession } from './session/FlightSession';
import { requestNotificationPermission } from './session/notify';
import { Arrival } from './terminal/Arrival';
import { Board } from './terminal/Board';
import { BoardingPass } from './terminal/BoardingPass';
import { Layover } from './terminal/Layover';
import { Terminal } from './terminal/Terminal';
import { UpdatePrompt } from './session/UpdatePrompt';

/** Break lengths (spec §6.1-9): 5 min, and a long "night stay" after every 4th flight. */
const Logbook = lazy(() => import('./logbook/Logbook'));

const SHORT_BREAK_MS = 5 * 60_000;
const LONG_BREAK_MS = 20 * 60_000;
const LEGS_PER_LONG_BREAK = 4;

interface StoredLayover {
  airport: string;
  endsAt: number;
  long: boolean;
}

type InFlight = { flight: ActiveFlight; plan: FlightPlan; origin: Airport; dest: Airport };
type Screen =
  | { kind: 'loading' }
  | { kind: 'terminal' }
  | { kind: 'board'; origin: Airport }
  | { kind: 'pass'; origin: Airport; dest: Airport }
  | ({ kind: 'flight'; intro: boolean } & InFlight)
  | { kind: 'liveBoard'; around: Airport }
  | ({ kind: 'live' } & InFlight)
  | ({ kind: 'arrived' } & InFlight)
  | { kind: 'layover'; airport: Airport; endsAt: number; long: boolean }
  | { kind: 'logbook' };

const params = new URLSearchParams(location.search);
const debug = params.get('debug') === '1';
/** Debug only: `?debug=1&demo=AYT-IST[&t=2000]` starts that flight right away (screenshots, phone FPS). */
const demo = debug ? params.get('demo') : null;

function newFlight(
  origin: Airport,
  dest: Airport,
  plan: FlightPlan,
  ticket?: Ticket,
  t0 = 0,
): ActiveFlight {
  const now = Date.now();
  return {
    id: 'current',
    mode: 'A',
    origin: origin.iata,
    dest: dest.iata,
    aircraft: plan.aircraft,
    blockTimeSec: plan.blockTimeSec,
    startedAt: now,
    clock: startClock(now, t0),
    turbulence: 0,
    ...(ticket ? { ticket } : {}),
  };
}

/**
 * Mode B follows whatever really flies: if the mapped type cannot plan the route (range), the
 * long-range type stands in — the plan only feeds the 3D model and the distance in the summary.
 */
function planFor(origin: Airport, dest: Airport, aircraft?: AircraftId): FlightPlan {
  try {
    return buildFlightPlan(origin, dest, aircraft);
  } catch {
    return buildFlightPlan(origin, dest, 'B789');
  }
}

/** Resolves IATA codes back to airports + plan; null if an airport no longer exists. */
async function restore(o: string, d: string, aircraft?: AircraftId) {
  const found = await getAirports([o, d]);
  const origin = found.find((a) => a.iata === o);
  const dest = found.find((a) => a.iata === d);
  if (!origin || !dest) return null;
  return { origin, dest, plan: planFor(origin, dest, aircraft) };
}

function newLiveFlight(c: LiveCandidate, plan: FlightPlan): ActiveFlight {
  const now = Date.now();
  return {
    id: 'current',
    mode: 'B',
    origin: c.origin.iata,
    dest: c.dest.iata,
    aircraft: plan.aircraft,
    blockTimeSec: Math.round(c.remainingSec),
    startedAt: now,
    clock: startClock(now),
    turbulence: 0,
    live: {
      hex: c.aircraft.hex,
      callsign: c.aircraft.callsign,
      lastFix: toFix(c.aircraft),
      breakMs: 0,
    },
  };
}

const airportByIata = async (iata: string | null) =>
  iata ? ((await getAirports([iata]).catch(() => []))[0] ?? null) : null;

export function App() {
  const [screen, setScreen] = useState<Screen>({ kind: 'loading' });
  const [home, setHome] = useState<Airport | null>(null);
  const [wakeLock, setWakeLock] = useState(true);
  const [passenger, setPassenger] = useState('');
  const [legs, setLegs] = useState(0);
  const screenRef = useRef(screen);
  useEffect(() => {
    screenRef.current = screen;
  }, [screen]);

  // Every arrival goes into the logbook (idempotent: a reload on this screen logs nothing new).
  useEffect(() => {
    if (screen.kind !== 'arrived') return;
    const { flight, plan, origin, dest } = screen;
    void logFlight(entryFor(flight, plan, origin, dest, 'completed', Date.now()));
  }, [screen]);

  useEffect(() => {
    void (async () => {
      setWakeLock(await getSetting('wakeLock', true));
      setPassenger(await getSetting('passengerName', ''));
      setLegs(await getSetting('journeyLegs', 0));
      setHome(await airportByIata(await getSetting<string | null>('homeAirport', null)));
      if (demo) {
        const [o = '', d = ''] = demo.toUpperCase().split('-');
        const r = await restore(o, d).catch(() => null);
        // Saved like a real flight: the resume below opens it, or its arrival once past the block time.
        const t = Number(params.get('t')) || 0;
        if (r) await saveActiveFlight(newFlight(r.origin, r.dest, r.plan, undefined, t));
      }
      // Resume a flight left by a reload or a closed app (spec §6.2).
      const active = await loadActiveFlight();
      const r =
        active && (await restore(active.origin, active.dest, active.aircraft).catch(() => null));
      if (active?.mode === 'B' && active.live && r) {
        return setScreen({ kind: 'live', flight: active, ...r });
      }
      if (active && r) {
        const done = planTime(active.clock, r.plan.blockTimeSec, Date.now()) >= r.plan.blockTimeSec;
        return setScreen(
          done
            ? { kind: 'arrived', flight: active, ...r }
            : { kind: 'flight', intro: false, flight: active, ...r },
        );
      }
      if (active) await clearActiveFlight();
      // …or a layover (an expired one opens the board at that airport).
      const lay = await getSetting<StoredLayover | null>('layover', null);
      const at = lay && (await airportByIata(lay.airport));
      if (lay && at) {
        if (Date.now() < lay.endsAt) return setScreen({ kind: 'layover', ...lay, airport: at });
        await setSetting('layover', null);
        return setScreen({ kind: 'board', origin: at });
      }
      setScreen({ kind: 'terminal' });
    })();
  }, []);

  const changeHome = (a: Airport) => {
    setHome(a);
    void setSetting('homeAirport', a.iata);
  };

  const onArrive = useCallback((flight: ActiveFlight) => {
    setScreen((s) => (s.kind === 'flight' ? { ...s, kind: 'arrived', flight } : s));
  }, []);

  const onLiveArrive = useCallback((flight: ActiveFlight, landedAt: Airport) => {
    // A diverted aircraft: the journey continues from where it really landed (spec §5.6).
    setScreen((s) => (s.kind === 'live' ? { ...s, kind: 'arrived', flight, dest: landedAt } : s));
  }, []);

  const onCancel = useCallback(() => {
    void clearActiveFlight();
    // Mode A: "return to departure" → logged as diverted; Mode B: "got off the plane". No stamp.
    const s = screenRef.current;
    if (s.kind === 'flight' || s.kind === 'live') {
      const status = s.kind === 'flight' ? 'diverted' : 'left';
      void logFlight(entryFor(s.flight, s.plan, s.origin, s.dest, status, Date.now()));
    }
    setScreen((s) =>
      s.kind === 'flight'
        ? { kind: 'board', origin: s.origin }
        : s.kind === 'live'
          ? { kind: 'terminal' } // "got off the plane" (Mode B)
          : s,
    );
  }, []);

  const endLayover = useCallback(() => {
    void setSetting('layover', null);
    setScreen((s) => (s.kind === 'layover' ? { kind: 'board', origin: s.airport } : s));
  }, []);

  const renderScreen = () => {
    switch (screen.kind) {
      case 'loading':
        return <p className="p-6 font-mono opacity-70">{t().app.openingTerminal}</p>;
      case 'terminal':
        return (
          <Terminal
            home={home}
            onHomeChange={changeHome}
            onPlanned={() => home && setScreen({ kind: 'board', origin: home })}
            onLive={() => home && setScreen({ kind: 'liveBoard', around: home })}
            onLogbook={() => setScreen({ kind: 'logbook' })}
          />
        );
      case 'logbook':
        return (
          <Suspense fallback={<p className="p-6 font-mono opacity-70">{t().app.openingLogbook}</p>}>
            <Logbook onBack={() => setScreen({ kind: 'terminal' })} />
          </Suspense>
        );
      case 'liveBoard':
        return (
          <LiveBoard
            around={screen.around}
            onBack={() => setScreen({ kind: 'terminal' })}
            onBoard={(c) => {
              requestNotificationPermission();
              unlockAudio();
              const plan = planFor(c.origin, c.dest, aircraftForType(c.aircraft.type));
              const f = newLiveFlight(c, plan);
              void saveActiveFlight(f);
              setScreen({ kind: 'live', flight: f, plan, origin: c.origin, dest: c.dest });
            }}
          />
        );
      case 'live':
        return screen.flight.live ? (
          <LiveSession
            key={screen.flight.startedAt}
            flight={{ ...screen.flight, live: screen.flight.live }}
            plan={screen.plan}
            origin={screen.origin}
            dest={screen.dest}
            debug={debug}
            wakeLock={wakeLock}
            onArrive={onLiveArrive}
            onCancel={onCancel}
          />
        ) : null;
      case 'board':
        return (
          <Board
            origin={screen.origin}
            onBack={() => setScreen({ kind: 'terminal' })}
            onPick={(dest) => setScreen({ kind: 'pass', origin: screen.origin, dest })}
          />
        );
      case 'pass':
        return (
          <BoardingPass
            origin={screen.origin}
            dest={screen.dest}
            passenger={passenger}
            onPassengerChange={(name) => {
              setPassenger(name);
              void setSetting('passengerName', name);
            }}
            wakeLock={wakeLock}
            onWakeLockChange={(on) => {
              setWakeLock(on);
              void setSetting('wakeLock', on);
            }}
            onBack={() => setScreen({ kind: 'board', origin: screen.origin })}
            onBoard={(ticket, plan) => {
              requestNotificationPermission();
              const f = newFlight(screen.origin, screen.dest, plan, ticket);
              void saveActiveFlight(f);
              setScreen({
                kind: 'flight',
                intro: true,
                flight: f,
                plan,
                origin: screen.origin,
                dest: screen.dest,
              });
            }}
          />
        );
      case 'flight':
        return (
          <FlightSession
            key={screen.flight.startedAt}
            flight={screen.flight}
            plan={screen.plan}
            dest={screen.dest}
            debug={debug}
            intro={screen.intro}
            wakeLock={wakeLock}
            onArrive={onArrive}
            onCancel={onCancel}
          />
        );
      case 'arrived': {
        const long = (legs + 1) % LEGS_PER_LONG_BREAK === 0;
        return (
          <Arrival
            flight={screen.flight}
            plan={screen.plan}
            dest={screen.dest}
            longBreak={long}
            onLayover={() => {
              const lay: StoredLayover = {
                airport: screen.dest.iata,
                endsAt: Date.now() + (long ? LONG_BREAK_MS : SHORT_BREAK_MS),
                long,
              };
              void clearActiveFlight();
              void setSetting('layover', lay);
              void setSetting('journeyLegs', legs + 1);
              setLegs(legs + 1);
              changeHome(screen.dest);
              setScreen({ kind: 'layover', ...lay, airport: screen.dest });
            }}
          />
        );
      }
      case 'layover':
        return (
          <Layover
            airport={screen.airport}
            endsAt={screen.endsAt}
            long={screen.long}
            onDone={endLayover}
          />
        );
    }
  };

  return (
    <>
      {renderScreen()}
      <UpdatePrompt hidden={screen.kind === 'flight' || screen.kind === 'live'} />
    </>
  );
}
