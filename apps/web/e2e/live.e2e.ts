import { expect, test, type Page } from '@playwright/test';
import { expectAccessible } from './axe';

// Mode B against mocked services: the proxy (adsb.lol) and adsbdb. Values are invented.
const inbound = {
  hex: 'abc123',
  callsign: 'TST101',
  type: 'A21N',
  lat: 40.55,
  lon: 29.6,
  altFt: 20000,
  gsKt: 420,
  trackDeg: 315,
  vsFpm: -1500,
  onGround: false,
};
const landed = {
  ...inbound,
  lat: 41.262,
  lon: 28.74,
  altFt: 0,
  gsKt: 18,
  vsFpm: 0,
  onGround: true,
};

async function mockLive(page: Page, state: { landed: boolean; limited?: boolean }) {
  await page.route('**/.netlify/functions/adsb?**', async (route) => {
    if (state.limited)
      return route.fulfill({ status: 429, headers: { 'Retry-After': '60' }, body: '{}' });
    const now = Date.now() / 1000;
    const a = { ...(state.landed ? landed : inbound), t: now - 1 };
    await route.fulfill({ json: { now, aircraft: [a] } });
  });
  await page.route('https://api.adsbdb.com/**', (route) =>
    route.fulfill({
      json: {
        response: {
          flightroute: {
            callsign: 'TST101',
            origin: { iata_code: 'ESB', icao_code: 'LTAC' },
            destination: { iata_code: 'IST', icao_code: 'LTFM' },
          },
        },
      },
    }),
  );
}

async function pickIstanbul(page: Page) {
  await page.goto('/?debug=1');
  await page.getByRole('combobox').fill('IST');
  await expect(page.getByRole('option').first()).toContainText('IST');
  await page.getByRole('combobox').press('Enter');
  await page.getByRole('button', { name: /Canlı Uçuşa Bin/ }).click();
}

test('Mode B: live list → board a real aircraft → break → it lands → arrival → layover', async ({
  page,
}) => {
  const state = { landed: false };
  await mockLive(page, state);
  await pickIstanbul(page);

  const row = page.getByRole('region', { name: 'Canlı uçuş listesi' }).getByRole('button', {
    name: /TST101 ESB → IST/,
  });
  await row.click();
  await expect(page.getByRole('region', { name: 'Seçilen uçuş' })).toContainText('ESB → IST');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Uçağa bin' }).click();

  await expect(page.getByText('● CANLI')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/Gerçek uçak: süre biraz değişebilir/)).toBeVisible();
  await expectAccessible(page);

  // A break does not stop the real aircraft.
  await page.keyboard.press('Space');
  await expect(page.getByRole('status')).toContainText('Moladasın');
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Molaya çık' })).toBeAttached();

  // The next poll (≤ 12 s) reports it on the ground at IST.
  state.landed = true;
  await expect(page.getByRole('heading', { name: /Hoş geldiniz/ })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByText('Canlı · TST101')).toBeVisible();
  await page.getByRole('button', { name: /Aktarmaya geç/ }).click();
  await expect(page.getByText('AKTARMA · IST')).toBeVisible();
});

test('Mode B: an exhausted quota is explained, not a crash', async ({ page }) => {
  await mockLive(page, { landed: false, limited: true });
  await pickIstanbul(page);
  await expect(page.getByRole('alert')).toContainText('kotası');
  await expectAccessible(page);
});
