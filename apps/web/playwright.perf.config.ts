import { defineConfig } from '@playwright/test';
import base from './playwright.config';

// `npm run perf`: measurements for docs/REPORT.md, not feature checks. One worker so runs do not
// share the CPU/GPU; each test prints `PERF <name> <json>` lines.
export default defineConfig({
  ...base,
  testDir: 'perf',
  testMatch: '*.perf.ts',
  workers: 1,
  timeout: 6 * 60_000,
});
