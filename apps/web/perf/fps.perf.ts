import { expect, test } from '@playwright/test';
import { cpus } from 'node:os';
import { gpuOf, logProblems, parseClock, PROFILES, report, sampleFps } from './util';

// Uncapped (fps=240) so the numbers show headroom over the app's default 30 fps cap (spec §8).
const url = (t: number) => `/?debug=1&demo=AYT-IST&t=${t}&fps=240`;
const CAMERAS = ['Takip', 'Pencere', 'Kokpit', 'Sinematik', 'Harita'];

for (const [profile, use] of Object.entries(PROFILES)) {
  test.describe(profile, () => {
    test.use(use);
    test(`FPS by scene and camera (${profile})`, async ({ page }) => {
      logProblems(page);
      await page.goto(url(0));
      const timer = page.getByTestId('remaining');
      await expect(timer).toBeVisible({ timeout: 30_000 });
      const block = parseClock((await timer.textContent()) ?? '0');
      report('env', { profile, cpu: cpus()[0]?.model, gpu: await gpuOf(page), blockSec: block });

      const scenes: Record<string, number> = {
        'apron (AYT, taxi)': 30,
        cruise: Math.round(block / 2),
        'approach (IST)': block - 240,
      };
      for (const [scene, t] of Object.entries(scenes)) {
        await page.goto(url(t));
        await expect(timer).toBeVisible({ timeout: 30_000 });
        report('fps', { profile, scene, camera: 'Takip', ...(await sampleFps(page)) });
        if (scene !== 'cruise') continue;
        for (const camera of CAMERAS.slice(1)) {
          await page.keyboard.press('KeyC');
          await expect(page.getByRole('button', { name: `Kamera modu: ${camera}` })).toBeAttached();
          report('fps', { profile, scene, camera, ...(await sampleFps(page)) });
        }
        await page.keyboard.press('KeyC'); // back to Takip: the mode is a saved setting
      }
    });
  });
}
