import { fileURLToPath, URL } from 'node:url';

import react from '@astrojs/react';
import { defineConfig } from 'astro/config';

import { tastyIntegration } from '../../astro.ts';

// The `@tastyle/*` names resolve through `paths` in the nearest tsconfig.json,
// which Astro reads by itself. They cannot be an alias here: `astro.ts` uses them
// too, and it loads before this config exists.
export default defineConfig({
  integrations: [
    react(),
    tastyIntegration({
      islands: false,
      css: { mode: 'extract' },
    }),
  ],
  vite: {
    resolve: {
      alias: [
        {
          find: '@tenphi/tasty/ssr/astro-middleware-extract-static',
          replacement: fileURLToPath(
            new URL(
              '../../astro-middleware-extract-static.ts',
              import.meta.url,
            ),
          ),
        },
      ],
    },
  },
});
