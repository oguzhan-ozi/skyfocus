import { expect, test } from '@playwright/test';
import { PROFILES, report } from './util';

// Lighthouse's mobile profile: Slow 4G (150 ms RTT, 1.6 Mbps down, 750 kbps up) and a 4× slower CPU.
const SLOW_4G = {
  offline: false,
  latency: 150,
  downloadThroughput: (1.6 * 1024 * 1024) / 8,
  uploadThroughput: (750 * 1024) / 8,
};

test.use(PROFILES.phone);

test('first and repeat load of the terminal on a throttled phone', async ({ page, context }) => {
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', SLOW_4G);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

  const measure = async (visit: string) => {
    // "Ready" = the airport search box can be typed into.
    await expect(page.getByRole('combobox')).toBeEnabled({ timeout: 120_000 });
    const m = await page.evaluate(async () => {
      const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
      const lcp = await new Promise<number>((resolve) => {
        new PerformanceObserver((list) =>
          resolve(list.getEntries().at(-1)?.startTime ?? 0),
        ).observe({
          type: 'largest-contentful-paint',
          buffered: true,
        });
        setTimeout(() => resolve(0), 1000);
      });
      const kb = (bytes: number) => Math.round(bytes / 1024);
      const resources = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
      return {
        readyMs: Math.round(performance.now()),
        fcpMs: Math.round(
          performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0,
        ),
        lcpMs: Math.round(lcp),
        transferredKB: kb(resources.reduce((sum, r) => sum + r.transferSize, nav.transferSize)),
        fromServiceWorker: nav.workerStart > 0,
      };
    });
    report('load', { visit, ...m });
  };

  await page.goto('/');
  await measure('first (empty cache)');
  // `ready` = the service worker installed, i.e. finished precaching the app (~4.6 MB). CDP throttling
  // does not reach the worker, so this time is unthrottled: on a real Slow 4G it is ~25 s, in the background.
  const t0 = Date.now();
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  report('precache', { unthrottledSeconds: Math.round((Date.now() - t0) / 1000) });
  await page.reload();
  await measure('repeat (service worker)');
});
