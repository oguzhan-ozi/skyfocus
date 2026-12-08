import type { FlightPhase } from '@skyfocus/flight-core';

/** Engine and airflow loudness per phase, 0–1: loudest on the takeoff roll, quietest taxiing in. */
export const PHASE_LEVEL: Record<FlightPhase, number> = {
  TAXI_OUT: 0.35,
  TAKEOFF: 1,
  CLIMB: 0.8,
  CRUISE: 0.6,
  DESCENT: 0.5,
  APPROACH: 0.6,
  LANDING: 0.85,
  TAXI_IN: 0.3,
};

/** `belt`: the seat-belt chime; the rest are cabin announcements. */
export type Cue = 'belt' | 'cruise' | 'descent' | 'landed';

export interface CabinState {
  phase: FlightPhase;
  belt: boolean;
}

/** What the cabin hears when the HUD moves from `a` to `b` (sampled a few times a second). */
export function cuesBetween(a: CabinState, b: CabinState): Cue[] {
  const cues: Cue[] = [];
  if (a.belt !== b.belt) cues.push('belt');
  if (a.phase !== b.phase) {
    if (b.phase === 'CRUISE') cues.push('cruise');
    else if (b.phase === 'DESCENT') cues.push('descent');
    else if (b.phase === 'TAXI_IN') cues.push('landed');
  }
  return cues;
}
