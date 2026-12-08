import { t } from '../i18n';

/** Ask once, from the "start flight" click (browsers require a user gesture). */
export function requestNotificationPermission(): void {
  if ('Notification' in window && Notification.permission === 'default') {
    void Notification.requestPermission().catch(() => undefined);
  }
}

/** Shows a notification only while the app is in the background. */
export function notify(body: string): void {
  if (!document.hidden || !('Notification' in window) || Notification.permission !== 'granted')
    return;
  const options = { body, tag: 'skyfocus', icon: '/pwa-192x192.png' };
  // Android Chrome only allows notifications through the service worker; desktop works either way.
  const viaWorker = navigator.serviceWorker?.getRegistration().then((r) => {
    if (!r) throw new Error('no service worker');
    return r.showNotification('SkyFocus', options);
  });
  void (viaWorker ?? Promise.reject(new Error('no service worker'))).catch(() => {
    try {
      new Notification('SkyFocus', options);
    } catch {
      // no way to notify on this browser; the arrival screen still shows
    }
  });
}

export const notifyArrival = (city: string) => notify(t().notify.arrival(city));
