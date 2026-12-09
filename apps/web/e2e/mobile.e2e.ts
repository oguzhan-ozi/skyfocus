import { devices, expect, test } from '@playwright/test';

// Phone viewport + touch (not the whole device: its `defaultBrowserType` can't be set per file).
const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } = devices['Pixel 7'];
test.use({ viewport, userAgent, deviceScaleFactor, isMobile, hasTouch });

test('phone: attribution folds away and the flight controls are tappable', async ({ page }) => {
  await page.goto('/?debug=1&demo=AYT-IST&t=1500');
  await expect(page.getByTestId('remaining')).toBeVisible({ timeout: 20_000 });
  // Narrow screens get MapLibre's (i) attribution; it starts open, then folds so it can't cover controls.
  await expect(page.locator('.maplibregl-ctrl-attrib.maplibregl-compact')).toHaveCount(1);
  await expect(page.locator('.maplibregl-compact-show')).toHaveCount(0, { timeout: 20_000 });

  await page.touchscreen.tap(200, 400); // controls auto-hide; a tap brings them back
  // A plain click (no force) fails if anything overlaps the button.
  await page.getByRole('button', { name: 'Duraklat' }).click();
  await expect(page.getByRole('button', { name: 'Devam et' })).toBeVisible();
  // No room beside the timer on a phone: the holding notice goes below its block, not over it.
  const notice = await page.getByRole('status').filter({ hasText: 'Bekleme turu' }).boundingBox();
  const route = await page.getByRole('img', { name: /Rotanın %\d+ kadarı uçuldu/ }).boundingBox();
  expect(notice && route && notice.y - (route.y + route.height)).toBeGreaterThanOrEqual(0);
});

test.describe('on its side', () => {
  test.use({ viewport: { width: viewport.height, height: viewport.width } });

  test('phone on its side: the flight credits fold too, off the controls', async ({ page }) => {
    await page.goto('/?debug=1&demo=AYT-IST&t=1500');
    await expect(page.getByTestId('remaining')).toBeVisible({ timeout: 20_000 });
    // Wider than 640 px, yet the full credits would wrap under the controls (D26).
    await expect(page.locator('.maplibregl-ctrl-attrib.maplibregl-compact')).toHaveCount(1);
    await expect(page.locator('.maplibregl-compact-show')).toHaveCount(0, { timeout: 20_000 });
  });
});

test('phone: the background map folds its credits too, off the text above them', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('combobox').fill('IST');
  await expect(page.getByRole('option').first()).toContainText('IST');
  await page.getByRole('combobox').press('Enter'); // a home airport brings the globe behind the page
  // Decorative and never dragged, so MapLibre alone would leave them open over the page bottom.
  const open = page.locator('.maplibregl-compact-show');
  await expect(open).toHaveCount(1, { timeout: 20_000 });
  await expect(open).toHaveCount(0, { timeout: 20_000 });
});
