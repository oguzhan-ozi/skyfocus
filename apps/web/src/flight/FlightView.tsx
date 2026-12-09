import {
  blendSamples,
  holdingSample,
  sampleAt,
  type Airport,
  type FlightPlan,
  type FlightSample,
} from '@skyfocus/flight-core';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  holdElapsedSec,
  isPaused,
  MAX_PAUSE_MS,
  pause,
  planTime,
  resume,
  setRate,
  type FlightClock,
} from '../session/clock';
import { getSetting, setSetting } from '../session/db';
import { createFlightMap, type CameraOffset, type FlightMap, type Imagery } from '../map/flightMap';
import { CAMERA_MODES, type CameraMode } from '../map/cameraModes';
import { progressPath, routeLine } from '../map/route';
import type { LiveStatus, LiveTracker } from '../live/tracker';
import { unlockAudio } from '../audio/cabin';
import { useCabinSound } from '../audio/useCabinSound';
import { locale, useT } from '../i18n';
import { altitudeLabel, formatRemaining, localTime, seatbeltOn } from './labels';

const SPEEDS = [1, 10, 50, 100, 200];
/** Camera orbit limits, shared by mouse, touch and keyboard. */
const clampPitch = (deg: number) => Math.max(-74, Math.min(11, deg));
const clampZoom = (f: number) => Math.max(0.4, Math.min(40, f));
/** Sim seconds to fly from the hold back onto the planned track after resuming. */
const HOLD_EXIT_SEC = 45;

interface Props {
  plan: FlightPlan;
  title: string;
  clock: FlightClock;
  debug: boolean;
  /** Frame cap. Default: 60 with a mouse (smooth orbit), 30 on touch devices (battery, heat). */
  fpsCap?: number;
  onClockChange: (c: FlightClock) => void;
  onArrive: () => void;
  onCancel: () => void;
  /** Focus goal from the boarding pass. */
  goal?: string;
  /** Boarding: start far out and zoom in on the aircraft (spec §6.1-6). */
  intro?: boolean;
  /** Mode B: positions and the ETA come from a real aircraft instead of plan + clock. */
  live?: LiveView;
  /** Where we're going: city and time zone for the cabin announcements. */
  dest: Airport;
  /** Just boarded (not a reload): the captain says hello. */
  welcome?: boolean;
}

export interface LiveView {
  tracker: LiveTracker;
  callsign: string;
  onBreak: boolean;
  onToggleBreak: () => void;
}

const INTRO_MS = 3500;
/** Debug only: `&time=2026-12-04T20:00Z` shows the sky of that moment (night screenshots). */
const debugTime = new URLSearchParams(location.search).get('time');
const sunOffsetMs =
  debugTime && Number.isFinite(Date.parse(debugTime)) ? Date.parse(debugTime) - Date.now() : 0;
const IDLE_MS = 3000;

