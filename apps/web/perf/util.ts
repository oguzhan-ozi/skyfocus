import { devices, type Page } from '@playwright/test';

const pixel = devices['Pixel 7'];
/** 1280×720 laptop window, and a mid-range phone (Pixel 7: 412×915 CSS px at DPR 2.625, touch). */
export const PROFILES = {
  desktop: { viewport: { width: 1280, height: 720 } },
  phone: {
    viewport: pixel.viewport,
    userAgent: pixel.userAgent,
    deviceScaleFactor: pixel.deviceScaleFactor,
    isMobile: pixel.isMobile,
    hasTouch: pixel.hasTouch,
  },
};

export const report = (name: string, data: unknown) =>
  console.log(`PERF ${name} ${JSON.stringify(data)}`);

/** Page crashes and errors end up in the perf log next to the numbers they may explain. */
export function logProblems(page: Page) {
  page.on('crash', () => report('crash', page.url()));
  page.on('pageerror', (e) => report('pageerror', e.message));
}

/** "1:05:09" / "45:11" → seconds. */
export const parseClock = (text: string) =>
  text.split(':').reduce((sec, part) => sec * 60 + Number(part), 0);

/** Renders per second from the debug overlay (`?debug=1`), sampled once a second after a warm-up. */
export async function sampleFps(page: Page, seconds = 6, warmupMs = 4000) {
  const overlay = page.getByText(/^\d+ fps$/);
  await page.waitForTimeout(warmupMs);
  const values: number[] = [];
  for (let i = 0; i < seconds; i++) {
    await page.waitForTimeout(1000);
    values.push(Number.parseInt((await overlay.textContent({ timeout: 5000 })) ?? '0', 10));
  }
  const avg = Math.round(values.reduce((a, b) => a + b, 0) / values.length);
  return { avg, min: Math.min(...values) };
}

/** The GPU Chromium renders with (the WebGL renderer string), for the report. */
export const gpuOf = (page: Page) =>
  page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    return ext && gl ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : 'unknown';
  });
