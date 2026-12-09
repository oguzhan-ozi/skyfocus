import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { expectAccessible } from './axe';

test('logbook: a finished flight is logged, stamped, backed up, restored and deleted', async ({
  page,
}) => {
  // A flight that already ended → arrival → layover → board → terminal → logbook.
  await page.goto('/?debug=1&demo=IST-SAW&t=99999');
  await expect(page.getByRole('heading', { name: /Hoş geldiniz/ })).toBeVisible();
  await page.goto('/?debug=1'); // drop ?demo so the reload after "delete all" does not restart it
  await page.getByRole('button', { name: /Aktarmaya geç/ }).click();
  await page.getByRole('button', { name: /Molayı bitir/ }).click();
  await page.getByRole('button', { name: 'Terminale dön' }).click();
  // Logged today (a demo winds its clock forward, it does not start in the past); one day is no streak.
  await expect(page.getByText(/^Bugün \d+ dk odak$/)).toBeVisible();
  await page.getByRole('button', { name: /Seyir defteri/ }).click();

  await expect(page.getByRole('cell', { name: 'IST → SAW' })).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('tab', { name: 'Benim dünyam' }).click();
  // Audit the loaded map (its attribution links come with the style), not the loading fallback.
  await expect(page.locator('.maplibregl-ctrl-attrib a').first()).toBeAttached();
  await expectAccessible(page);
  await page.getByRole('tab', { name: 'Pasaport' }).click();
  await expect(page.getByRole('img', { name: /Pasaport damgası: TR SAW/ })).toBeVisible();
  await expectAccessible(page);

  await page.getByRole('tab', { name: 'Veri' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Yedeği indir' }).click();
  const file = await (await download).path();
  expect(JSON.parse(readFileSync(file, 'utf8'))).toMatchObject({
    app: 'skyfocus',
    schemaVersion: 1,
    flights: [{ origin: { iata: 'IST' }, dest: { iata: 'SAW' }, status: 'completed' }],
  });

  // Same file merged again: nothing duplicated. A broken file changes nothing.
  await page.getByLabel('Yedek dosyası seç').setInputFiles(file);
  await page.getByRole('button', { name: 'Birleştir' }).click();
  await expect(page.getByRole('status')).toHaveText('0 yeni uçuş eklendi.');
  await page.getByLabel('Yedek dosyası seç').setInputFiles({
    name: 'bad.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"app":"skyfocus","schemaVersion":1,"flights":"x"}'),
  });
  await expect(page.getByRole('alert')).toContainText('bozuk');
  await expectAccessible(page);

  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: 'Tüm verilerimi sil' }).click();
  await expect(page.getByRole('button', { name: /Seyir defteri/ })).toBeVisible();
  await page.getByRole('button', { name: /Seyir defteri/ }).click();
  await expect(page.getByText('Henüz uçuş yok')).toBeVisible();
});
