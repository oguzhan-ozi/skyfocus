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
  try {
    new Notification('SkyFocus', { body, tag: 'skyfocus' });
  } catch {
    // shortcut: Android Chrome forbids `new Notification()` without a service worker; switch to
    // registration.showNotification when the PWA service worker lands in M10.
  }
}

export const notifyArrival = (city: string) =>
  notify(`${city} varış kapısındasınız — odak oturumu tamamlandı.`);
