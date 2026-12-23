# Extract static CSS with Vite

Use this for `tastyStatic()` calls. Check the installed plugin major, [Babel peers and source syntax](static.md). Ordinary runtime components use [runtime setup](setup.md).

## React plugin 6

Install `@tastyle/compiler` and `@rolldown/plugin-babel` as dev dependencies if missing. Merge into the existing config. Keep output inside the source tree, outside `public/`, so Vite can follow the generated CSS import.

```js
// vite.config.mjs
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import babel from '@rolldown/plugin-babel';

export default defineConfig({
  plugins: [
    react(),
    babel({
      plugins: [
        ['@tastyle/compiler/babel-plugin', { output: 'src/tasty.css' }],
      ],
    }),
  ],
});
```

For `@vitejs/plugin-react` 5 or earlier pass the inner plugins list to `react({ babel: { plugins } })`. Keep a single transform. For custom names provide the build config to the Babel plugin. [Vite setup](../tasty-static-setup.md#vite)

Build from a clean checkout. Confirm the CSS asset contains the intended rules, the built page loads it and no live `tastyStatic` call remains. Change a value and rebuild to check invalidation. If nothing is extracted, check that the transform includes the source file.
