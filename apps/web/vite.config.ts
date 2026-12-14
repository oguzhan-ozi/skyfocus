/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { visualizer } from 'rollup-plugin-visualizer';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { handle as adsbProxy } from '../../netlify/functions/adsb.ts';

// `vite preview` serves the production CSP from netlify.toml, so CSP breakage shows up locally and in e2e.
const csp = /Content-Security-Policy = "([^"]+)"/.exec(
  readFileSync(new URL('../../netlify.toml', import.meta.url), 'utf8'),
)?.[1];

/** Serves the Netlify Function in `vite dev`/`preview` too, at the same path as in production. */
const FUNCTION_PATH = '/.netlify/functions/adsb';
function netlifyFunctions(): Plugin {
  const mw = (req: IncomingMessage, res: ServerResponse, next: (e?: unknown) => void) => {
    adsbProxy(new URL(req.url ?? '/', 'http://localhost'))
      .then(async (r) => {
        res.statusCode = r.status;
        r.headers.forEach((v, k) => res.setHeader(k, v));
        res.end(await r.text());
      })
      .catch(next);
  };
  return {
    name: 'skyfocus-netlify-functions',
    configureServer: (s) => void s.middlewares.use(FUNCTION_PATH, mw),
    configurePreviewServer: (s) => void s.middlewares.use(FUNCTION_PATH, mw),
  };
}

const DAY = 24 * 60 * 60;
/** Tiles are cached only as the user sees them (OpenFreeMap forbids bulk prefetch), capped per source. */
const tileCache = (urlPattern: RegExp, cacheName: string, maxEntries: number) => ({
  urlPattern,
  handler: 'CacheFirst' as const,
  options: {
    cacheName,
    expiration: { maxEntries, maxAgeSeconds: 30 * DAY, purgeOnQuotaError: true },
    cacheableResponse: { statuses: [200] },
  },
});

const pwa = VitePWA({
  registerType: 'prompt', // never reload on its own: a flight may be in progress (see UpdatePrompt)
  injectRegister: false,
  manifest: {
    name: 'SkyFocus',
    short_name: 'SkyFocus',
    description: 'Odak süren kadar süren bir uçuş: Pomodoro, 3D dünya üstünde.',
    lang: 'tr',
    start_url: '/',
    display: 'standalone',
    background_color: '#0b1220',
    theme_color: '#0b1220',
    icons: [
      { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
      { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
      { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
      {
        src: 'maskable-icon-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  },
  workbox: {
    // App shell + everything Mode A needs offline: airport data and aircraft models.
    // Only the Latin font subsets: the UI is Turkish/English.
    globPatterns: [
      '**/*.{js,css,html,svg,png,ico}',
      '**/*latin*.woff2',
      'data/*.json',
      'models/*.glb',
    ],
    maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
    navigateFallbackDenylist: [/^\/\.netlify\//],
    // Live data (adsb proxy, adsbdb) is never cached: stale positions are worse than none.
    runtimeCaching: [
      {
        urlPattern: /^https:\/\/tiles\.openfreemap\.org\/(styles|fonts|sprites)\//,
        handler: 'StaleWhileRevalidate',
        options: {
          cacheName: 'map-style',
          expiration: { maxEntries: 300, maxAgeSeconds: 30 * DAY, purgeOnQuotaError: true },
          cacheableResponse: { statuses: [200] },
        },
      },
      // One orbit at cruise sees ~1,000 tiles: caps sized for a few routes, ~0.5 GB at most (D27).
      tileCache(/^https:\/\/tiles\.openfreemap\.org\//, 'map-vector', 4000),
      tileCache(/^https:\/\/server\.arcgisonline\.com\//, 'map-satellite', 6000),
      tileCache(/^https:\/\/s3\.amazonaws\.com\/elevation-tiles-prod\//, 'map-terrain', 2000),
      tileCache(/^https:\/\/gibs\.earthdata\.nasa\.gov\//, 'map-night', 1000),
    ],
  },
});

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    tailwindcss(),
    netlifyFunctions(),
    pwa,
    // `npm run analyze`: treemap of every chunk (gzip sizes), written next to dist so it is never deployed.
    mode === 'analyze' &&
      visualizer({
        filename: fileURLToPath(new URL('stats.html', import.meta.url)),
        gzipSize: true,
        template: 'treemap',
      }),
  ],
  define: {
    __APP_VERSION__: JSON.stringify(
      (
        JSON.parse(readFileSync(new URL('package.json', import.meta.url), 'utf8')) as {
          version: string;
        }
      ).version,
    ),
  },
  // Never inline fonts as data: URLs — the CSP allows fonts from 'self' only.
  build: { assetsInlineLimit: (file: string) => (/\.woff2?$/.test(file) ? false : undefined) },
  preview: { headers: csp ? { 'Content-Security-Policy': csp } : {} },
  test: { name: 'web', environment: 'node' },
}));
