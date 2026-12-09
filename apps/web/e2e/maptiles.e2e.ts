import { expect, test } from '@playwright/test';

test('desktop: the flight credits fold into the (i) button too', async ({ page }) => {
  await page.goto('/?debug=1&demo=AYT-IST&t=1500');
  await expect(page.getByTestId('remaining')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.maplibregl-ctrl-attrib.maplibregl-compact')).toHaveCount(1);
  await expect(page.locator('.maplibregl-compact-show')).toHaveCount(0, { timeout: 20_000 });
});

test('the terminal clears the map caches and keeps the rest', async ({ page }) => {
  await page.goto('/');
  // What the service worker would have stored (D18), plus a cache that is not the map's.
  await page.evaluate(async () => {
    for (const name of ['map-satellite', 'map-vector', 'other'])
      await (await caches.open(name)).put('/x', new Response('tile'));
  });
  await page.getByRole('button', { name: 'Harita önbelleğini temizle' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'temizlendi' })).toBeVisible();
  const left = await page.evaluate(() => caches.keys());
  expect(left).toContain('other');
  expect(left.filter((n) => n.startsWith('map-'))).toEqual([]);
});

test('the service worker keeps the map tiles a flight has seen (D27)', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.goto('/?debug=1&demo=AYT-IST&t=2000'); // now controlled by the service worker
  await expect(page.getByTestId('remaining')).toBeVisible({ timeout: 30_000 });
  const count = (name: string) =>
    page.evaluate(async (n) => (await (await caches.open(n)).keys()).length, name);
  // Satellite tiles come through the keep:// protocol: they must still reach the cache.
  for (const name of ['map-satellite', 'map-vector', 'map-terrain'])
    await expect.poll(() => count(name), { timeout: 20_000 }).toBeGreaterThan(0);
});
