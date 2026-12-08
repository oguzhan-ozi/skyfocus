import { expect, test } from '@playwright/test';

type Spoken = { spoken: { text: string; lang: string }[] };

test('cabin: welcome on boarding, cruise and descent announcements, M mutes and is remembered', async ({
  page,
}) => {
  // Record announcements instead of playing them; no voices = the app's "browser picks one" path.
  await page.addInitScript(() => {
    const w = window as unknown as Spoken;
    w.spoken = [];
    speechSynthesis.getVoices = () => [];
    speechSynthesis.speak = (u) => void w.spoken.push({ text: u.text, lang: u.lang });
  });
  const spoken = () => page.evaluate(() => (window as unknown as Spoken).spoken.map((s) => s.text));

  await page.goto('/?debug=1');
  await page.getByRole('combobox').fill('IST');
  await expect(page.getByRole('option').first()).toContainText('IST');
  await page.getByRole('combobox').press('Enter');
  await page.getByRole('button', { name: /Rota Seç/ }).click();
  // 50 min at ×100: phases last several seconds, so every announcement is out before landing.
  await page.getByRole('button', { name: '50 dk', exact: true }).click();
  await page.getByRole('region', { name: 'Uygun uçuşlar' }).getByRole('button').first().click();
  await page.getByRole('button', { name: 'Biniş Yap' }).click();

  await expect
    .poll(spoken, { timeout: 15_000 })
    .toEqual([expect.stringMatching(/^Hoş geldiniz\. .+ uçuşumuz yaklaşık \d+ dakika sürecek/)]);
  expect(await page.evaluate(() => (window as unknown as Spoken).spoken[0]?.lang)).toBe('tr-TR');

  await page.getByRole('button', { name: '100', exact: true }).click();
  await expect.poll(spoken, { timeout: 30_000 }).toHaveLength(2);
  expect((await spoken())[1]).toMatch(/^Seyir irtifasına ulaştık/);
  await expect.poll(spoken, { timeout: 30_000 }).toHaveLength(3);
  expect((await spoken())[2]).toMatch(/varışı için alçalmaya başladık\. Yaklaşık \d+ dakika/);

  const sound = page.getByRole('button', { name: 'Ses' });
  await expect(sound).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('m');
  await expect(sound).toHaveAttribute('aria-pressed', 'false');
  // The setting is written to IndexedDB asynchronously: reload only once it is there.
  const stored = () =>
    page.evaluate(
      () =>
        new Promise<unknown>((resolve) => {
          const open = indexedDB.open('skyfocus');
          open.onsuccess = () => {
            const db = open.result;
            const get = db.transaction('settings').objectStore('settings').get('sound');
            get.onsuccess = () => {
              resolve((get.result as { value?: unknown } | undefined)?.value);
              db.close();
            };
          };
        }),
    );
  await expect.poll(stored).toBe(false);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Ses' })).toHaveAttribute('aria-pressed', 'false');
});
