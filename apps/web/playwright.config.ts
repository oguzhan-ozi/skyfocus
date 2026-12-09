import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.e2e.ts', // not *.spec.ts: vitest would pick those up
  timeout: 60_000,
  // Parallel WebGL flights share the CPU and the GPU. The default (half the cores: 8 here) starved
  // first loads past any sane timeout; 4 runs the suite in ~1.7 min. Still, give the UI 10 s to answer.
  workers: 4,
  expect: { timeout: 10_000 },
  use: {
    baseURL: 'http://localhost:4180',
    viewport: { width: 800, height: 450 },
    // The UI follows the browser language; the tests read Turkish (i18n.e2e.ts switches to English).
    locale: 'tr-TR',
    // New headless mode can use the real GPU; the default headless shell renders WebGL in software
    // (SwiftShader), where 3D frames take seconds and Playwright's "stable element" checks time out.
    channel: 'chromium',
    launchOptions: { args: ['--ignore-gpu-blocklist', '--enable-gpu'] },
  },
  webServer: {
    command: 'node ../../node_modules/vite/bin/vite.js preview --port 4180 --strictPort',
    port: 4180,
    reuseExistingServer: false,
  },
});
