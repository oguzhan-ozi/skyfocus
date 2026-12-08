let worker: Worker | null = null;

/** Calls `onDue` at wall time `dueAt` (epoch ms), even with the tab in the background. null disarms. */
export function armAlarm(dueAt: number | null, onDue: () => void): void {
  try {
    worker ??= new Worker(new URL('./alarm.worker.ts', import.meta.url), { type: 'module' });
  } catch {
    return; // No workers: the visibilitychange/rAF path still notices arrival when the user returns.
  }
  worker.onmessage = () => onDue();
  worker.postMessage({ dueAt });
}
