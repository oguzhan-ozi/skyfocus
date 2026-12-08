import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { projects: ['apps/*', 'packages/*', 'data/scripts', 'netlify'], passWithNoTests: true },
});
