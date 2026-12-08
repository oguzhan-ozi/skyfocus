/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { defineConfig, type Plugin } from 'vite';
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

export default defineConfig({
  plugins: [react(), tailwindcss(), netlifyFunctions()],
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
});
