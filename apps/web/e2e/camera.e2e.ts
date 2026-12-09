import { expect, test } from '@playwright/test';

// With the map centre on the aircraft, looking down from cruise asked MapLibre for so many tiles
// that the tab froze within seconds (D20).
test('looking down from cruise keeps the page responsive', async ({ page }) => {
  await page.goto('/?debug=1&demo=AYT-IST&t=2000');
  const timer = page.getByTestId('remaining');
  await expect(timer).toBeVisible({ timeout: 30_000 });
  for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowDown'); // chase pitch 74° → 50°
  await page.waitForTimeout(8000);
  const before = await timer.textContent({ timeout: 5000 });
  await expect.poll(() => timer.textContent({ timeout: 5000 }), { timeout: 5000 }).not.toBe(before);
});
