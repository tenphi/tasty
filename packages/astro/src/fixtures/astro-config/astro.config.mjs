import { fileURLToPath, URL } from 'node:url';

import react from '@astrojs/react';
import { defineConfig } from 'astro/config';

import { tastyIntegration } from '../../astro.ts';

const source = (name) =>
  fileURLToPath(new URL(`../../${name}.ts`, import.meta.url));

// See `../astro-extraction/astro.config.mjs` for the other `@tastyle/*` names.
export default defineConfig({
  integrations: [
    react(),
    tastyIntegration({ config: './src/tasty-config.ts' }),
  ],
  vite: {
    resolve: {
      alias: {
        '@tastyle/astro/middleware': source('astro-middleware'),
        '@tastyle/astro/client': source('astro-client'),
      },
    },
  },
});