/** Renders a flight in 3D. All timing comes from `clock` (timestamp-based, see session/clock.ts). */
export default function FlightView(props: Props) {
  const {
    plan,
    title,
    clock,
    debug,
    fpsCap = window.matchMedia('(pointer: fine)').matches ? 60 : 30,
    onClockChange,
    onArrive,
    onCancel,
    goal,
    intro,
    live,
    dest,
    welcome,
  } = props;
  const d = useT();
  const liveRef = useRef(live);
  useEffect(() => {
    liveRef.current = live;
  }, [live]);
  const containerRef = useRef<HTMLDivElement>(null);
  const clockRef = useRef(clock);
  const cb = useRef({ onArrive, onClockChange });
  const offset = useRef<CameraOffset>({ bearingDeg: 0, pitchDeg: 0, zoomFactor: 1 });
  const [hud, setHud] = useState<{ s: FlightSample; fps: number; status: LiveStatus | null }>(
    () => ({
      s: live ? live.tracker.sample(Date.now()) : sampleAt(plan, clock.anchorT),
      fps: 0,
      status: live ? live.tracker.status(Date.now()) : null,
    }),
  );

  const [noMap, setNoMap] = useState(false);
  const mapRef = useRef<FlightMap | null>(null);
  const [imagery, setImagery] = useState<Imagery>('satellite');
  const imageryRef = useRef(imagery);
  useEffect(() => {
    void getSetting<Imagery>('imagery', 'satellite').then(setImagery);
  }, []);
  useEffect(() => {
    imageryRef.current = imagery;
    mapRef.current?.setImagery(imagery);
  }, [imagery]);
  const [camera, setCamera] = useState<CameraMode>('chase');
  const cameraRef = useRef(camera);
  useEffect(() => {
    void getSetting<CameraMode>('cameraMode', 'chase').then((m) =>
      setCamera(CAMERA_MODES.includes(m) ? m : 'chase'),
    );
  }, []);
  useEffect(() => {
    cameraRef.current = camera;
    mapRef.current?.setCameraMode(camera);
  }, [camera]);
  const nextCamera = useCallback(() => {
    setCamera((m) => {
      const next = CAMERA_MODES[(CAMERA_MODES.indexOf(m) + 1) % CAMERA_MODES.length] ?? 'chase';
      void setSetting('cameraMode', next);
      return next;
    });
  }, []);
  const toggleImagery = useCallback(() => {
    setImagery((i) => {
      const next = i === 'satellite' ? 'map' : 'satellite';
      void setSetting('imagery', next);
      return next;
    });
  }, []);

  // null until the setting has loaded, so a muted passenger never hears a first burst.
  const [sound, setSound] = useState<boolean | null>(null);
  useEffect(() => {
    void getSetting<boolean>('sound', true).then(setSound);
  }, []);
  const toggleSound = useCallback(() => {
    const next = sound === false;
    if (next) unlockAudio(); // inside the click/key: some browsers start audio only from a gesture
    setSound(next);
    void setSetting('sound', next);
  }, [sound]);

  useEffect(() => {
    clockRef.current = clock;
    cb.current = { onArrive, onClockChange };
  }, [clock, onArrive, onClockChange]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const tracker = liveRef.current?.tracker;
    const route = tracker ? tracker.route : routeLine(plan);
    const position = (now: number) => {
      if (tracker) return tracker.sample(now);
      const c = clockRef.current;
      const s = sampleAt(plan, planTime(c, plan.blockTimeSec, now));
      return isPaused(c, now) ? holdingSample(s, holdElapsedSec(c, now)) : s;
    };
    let map: FlightMap | null = null;
    try {
      map = createFlightMap(el, route, position(Date.now()), {
        aircraft: plan.aircraft,
        imagery: imageryRef.current,
        mode: cameraRef.current,
        now: () => Date.now() + sunOffsetMs,
      });
      mapRef.current = map;
    } catch (e) {
      // No WebGL (old device, blocked GPU): the focus timer is the product, the 3D view is optional.
      console.warn('SkyFocus: 3D view unavailable', e);
      queueMicrotask(() => setNoMap(true)); // rare error path; not a synchronous setState in the effect
    }
    let raf = 0;
    let lastFrame = performance.now();
    let lastHud = 0;
    let fpsWindow = { start: performance.now(), renders: 0 };
    let fps = 0;
    let wasPaused = false;
    let exit: { from: FlightSample; wall: number } | null = null;
    let arrived = false;
    let autoResumed: FlightClock | null = null;
    let introStart =
      intro && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? performance.now()
        : null;

    // rAF stops while the tab is hidden (spec §8: no rendering in the background); time does not.
    const frame = (perfNow: number) => {
      raf = requestAnimationFrame(frame);
      if (perfNow - lastFrame < 1000 / fpsCap - 2) return;
      const dt = (perfNow - lastFrame) / 1000;
      lastFrame = perfNow;
      const now = Date.now();
      const c = clockRef.current;
      const paused = isPaused(c, now);
      // The pause cap ran out: store the resume so the UI and the alarm see it too.
      if (c.pausedAt !== null && !paused && c !== autoResumed) {
        autoResumed = c;
        cb.current.onClockChange(resume(c, now, plan.blockTimeSec));
      }
      let s = position(now);
      if (paused) exit = { from: s, wall: now };
      else if (wasPaused && exit) exit = { ...exit, wall: now };
      wasPaused = paused;
      if (!paused && exit) {
        const k = ((now - exit.wall) / 1000) * (c.rate / HOLD_EXIT_SEC);
        if (k >= 1) exit = null;
        else s = blendSamples(exit.from, s, k);
      }
      if (introStart !== null) {
        const k = Math.min(1, (perfNow - introStart) / INTRO_MS);
        offset.current.zoomFactor = 1 + 24 * (1 - k) ** 3; // ease-out cubic
        if (k >= 1) introStart = null; // hand the zoom back to the user
      }
      map?.update(s, Math.min(5, dt * c.rate), offset.current);
      const status = tracker ? tracker.status(now) : null;
      if (!arrived && (status ? status.landed : s.t >= plan.blockTimeSec)) {
        arrived = true;
        cb.current.onArrive();
      }
      if (perfNow - lastHud > 250) {
        lastHud = perfNow;
        if (map && perfNow - fpsWindow.start >= 1000) {
          fps = Math.round(
            ((map.renders() - fpsWindow.renders) * 1000) / (perfNow - fpsWindow.start),
          );
          fpsWindow = { start: perfNow, renders: map.renders() };
        }
        setHud({ s, fps, status });
      }
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      map?.destroy();
      map = null;
      mapRef.current = null;
    };
    // intro only matters on first mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan, fpsCap]);

  const togglePause = useCallback(() => {
    if (liveRef.current) return liveRef.current.onToggleBreak();
    const c = clockRef.current;
    const now = Date.now();
    onClockChange(isPaused(c, now) ? resume(c, now, plan.blockTimeSec) : pause(c, now));
  }, [onClockChange, plan.blockTimeSec]);

  // Minimal UI (spec §6.1-7): controls fade after 3 s without input, but not from under a resting
  // mouse (its next click would go to the map); H hides everything.
  const [idle, setIdle] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [help, setHelp] = useState(false);
  const mouseOnControls = useRef(false);
  useEffect(() => {
    let faded = false;
    const fadeOut = () => {
      if (mouseOnControls.current) return;
      faded = true;
      setIdle(true);
    };
    let timer = setTimeout(fadeOut, IDLE_MS);
    const wake = () => {
      clearTimeout(timer);
      timer = setTimeout(fadeOut, IDLE_MS);
      if (!faded) return;
      faded = false;
      // Now, not on React's schedule: a click right after this move must land on the controls.
      flushSync(() => setIdle(false));
    };
    const events = ['pointermove', 'pointerdown', 'keydown', 'touchstart', 'wheel'] as const;
    for (const ev of events) window.addEventListener(ev, wake, { passive: true });
    return () => {
      clearTimeout(timer);
      for (const ev of events) window.removeEventListener(ev, wake);
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if ((e.target as HTMLElement).closest('input, textarea, select')) return;
      // Keyboard camera (the mouse/touch orbit, for keyboard users): arrows orbit, + − zoom.
      const o = offset.current;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        o.bearingDeg += e.key === 'ArrowRight' ? 10 : -10;
        return;
      }
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        o.pitchDeg = clampPitch(o.pitchDeg + (e.key === 'ArrowUp' ? 4 : -4));
        return;
      }
      if (e.key === '+' || e.key === '=' || e.key === '-') {
        o.zoomFactor = clampZoom(o.zoomFactor * (e.key === '-' ? 1.15 : 1 / 1.15));
        return;
      }
      if (e.repeat) return;
      if (e.key === '?' || (e.key === 'Escape' && help)) {
        setHelp((h) => !h);
        return;
      }
      if (e.code === 'Space' && !(e.target as HTMLElement).closest('button')) {
        e.preventDefault();
        togglePause();
      } else if (e.code === 'KeyC') {
        nextCamera();
      } else if (e.code === 'KeyV') {
        toggleImagery();
      } else if (e.code === 'KeyM') {
        toggleSound();
      } else if (e.code === 'KeyH') {
        setHidden((h) => !h);
      } else if (e.code === 'KeyF') {
        if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
        else void document.documentElement.requestFullscreen?.().catch(() => undefined);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [togglePause, toggleImagery, nextCamera, toggleSound, help]);

  const liveRoute = live?.tracker.route;
  const progress = useMemo(
    () => progressPath(liveRoute ?? routeLine(plan, 60), 168, 56),
    [plan, liveRoute],
  );

  const cancel = () => {
    if (window.confirm(d.flight.confirmEnd)) onCancel();
  };

  // Drag to orbit around the aircraft; wheel or two-finger pinch to zoom.
  const drag = useRef<{ x: number; y: number } | null>(null);
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const pinchGap = () => {
    const [a, b] = [...touches.current.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  const onPointerDown = (e: React.PointerEvent) => {
    touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    drag.current = touches.current.size === 1 ? { x: e.clientX, y: e.clientY } : null;
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerUp = (e: React.PointerEvent) => {
    touches.current.delete(e.pointerId);
    drag.current = null; // lifting one finger of a pinch must not turn into a jumpy orbit
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (touches.current.size === 2 && touches.current.has(e.pointerId)) {
      const before = pinchGap();
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const after = pinchGap();
      const o = offset.current;
      if (before > 0 && after > 0) o.zoomFactor = clampZoom((o.zoomFactor * before) / after);
      return;
    }
    if (!drag.current) return;
    const o = offset.current;
    o.bearingDeg += (e.clientX - drag.current.x) * 0.3;
    o.pitchDeg = clampPitch(o.pitchDeg - (e.clientY - drag.current.y) * 0.2);
    drag.current = { x: e.clientX, y: e.clientY };
  };
  const onWheel = (e: React.WheelEvent) => {
    const o = offset.current;
    o.zoomFactor = clampZoom(o.zoomFactor * Math.exp(e.deltaY * 0.0015));
  };

  const { s, fps, status } = hud;
  // From the clock prop, not the frame loop: the button must react at once even on slow devices.
  const paused = clock.pausedAt !== null;
  const fade = (on: boolean) => `fade-ui ${on ? 'opacity-0 pointer-events-none' : 'opacity-100'}`;
  const belt = seatbeltOn(s);
  const flown = progress.fractionAt(s.t);
  const remainingSec = status ? status.remainingSec : plan.blockTimeSec - s.t;
  const say = d.speech;
  const city = dest.city || dest.name;
  const timeLeft = () => say.duration(Math.round(remainingSec / 60));
  useCabinSound(sound, s.phase, belt, welcome ?? false, {
    lang: say.lang,
    welcome: () => say.welcome(city, timeLeft()),
    cruise: () => say.cruise,
    descent: () => say.descent(city, timeLeft()),
    landed: () => say.landed(city, localTime(new Date(), dest.tz)),
  });
  return (
    <div className="fixed inset-0 bg-[var(--sf-bg)]">
      <div
        className="absolute inset-0 isolate touch-none"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={onWheel}
        role="region"
        aria-label={d.flight.view3d(title)}
        aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown + -"
      >
        {/* MapLibre forces position: relative on its container, so it needs its own sized box. */}
        <div ref={containerRef} className="h-full w-full" />
        {camera === 'window' && (
          // Oval cabin window + vignette (spec §4.4); purely decorative, lets clicks through. Inside
          // the map box at z 1 so MapLibre's attribution (z 2) stays visible above it.
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 z-[1]"
            style={{
              background:
                'radial-gradient(ellipse 26% 40% at 50% 48%, transparent 92%, #d9dde3 94%, #c3c8cf 100%), radial-gradient(ellipse at center, transparent 55%, #0008 100%)',
            }}
          />
        )}
      </div>
      {camera === 'cockpit' && (
        <div
          aria-hidden
          className={`pointer-events-none absolute inset-x-0 bottom-24 mx-auto flex w-fit gap-6 rounded border border-emerald-400/40 bg-black/30 px-4 py-1 font-mono text-sm text-emerald-300 tabular-nums ${fade(hidden)}`}
        >
          <span>GS {Math.round(hud.s.gsKt)}</span>
          <span>HDG {String(Math.round(hud.s.headingDeg) % 360).padStart(3, '0')}</span>
          <span>ALT {Math.round(hud.s.altFt / 10) * 10}</span>
          <span>VS {Math.round(hud.s.vsFpm / 100) * 100}</span>
        </div>
      )}
      <div
        className={`pointer-events-none absolute inset-x-0 top-0 flex justify-between gap-4 p-4 pt-[max(1rem,env(safe-area-inset-top))] font-mono text-[var(--sf-ice)] [text-shadow:0_1px_3px_#000a] ${fade(hidden)}`}
      >
        <div>
          <div className="text-xs tracking-widest opacity-80">{title}</div>
          <div className="text-4xl tabular-nums" aria-live="off" data-testid="remaining">
            {formatRemaining(remainingSec)}
          </div>
          <svg
            viewBox="0 0 168 56"
            className="mt-2 h-14 w-42 rounded bg-black/35"
            role="img"
            aria-label={d.flight.flown(Math.round(flown * 100))}
          >
            <path d={progress.d} fill="none" stroke="#ffffff70" strokeWidth={2} />
            <path
              d={progress.d}
              fill="none"
              stroke="var(--sf-amber)"
              strokeWidth={2.5}
              pathLength={1}
              strokeDasharray={`${flown} 1`}
            />
          </svg>
        </div>
        {goal && (
          <p className="mt-1 hidden max-w-sm truncate text-center text-sm opacity-80 sm:block">
            {goal}
          </p>
        )}
        <div className="text-right text-sm">
          <div className="text-[var(--sf-amber)]">
            {d.phase[s.phase]} · {altitudeLabel(s.altFt, s.phase)}
          </div>
          <div className={`tabular-nums opacity-80 ${fade(idle)}`}>
            {Math.round(s.gsKt)} kt · {String(Math.round(s.headingDeg)).padStart(3, '0')}° ·{' '}
            {s.vsFpm > 50 ? '↑' : s.vsFpm < -50 ? '↓' : '→'}
            {Math.abs(Math.round(s.vsFpm / 100) * 100)} fpm
          </div>
          <div
            className={`mt-2 inline-block rounded px-2 py-0.5 text-xs tracking-widest ring-1 ${belt ? 'bg-[var(--sf-amber)] text-black ring-[var(--sf-amber)]' : 'opacity-40 ring-white/30'}`}
            role="img"
            aria-label={belt ? d.flight.beltOn : d.flight.beltOff}
          >
            {d.flight.belt}
          </div>
        </div>
      </div>
      {help && (
        <div
          role="dialog"
          aria-label={d.flight.shortcuts}
          className="absolute top-1/2 left-1/2 z-10 -translate-x-1/2 -translate-y-1/2 rounded bg-black/85 p-5 font-mono text-sm shadow-xl ring-1 ring-white/15"
        >
          <h2 className="mb-3 text-[var(--sf-amber)]">{d.flight.shortcuts}</h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5">
            {d.flight.keys.map(([key, what]) => (
              <Fragment key={key}>
                <dt className="text-right">
                  <kbd>{key}</kbd>
                </dt>
                <dd className="opacity-85">{what}</dd>
              </Fragment>
            ))}
          </dl>
          <button
            type="button"
            autoFocus
            onClick={() => setHelp(false)}
            className="mt-4 w-full rounded bg-white/10 px-3 py-1.5 hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-[var(--sf-amber)] focus-visible:outline-none"
          >
            {d.flight.close}
          </button>
        </div>
      )}
      {noMap && (
        <p className="absolute inset-x-0 top-1/2 text-center font-mono text-sm opacity-70">
          {d.flight.noMap}
        </p>
      )}
      {/* Phones have no room between the timer and the phase: these notices go below the timer. */}
      {live && status && (
        <p
          className={`absolute inset-x-0 top-[calc(max(1rem,env(safe-area-inset-top))+8rem)] mx-auto w-fit rounded bg-black/50 px-3 py-1 text-center font-mono text-xs sm:top-4 ${fade(hidden)}`}
        >
          <span className="text-red-400">{d.flight.live}</span> · {live.callsign} · {d.flight.eta}{' '}
          {new Date(status.etaMs).toLocaleTimeString(locale(), {
            hour: '2-digit',
            minute: '2-digit',
          })}
          <span className="block opacity-70">
            {status.signalLost ? d.flight.signalLost : d.flight.realAircraft}
          </span>
        </p>
      )}
      {live?.onBreak && (
        <p
          role="status"
          className="absolute inset-x-0 top-[calc(max(1rem,env(safe-area-inset-top))+11rem)] mx-auto w-fit rounded bg-black/60 px-4 py-2 text-center font-mono text-sm sm:top-24"
        >
          {d.flight.onBreak}
          <span className="block text-xs opacity-70">{d.flight.onBreakNote}</span>
        </p>
      )}
      {paused && (
        <p
          role="status"
          className="absolute inset-x-0 top-[calc(max(1rem,env(safe-area-inset-top))+11rem)] mx-auto w-fit rounded bg-black/60 px-4 py-2 text-center font-mono text-sm sm:top-24"
        >
          {d.flight.holding}
          <span className="block text-xs opacity-70">
            {d.flight.holdingNote(MAX_PAUSE_MS / 60_000)}
          </span>
        </p>
      )}
      <div
        className={`absolute right-4 bottom-[max(2.5rem,calc(env(safe-area-inset-bottom)+1.5rem))] flex flex-wrap justify-end gap-2 font-mono text-sm ${fade(idle || hidden)}`}
        onPointerEnter={(e) => (mouseOnControls.current = e.pointerType === 'mouse')}
        onPointerLeave={() => (mouseOnControls.current = false)}
      >
        <button
          type="button"
          onClick={togglePause}
          aria-keyshortcuts="Space"
          className="rounded bg-black/60 px-4 py-2 hover:bg-black/80 focus-visible:ring-2 focus-visible:ring-[var(--sf-amber)] focus-visible:outline-none"
        >
          {live
            ? live.onBreak
              ? d.flight.breakEnd
              : d.flight.breakStart
            : paused
              ? d.flight.resume
              : d.flight.pause}
        </button>
        <button
          type="button"
          onClick={nextCamera}
          aria-keyshortcuts="C"
          aria-label={d.flight.cameraMode(d.camera[camera])}
          className="rounded bg-black/60 px-4 py-2 hover:bg-black/80 focus-visible:ring-2 focus-visible:ring-[var(--sf-amber)] focus-visible:outline-none"
        >
          🎥 {d.camera[camera]}
        </button>
        <button
          type="button"
          onClick={toggleImagery}
          aria-pressed={imagery === 'satellite'}
          aria-keyshortcuts="V"
          className="rounded bg-black/60 px-4 py-2 hover:bg-black/80 focus-visible:ring-2 focus-visible:ring-[var(--sf-amber)] focus-visible:outline-none"
        >
          {imagery === 'satellite' ? d.flight.toMap : d.flight.toSatellite}
        </button>
        <button
          type="button"
          onClick={toggleSound}
          aria-pressed={sound !== false}
          aria-keyshortcuts="M"
          aria-label={d.flight.sound}
          className="rounded bg-black/60 px-4 py-2 hover:bg-black/80 focus-visible:ring-2 focus-visible:ring-[var(--sf-amber)] focus-visible:outline-none"
        >
          {sound === false ? '🔇' : '🔊'}
        </button>
        <button
          type="button"
          onClick={() => setHelp((h) => !h)}
          aria-expanded={help}
          aria-keyshortcuts="?"
          aria-label={d.flight.shortcuts}
          // Keyboards are rare on phones: the list only takes room from wider screens.
          className="hidden rounded bg-black/60 px-4 py-2 hover:bg-black/80 focus-visible:ring-2 focus-visible:ring-[var(--sf-amber)] focus-visible:outline-none sm:block"
        >
          ?
        </button>
        <button
          type="button"
          onClick={cancel}
          className="rounded bg-black/60 px-4 py-2 hover:bg-black/80 focus-visible:ring-2 focus-visible:ring-[var(--sf-amber)] focus-visible:outline-none"
        >
          {d.flight.end}
        </button>
      </div>
      {debug && !live && (
        // Above the controls row, which reaches this far left on narrow screens.
        <div
          className={`absolute bottom-36 left-4 flex items-center gap-2 rounded bg-black/60 p-2 font-mono text-xs ${fade(hidden)}`}
        >
          <span>×</span>
          {SPEEDS.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() =>
                onClockChange(setRate(clockRef.current, m, Date.now(), plan.blockTimeSec))
              }
              className={`rounded px-2 py-1 ${m === clock.rate ? 'bg-[var(--sf-amber)] text-black' : 'bg-white/10'}`}
            >
              {m}
            </button>
          ))}
          <span className="ml-2 tabular-nums">{fps} fps</span>
          <span className="tabular-nums opacity-70">t={Math.round(s.t)}s</span>
        </div>
      )}
    </div>
  );
}
