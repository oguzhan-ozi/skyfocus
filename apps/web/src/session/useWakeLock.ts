import { useEffect } from 'react';

/** Keeps the screen on while `active` (spec §6.2). Silently does nothing where unsupported. */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let disposed = false;
    const acquire = () => {
      if (document.visibilityState !== 'visible') return;
      navigator.wakeLock
        .request('screen')
        .then((l) => (disposed ? void l.release() : (lock = l)))
        .catch(() => undefined);
    };
    // The browser drops the lock whenever the page is hidden; take it again on return.
    document.addEventListener('visibilitychange', acquire);
    acquire();
    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', acquire);
      void lock?.release().catch(() => undefined);
    };
  }, [active]);
}
