import { expect, test, type Page } from '@playwright/test';
import { expectAccessible } from './axe';

const timer = (p: Page) => p.getByTestId('remaining');
const departures = (p: Page) =>
  p.getByRole('region', { name: 'Uygun uçuşlar' }).getByRole('button');

async function boardFirstFlight(page: Page, minutes: string) {
  await page.getByRole('button', { name: minutes, exact: true }).click();
  await departures(page).first().click();
  await expect(page.getByRole('article', { name: 'Biniş kartı' })).toBeVisible();
}

test('M6 happy path: terminal → board → boarding pass → flight → arrival → layover → next board', async ({
  page,
}) => {
  test.slow(); // flies a 90-minute leg and audits every screen
  await page.goto('/?debug=1');
  await expectAccessible(page);
  await page.getByRole('combobox').fill('qqqqqq');
  await expect(page.getByRole('option', { name: 'Sonuç yok' })).toBeVisible();
  await expectAccessible(page); // open list, no results

  // First run: choose where you are (mouse path).
  await page.getByRole('combobox').fill('antalya');
  await page.getByRole('option', { name: /^AYT/ }).click();
  await expect(page.getByText('Antalya International Airport')).toBeVisible();
  // Audit with the background globe loaded: its attribution links come with the map style.
  await expect(page.locator('.maplibregl-ctrl-attrib a').first()).toBeAttached({ timeout: 30_000 });
  await expectAccessible(page);

  await page.getByRole('button', { name: /Rota Seç/ }).click();
  await expect(page.getByRole('heading', { name: /KALKIŞLAR · AYT/ })).toBeVisible();
  await boardFirstFlight(page, '90 dk');
  const dest = (await page.locator('article .text-5xl').nth(1).textContent()) ?? '';
  expect(dest).toMatch(/^[A-Z0-9]{3}$/);

  await page.getByLabel('Yolcu adı').fill('Test Yolcu');
  await page.getByText('Koltuk seç').click();
  await page.getByRole('button', { name: 'Koltuk 3A' }).click();
  await expect(page.getByRole('button', { name: 'Koltuk 3A' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByPlaceholder(/Veritabanı/).fill('E2E hedefi');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Biniş Yap' }).click();
  await expect(page.getByRole('status')).toContainText('Biniş');
  await expect(timer(page)).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText('E2E hedefi')).toBeVisible();

  // Satellite is the default imagery; V / the button switch to the vector map and back.
  await page.getByRole('button', { name: 'Harita' }).click({ force: true });
  await expect(page.getByRole('button', { name: 'Uydu' })).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('KeyV');
  await expect(page.getByRole('button', { name: 'Harita' })).toBeAttached();
  // Camera modes cycle with C (spec §4.4).
  await expect(page.getByRole('button', { name: /Kamera modu: Takip/ })).toBeAttached();
  await page.keyboard.press('KeyC');
  await expect(page.getByRole('button', { name: /Kamera modu: Pencere/ })).toBeAttached();
  await page.keyboard.press('KeyC');
  await expect(page.getByRole('button', { name: /Kamera modu: Kokpit/ })).toBeAttached();

  // Pause = hold, survives a reload, Space resumes (M5).
  await page.getByRole('button', { name: 'Duraklat' }).click({ force: true });
  await expect(page.getByRole('status')).toContainText('Bekleme turundasınız');
  await expectAccessible(page);
  await page.waitForTimeout(1500);
  const frozen = (await timer(page).textContent()) ?? '';
  await page.reload();
  await expect(page.getByRole('status')).toContainText('Bekleme turundasınız');
  await expect(timer(page)).toHaveText(frozen, { timeout: 15_000 });
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Duraklat' })).toBeAttached();

  // Fly the rest at ×200 (debug only).
  await page.getByRole('button', { name: '200', exact: true }).click({ force: true });
  await expect(page.getByRole('heading', { name: /Hoş geldiniz/ })).toBeVisible({
    timeout: 90_000,
  });
  await expect(page.getByRole('img', { name: /Pasaport damgası/ })).toBeVisible();
  await expect(page.getByText(/· 3A$/)).toBeVisible(); // the chosen seat made it to the summary
  await expectAccessible(page);
  await page.getByRole('button', { name: /Aktarmaya geç/ }).click();

  // Layover persists across a reload, then the board opens from the destination.
  await expect(page.getByText(`AKTARMA · ${dest}`)).toBeVisible();
  await page.reload();
  await expect(page.getByText(`AKTARMA · ${dest}`)).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: /Molayı bitir/ }).click();
  await expect(
    page.getByRole('heading', { name: new RegExp(`KALKIŞLAR · ${dest}`) }),
  ).toBeVisible();
  await expect(departures(page).first()).toBeVisible({ timeout: 15_000 });
  await expectAccessible(page);
});

