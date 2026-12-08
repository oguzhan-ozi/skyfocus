import { useEffect, useRef } from 'react';
import { Backoff } from './client';

/**
 * Runs `fn` now and every `everyMs` while the tab is visible (spec §3.4): hidden tabs do not poll,
 * coming back syncs with one request at once, errors back off exponentially.
 */
export function usePoll(fn: () => Promise<void>, everyMs: number, onError?: (e: unknown) => void) {
  const latest = useRef({ fn, onError });
  useEffect(() => {
    latest.current = { fn, onError };
  });
  useEffect(() => {
    const backoff = new Backoff(everyMs);
    let timer: ReturnType<typeof setTimeout> | undefined;
    let running = false;
    let stopped = false;
    const run = async () => {
      clearTimeout(timer);
      if (stopped || running || document.hidden) return;
      running = true;
      let delay = everyMs;
      try {
        await latest.current.fn();
        backoff.succeeded();
      } catch (e) {
        delay = backoff.failed(e);
        latest.current.onError?.(e);
      }
      running = false;
      if (!stopped) timer = setTimeout(() => void run(), delay);
    };
    const onVisible = () => {
      if (!document.hidden) void run();
    };
    document.addEventListener('visibilitychange', onVisible);
    void run();
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [everyMs]);
}
