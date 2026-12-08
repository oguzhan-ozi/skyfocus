import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.e2e.ts', // not *.spec.ts: vitest would pick those up
  timeout: 60_000,
  use: {
    baseURL: 'http://localhost:4180',
    viewport: { width: 800, height: 450 },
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
