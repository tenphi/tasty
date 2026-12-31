# Extract tastyStatic calls during the build

Use this for static class names in source modules. For an independent stylesheet use [Node](node.md). For prop-driven rendering see [React setup](setup.md).

In [Vite and Astro](vite.md) and in [Next.js](next.md#static-extraction) use the plugin for that tool, not the Babel plugin.

## Configure Babel

Use the project's existing pipeline. Install `@tastyle/compiler` as a dev dependency if missing. The three peers `@babel/core`, `@babel/helper-plugin-utils` and `@babel/types` must share major 7 (7.24+) or 8. Check [peer and Node requirements](../tasty-static-setup.md#requirements).

```js
// babel.config.cjs
module.exports = {
  plugins: [
    ['@tastyle/compiler/babel-plugin', { output: 'tasty.css' }],
  ],
};
```

Merge the plugin into the transform that actually sees the source.

```js
// src/stamp.js
import { tastyStatic } from '@tastyle/compiler/static';

export const stamp = tastyStatic({
  padding: '1x 2x',
  radius: '1r',
  opacity: { _: '1', pending: '.6' },
});
```

Use `className={stamp.className}` in JSX. Toggle `data-pending` by presence. Only literal styles are extractable. To extend a static base use `tastyStatic(stamp, { padding: '2x' })`.

- Provide build tokens, aliases and recipes through plugin `config` or a `configFile` with `jiti`. List imported files in `configDeps`. The lint config and runtime imports do not configure extraction.
- File mode inserts an import of one shared CSS file. A bundler can read that file before the last module is compiled and lose rules without an error. So with a bundler other than Vite and Next.js use `mode: 'inject'`, or `injectImport: false` and a `<link>` to the file. [Inject mode](../tasty-static-setup.md#inject-mode) embeds it in JS, and a library that publishes that JS needs `@tastyle/compiler` in `dependencies`.

Run a clean production build. Check transformed JS has the class list and no live call, the stylesheet loads once, and only the pending element dims. For stale cross-file overrides check [base resolution and caching](../tasty-static-setup.md#bases-from-other-files).