test('cancelling a flight returns to the departure board of the origin', async ({ page }) => {
  await page.goto('/?debug=1');
  await page.getByRole('combobox').fill('IST');
  await expect(page.getByRole('option').first()).toContainText('IST'); // keyboard path: wait, then Enter
  await page.getByRole('combobox').press('Enter');
  await page.getByRole('button', { name: /Rota Seç/ }).click();
  await boardFirstFlight(page, '50 dk');
  await page.getByRole('button', { name: 'Biniş Yap' }).click();
  await expect(timer(page)).toBeVisible({ timeout: 10_000 });
  // ? lists the keyboard shortcuts, Esc closes the list.
  await page.keyboard.press('?');
  const help = page.getByRole('dialog', { name: 'Klavye kısayolları' });
  await expect(help).toContainText('Kamerayı döndür');
  await expectAccessible(page);
  await page.keyboard.press('Escape');
  await expect(help).toBeHidden();
  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: 'Uçuşu bitir' }).click({ force: true });
  await expect(page.getByRole('heading', { name: /KALKIŞLAR · IST/ })).toBeVisible();
});

test('re-clicking the selected duration or continent does not hang the board', async ({ page }) => {
  await page.goto('/?debug=1');
  await page.getByRole('combobox').fill('IST');
  await expect(page.getByRole('option').first()).toContainText('IST');
  await page.getByRole('combobox').press('Enter');
  await page.getByRole('button', { name: /Rota Seç/ }).click();
  await expect(departures(page).first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: '50 dk', exact: true }).click(); // already selected
  await expect(departures(page).first()).toBeVisible({ timeout: 5_000 });
  await page.getByRole('group', { name: 'Kıta' }).getByRole('button', { name: 'Tümü' }).click();
  await expect(departures(page).first()).toBeVisible({ timeout: 5_000 });
});

test('a flight that ended while the app was closed shows the arrival screen', async ({ page }) => {
  await page.goto('/?debug=1&demo=IST-SAW&t=99999');
  await expect(page.getByRole('heading', { name: /Hoş geldiniz/ })).toBeVisible();
  await page.goto('/?debug=1'); // stored flight is past its block time
  await expect(page.getByRole('heading', { name: /Hoş geldiniz/ })).toBeVisible();
  await page.getByRole('button', { name: /Aktarmaya geç/ }).click();
  await expect(page.getByText('AKTARMA · SAW')).toBeVisible();
});

test('flight controls fade after 3 s, but not under a resting mouse; one move brings them back for the click', async ({
  page,
}) => {
  await page.goto('/?debug=1&demo=AYT-IST&t=2000');
  await expect(timer(page)).toBeVisible({ timeout: 30_000 });
  const pause = page.getByRole('button', { name: 'Duraklat' });
  const controls = pause.locator('..');
  await page.mouse.move(100, 100);
  await pause.hover();
  await page.waitForTimeout(3500);
  await expect(controls).not.toHaveClass(/pointer-events-none/);
  await page.mouse.move(100, 100);
  await expect(controls).toHaveClass(/pointer-events-none/, { timeout: 5000 });
  await pause.click({ force: true }); // move + click straight away, as a hand does
  await expect(page.getByRole('status')).toContainText('Bekleme turundasınız');
});
