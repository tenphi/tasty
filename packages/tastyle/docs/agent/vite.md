# Extract static CSS with Vite

Use this for `tastyStatic()` calls, also in Astro. Check the [Babel peers and source syntax](static.md). Ordinary runtime components use [runtime setup](setup.md).

Install `@tastyle/compiler` and its Babel peers as dev dependencies if missing. Vite 6.3+. Merge the plugin into the existing config. Remove `@tastyle/compiler/babel-plugin` from the Babel options, with the `<link>` or import of its CSS file.

```js
// vite.config.mjs
import { tastyVite } from '@tastyle/compiler/zero/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tastyVite()],
});
```

- **Custom names** — Pass the build config as `config`, or its path as `configFile` with `jiti`. List the files it imports in `configDeps`. `tastyStatic()` doesn't read `configure()`: make the options the default export of one module, and use it for both.
- **Lazy routes** — If only lazy files call `tastyStatic()`, add `import '@tastyle/compiler/static'` to the entry, so the global styles come first.
- **Astro** — Put the plugin in `vite.plugins` of `astro.config.mjs`, with `configFile`: Astro does not notice an edit of an imported `config`. To override a configured token or global style on one page, use a more specific selector.
- **Vue and Svelte** — Call `tastyStatic()` in a `.ts` file and import the class names.
- **Libraries** — Library mode writes one CSS file that apps import. `mode: 'inject'` puts the CSS in the JavaScript instead, and server HTML then has none.
- **Rollup, Rolldown or webpack without Vite** — [Use the Babel plugin](../tasty-static-setup.md#the-css-file-in-a-bundler).

Each file imports its own CSS after that of the files it imports. To override a rule of another file use `tastyStatic(base, styles)`. [Vite setup](../tasty-static-setup.md#vite)

Build from a clean checkout. Confirm the CSS has the rules of every module and no live `tastyStatic` call remains. In the dev server edit a style and the config: both show without a restart.
