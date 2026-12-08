import { expect, test, type Page } from '@playwright/test';

/** Loads the app once online and waits until the service worker controls the page. */
async function installOnline(page: Page) {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload(); // the first visit isn't controlled yet (no clientsClaim: updates wait for the user)
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
}

test('installable: manifest with standalone display and 192/512 + maskable icons', async ({
  page,
}) => {
  await page.goto('/');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  expect(href).toBeTruthy();
  const manifest = (await (await page.request.get(href ?? '')).json()) as {
    display: string;
    start_url: string;
    icons: { sizes: string; purpose?: string }[];
  };
  expect(manifest.display).toBe('standalone');
  expect(manifest.start_url).toBe('/');
  const sizes = manifest.icons.map((i) => i.sizes);
  expect(sizes).toEqual(expect.arrayContaining(['192x192', '512x512']));
  expect(manifest.icons.some((i) => i.purpose === 'maskable')).toBe(true);
  for (const i of manifest.icons) expect(i.sizes).toMatch(/^\d+x\d+$/);
});

test('offline: Mode A boards and flies without a network; Mode B says why it is off', async ({
  page,
  context,
}) => {
  await installOnline(page);
  await context.setOffline(true);
  await page.reload();

  await page.getByRole('combobox').fill('IST');
  await expect(page.getByRole('option').first()).toContainText('IST');
  await page.getByRole('combobox').press('Enter');
  await expect(page.getByRole('button', { name: /Canlı Uçuşa Bin/ })).toBeDisabled();
  await expect(page.getByText(/Çevrimdışısın/)).toBeVisible();

  await page.getByRole('button', { name: /Rota Seç/ }).click();
  await page.getByRole('button', { name: '25 dk', exact: true }).click();
  await page.getByRole('region', { name: 'Uygun uçuşlar' }).getByRole('button').first().click();
  await page.getByRole('button', { name: 'Biniş Yap' }).click();
  await expect(page.getByTestId('remaining')).toBeVisible({ timeout: 15_000 });

  await context.setOffline(false);
  await expect(page.getByText(/Çevrimdışısın/)).toHaveCount(0);
});
