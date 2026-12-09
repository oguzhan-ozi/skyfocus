import { expect, test } from '@playwright/test';
import { readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

// Runs on the build `npm run test:e2e` just made. `npm run analyze` shows what is inside each chunk.
const dist = new URL('../dist/', import.meta.url);
const gzipKB = (file: string) => gzipSync(readFileSync(new URL(file, dist))).length / 1024;

test('budget: the JS the first screen needs stays under 200 KB gzip (PLAN §4)', () => {
  // The entry and what index.html preloads; the map engine, three.js and the flight screen load lazily.
  const html = readFileSync(new URL('index.html', dist), 'utf8');
  const js = [...html.matchAll(/(?:src|href)="\/(assets\/[^"]+\.js)"/g)].flatMap((m) => m[1] ?? []);
  expect(js.length).toBeGreaterThan(0);
  const kb = js.reduce((sum, f) => sum + gzipKB(f), 0);
  expect(kb, `first-load JS ${kb.toFixed(1)} KB gzip: ${js.join(', ')}`).toBeLessThan(200);
});

test('budget: airport data stays under 1.5 MB (D9)', () => {
  const mb = statSync(new URL('data/airports.min.json', dist)).size / 1024 / 1024;
  expect(mb, `airports.min.json ${mb.toFixed(2)} MB`).toBeLessThan(1.5);
});
