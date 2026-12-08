import { describe, expect, it } from 'vitest';
import {
  dueAt,
  holdElapsedSec,
  isPaused,
  MAX_PAUSE_MS,
  pause,
  planTime,
  resume,
  setRate,
  startClock,
} from './clock';

const BLOCK = 3960;
const T0 = 1_700_000_000_000;
const s = (sec: number) => T0 + sec * 1000;

describe('flight clock', () => {
  it('runs in real time and stops at the gate', () => {
    const c = startClock(T0);
    expect(planTime(c, BLOCK, s(600))).toBe(600);
    expect(planTime(c, BLOCK, s(99_999))).toBe(BLOCK);
    expect(dueAt(c, BLOCK, s(10))).toBe(s(BLOCK));
  });

  it('freezes plan time while paused and continues from the same point', () => {
    let c = pause(startClock(T0), s(100));
    expect(isPaused(c, s(200))).toBe(true);
    expect(planTime(c, BLOCK, s(400))).toBe(100);
    expect(holdElapsedSec(c, s(400))).toBe(300);
    expect(dueAt(c, BLOCK, s(400))).toBeNull();
    c = resume(c, s(400), BLOCK);
    expect(planTime(c, BLOCK, s(450))).toBe(150);
    expect(c.pausedMsTotal).toBe(300_000);
    // The timer ends exactly at the gate: block time + pause.
    expect(dueAt(c, BLOCK, s(450))).toBe(s(BLOCK + 300));
  });

  it('survives a reload: the stored object alone gives the same answer', () => {
    const c = pause(startClock(T0), s(100));
    const reloaded = JSON.parse(JSON.stringify(c)) as typeof c;
    expect(planTime(reloaded, BLOCK, s(500))).toBe(planTime(c, BLOCK, s(500)));
  });

  it('resumes by itself after the maximum pause', () => {
    const c = pause(startClock(T0), s(100));
    const cap = MAX_PAUSE_MS / 1000;
    expect(isPaused(c, s(100 + cap + 1))).toBe(false);
    expect(planTime(c, BLOCK, s(100 + cap + 50))).toBe(150);
    expect(resume(c, s(100 + cap + 50), BLOCK).pausedMsTotal).toBe(MAX_PAUSE_MS);
  });

  it('changes debug speed without jumping, also while paused', () => {
    let c = setRate(startClock(T0), 200, s(10), BLOCK);
    expect(planTime(c, BLOCK, s(10))).toBe(10);
    expect(planTime(c, BLOCK, s(11))).toBe(210);
    c = setRate(pause(c, s(11)), 1, s(20), BLOCK);
    expect(isPaused(c, s(21))).toBe(true);
    expect(planTime(c, BLOCK, s(30))).toBe(210);
  });
});
