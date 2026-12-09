import { expect, test, type CDPSession, type Page } from '@playwright/test';
import { report } from './util';

const MB = 1024 * 1024;

async function metrics(cdp: CDPSession) {
  await cdp.send('HeapProfiler.collectGarbage');
  const { metrics: list } = await cdp.send('Performance.getMetrics');
  const get = (name: string) => list.find((m) => m.name === name)?.value ?? 0;
  return {
    heapMB: Math.round((get('JSHeapUsedSize') / MB) * 10) / 10,
    nodes: get('Nodes'),
    listeners: get('JSEventListeners'),
  };
}

function watchWebGl(page: Page) {
  const warnings: string[] = [];
  page.on('console', (m) => {
    if (/WebGL|context lost/i.test(m.text())) warnings.push(m.text());
  });
  return warnings;
}

test('a long flight does not grow the heap (IST → JFK at ×200)', async ({ page, context }) => {
  const cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable');
  const webgl = watchWebGl(page);
  await page.goto('/?debug=1&demo=IST-JFK');
  await expect(page.getByTestId('remaining')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: '200', exact: true }).click({ force: true });
  const samples = [];
  for (let i = 0; i < 9; i++) {
    await page.waitForTimeout(20_000);
    samples.push({ t: (i + 1) * 20, ...(await metrics(cdp)) });
    if (await page.getByRole('heading', { name: /Hoş geldiniz/ }).isVisible()) break;
  }
  report('memory-long-flight', samples);
  const first = samples[1] ?? samples[0];
  const last = samples.at(-1);
  expect(first && last && last.heapMB - first.heapMB).toBeLessThan(20);
  expect(webgl).toEqual([]);
});

test('flights back to back release the map and WebGL (6 × board → cancel)', async ({
  page,
  context,
}) => {
  const cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable');
  const webgl = watchWebGl(page);
  page.on('dialog', (d) => void d.accept());
  await page.goto('/?debug=1');
  await page.getByRole('combobox').fill('IST');
  await expect(page.getByRole('option').first()).toContainText('IST');
  await page.getByRole('combobox').press('Enter');
  await page.getByRole('button', { name: /Rota Seç/ }).click();
  const departures = page.getByRole('region', { name: 'Uygun uçuşlar' }).getByRole('button');
  const samples = [];
  for (let i = 1; i <= 6; i++) {
    await departures.first().click();
    await page.getByRole('button', { name: 'Biniş Yap' }).click();
    await expect(page.getByTestId('remaining')).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(4000); // let the map load tiles and the model
    await page.mouse.move(200, 200); // the controls fade after 3 s idle: wake them first
    await page.mouse.move(220, 220);
    await page.getByRole('button', { name: 'Uçuşu bitir' }).click();
    await expect(departures.first()).toBeVisible({ timeout: 30_000 });
    samples.push({ flight: i, ...(await metrics(cdp)) });
  }
  report('memory-back-to-back', samples);
  const first = samples[0];
  const last = samples.at(-1);
  expect(first && last && last.heapMB - first.heapMB).toBeLessThan(15);
  // After the first flight (one-time warm-up) nothing may stay behind: a few nodes or a listener per
  // flight here is a whole old map kept alive (D23).
  const warm = samples[1];
  expect(warm && last && last.nodes - warm.nodes).toBeLessThanOrEqual(0);
  expect(warm && last && last.listeners - warm.listeners).toBeLessThanOrEqual(0);
  expect(webgl).toEqual([]);
});
