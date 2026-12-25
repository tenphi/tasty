# Extract static CSS with Vite

Use this for `tastyStatic()` calls. Check the installed plugin major, [Babel peers and source syntax](static.md). Ordinary runtime components use [runtime setup](setup.md).

## React plugin 6

Install `@tastyle/compiler` and `@rolldown/plugin-babel` as dev dependencies if missing. Merge into the existing config. Keep `mode: 'inject'`: in file mode all modules import one CSS file, Vite reads it before the last module is compiled and the build loses rules without an error.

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
        ['@tastyle/compiler/babel-plugin', { mode: 'inject' }],
      ],
    }),
  ],
});
```

For `@vitejs/plugin-react` 5 or earlier pass the inner plugins list to `react({ babel: { plugins } })`. Keep a single transform. For custom names provide the build config to the Babel plugin. [Vite setup](../tasty-static-setup.md#vite)

Inject mode repeats the tokens and global styles of the config in each module and gives server HTML no CSS. For a CSS file instead write to `output: 'public/tasty.css'` with `injectImport: false` and add `<link rel="stylesheet" href="/tasty.css">` to `index.html`. Vite copies it after all modules are compiled.

Build from a clean checkout. Confirm the JavaScript, or the linked file, contains the rules of every module and no live `tastyStatic` call remains. Change a value and rebuild to check invalidation. If nothing is extracted, check that the transform includes the source file.
