import { expect, test, type Page } from '@playwright/test';

async function pickIstanbul(page: Page) {
  await page.getByRole('combobox').fill('IST');
  await expect(page.getByRole('option').first()).toContainText('IST');
  await page.getByRole('combobox').press('Enter');
}

test('the language switch translates the app and is remembered', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'tr');
  await expect(page.getByText('Bugün nereye uçuyoruz?')).toBeVisible();

  await page.getByRole('button', { name: 'English' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByText('Where are we flying today?')).toBeVisible();

  await page.reload();
  await expect(page.getByText('Where are we flying today?')).toBeVisible();
  await pickIstanbul(page);
  await page.getByRole('button', { name: /Pick a Route/ }).click();
  await expect(page.getByRole('heading', { name: /DEPARTURES · IST/ })).toBeVisible();
  await expect(page.getByRole('button', { name: '50 min', exact: true })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Continent' })).toContainText('Europe');

  await page.getByRole('button', { name: 'Back to the terminal' }).click();
  await page.getByRole('button', { name: 'Türkçe' }).click();
  await expect(page.getByText('Bugün nereye uçuyoruz?')).toBeVisible();
});

test.describe('an English browser', () => {
  test.use({ locale: 'en-US' });
  test('starts in English', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.getByText('Where are we flying today?')).toBeVisible();
  });
});
