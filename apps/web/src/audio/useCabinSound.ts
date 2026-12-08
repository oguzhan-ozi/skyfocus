import type { FlightPhase } from '@skyfocus/flight-core';
import { useCallback, useEffect, useRef } from 'react';
import {
  announce,
  beltChime,
  hush,
  paChime,
  sleepAudio,
  startCabin,
  unlockAudio,
  type Cabin,
} from './cabin';
import { cuesBetween, PHASE_LEVEL, type Cue } from './cues';

type Line = Exclude<Cue, 'belt'> | 'welcome';
/** Announcement texts, built when spoken (they include time left and the local time). */
export type Lines = Record<Line, () => string> & { lang: string };

const CHIME_TO_SPEECH_MS = 1400;
/** Mode B altitudes jitter around 10,000 ft: keep the belt chime from chattering. */
const BELT_CHIME_GAP_MS = 60_000;

/**
 * Cabin hum that follows the flight phase, the belt chime, and one announcement per milestone.
 * `on`: the sound setting, null until it has loaded. `welcome`: just boarded (not a reload).
 */
export function useCabinSound(
  on: boolean | null,
  phase: FlightPhase,
  belt: boolean,
  welcome: boolean,
  lines: Lines,
): void {
  const linesRef = useRef(lines);
  useEffect(() => {
    linesRef.current = lines;
  });

  const cabin = useRef<Cabin | null>(null);
  const phaseRef = useRef(phase);
  useEffect(() => {
    phaseRef.current = phase;
    cabin.current?.level(PHASE_LEVEL[phase]);
  }, [phase]);

  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  useEffect(() => {
    if (on === false) sleepAudio(); // unlocked at boarding, but the passenger wants quiet
    if (!on) return;
    cabin.current = startCabin(PHASE_LEVEL[phaseRef.current]);
    // After a reload nobody has clicked yet: the first touch or key starts the sound.
    const resume = () => void unlockAudio();
    window.addEventListener('pointerdown', resume, { once: true });
    window.addEventListener('keydown', resume, { once: true });
    const pending = timers.current;
    return () => {
      cabin.current?.stop();
      cabin.current = null;
      for (const id of pending) clearTimeout(id);
      pending.clear();
      hush();
      window.removeEventListener('pointerdown', resume);
      window.removeEventListener('keydown', resume);
    };
  }, [on]);

  const said = useRef(new Set<Line>());
  const speak = useCallback((line: Line) => {
    if (said.current.has(line)) return;
    said.current.add(line);
    paChime();
    const { lang } = linesRef.current;
    const text = linesRef.current[line]();
    const id = setTimeout(() => {
      timers.current.delete(id);
      announce(text, lang);
    }, CHIME_TO_SPEECH_MS);
    timers.current.add(id);
  }, []);

  useEffect(() => {
    if (on && welcome) speak('welcome');
  }, [on, welcome, speak]);

  const prev = useRef({ phase, belt });
  const lastBelt = useRef(-Infinity);
  useEffect(() => {
    const cues = cuesBetween(prev.current, { phase, belt });
    prev.current = { phase, belt };
    if (!on) return;
    for (const cue of cues) {
      if (cue !== 'belt') speak(cue);
      else if (Date.now() - lastBelt.current > BELT_CHIME_GAP_MS) {
        lastBelt.current = Date.now();
        beltChime();
      }
    }
  }, [on, phase, belt, speak]);
}
