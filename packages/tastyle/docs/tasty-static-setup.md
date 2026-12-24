# Setting Up Build-Time Extraction

The Babel plugin compiles [`tastyStatic()` calls](tasty-static.md) into CSS during the build. This page installs it, configures it for Babel, Vite and Next.js, and covers its build config, inject mode, and the programmatic API that extracts CSS without Babel.

---

## Requirements

Build-time extraction is in `@tastyle/compiler`. The peer dependencies it needs depend on your setup:

| Dependency                   | Version                | Required for                                         |
| ---------------------------- | ---------------------- | ---------------------------------------------------- |
| `@babel/core`                | 7.24+ or 8             | Babel plugin (`@tastyle/compiler/babel-plugin`)          |
| `@babel/helper-plugin-utils` | 7.24+ or 8             | Babel plugin                                         |
| `@babel/types`               | 7.24+ or 8             | Babel plugin                                         |
| `jiti`                       | >= 2.6                 | `configFile` only (Babel plugin and Next.js wrapper) |
| `babel-loader`               | any (10+ with Babel 8) | Next.js wrapper (`@tastyle/compiler/zero/next`)          |

Install the three Babel packages from the same major. Babel 8 itself needs Node 22.18+ or 24.11+, and `babel-loader` accepts it from version 10. `jiti` is loaded only to read a `configFile`; without it, `configFile` fails with an error that says to install it.

```bash
# Any Babel-based setup (Vite, custom Babel config, etc.)
pnpm add -D @tastyle/compiler @babel/core @babel/helper-plugin-utils @babel/types

# Next.js
pnpm add @tastyle/compiler
pnpm add -D @babel/core @babel/helper-plugin-utils @babel/types babel-loader

# Either, with configFile
pnpm add -D jiti
```

In a Next.js app `@tastyle/compiler` is not a dev dependency: `next start` loads `next.config`, which imports it, also on a server where only `dependencies` are installed. A library in [inject mode](#inject-mode) needs it in `dependencies` too.

---

## Babel Plugin

```javascript
// babel.config.js
module.exports = {
  plugins: [
    [
      '@tastyle/compiler/babel-plugin',
      {
        output: 'public/tasty.css',
        config: {
          states: {
            '@mobile': '@media(w < 768px)',
            '@dark': '@root(schema=dark)',
          },
          devMode: true,
        },
      },
    ],
  ],
};
```

`@dark` here uses `data-schema="dark"` as the root-state convention. If your app uses another root attribute, such as `data-theme`, swap the attribute name in the alias.

### Plugin Options

| Option         | Type                                       | Default       | Description                                                                                                                                                          |
| -------------- | ------------------------------------------ | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `output`       | `string`                                   | `'tasty.css'` | Path for the generated CSS file                                                                                                                                      |
| `mode`         | `'file' \| 'inject'`                       | `'file'`      | `'file'` writes CSS to disk; `'inject'` embeds it in the JavaScript (see [Inject Mode](#inject-mode))                                                                |
| `config`       | `TastyZeroConfig \| () => TastyZeroConfig` | `{}`          | The [build config](#the-build-config), or a function that returns it. Takes precedence over `configFile`                                                             |
| `configFile`   | `string`                                   | —             | Absolute path to a TS/JS module that default-exports the build config. A JSON-serializable alternative to `config`, required for Turbopack. Loaded with `jiti`       |
| `configDeps`   | `string[]`                                 | `[]`          | Absolute paths of files the config depends on, for cache invalidation                                                                                                |
| `injectImport` | `boolean`                                  | `true`        | Replace `@tastyle/compiler/static` imports with an import of the generated CSS file. Set to `false` to import the CSS yourself                                           |
| `resolve`      | `(source, importer) => string \| null`     | —             | Maps an import of a base from another file to its path, for aliases the plugin can't follow (see [Bases from other files](#bases-from-other-files))                  |

### The Build Config

`config`, or the module `configFile` names, is a `TastyZeroConfig`: the options of [`configure()`](configuration.md#options), such as `tokens`, `states`, `units`, `recipes`, `presets`, `keyframes`, `fontFaces`, `globalStyles`, `handlers` and `plugins`. The plugin writes the tokens, `properties` and `globalStyles` at the top of the output. Differences from `configure()`:

- `nonce`, `maxRulesPerSheet`, `forceTextInjection` and `gc` are not accepted: only the browser's injector uses them.
- `devMode` adds a comment with the source file to each rule. Default `false`.
- `namePrefix` defaults to `'ts'`, so build-time classes never collide with `tasty()` classes (`'t'`) on the same page. If you change one prefix, change the other ([Name Prefix](configuration.md#coexistence-with-build-time-extraction)).
- `propHandlers` and `batchInjection` have no effect: `tastyStatic()` takes styles, not props, and nothing is injected at runtime.

A config file keeps it JSON-serializable, which Turbopack needs:

```ts
// app/tasty-zero.config.ts
import type { TastyZeroConfig } from '@tastyle/compiler/babel-plugin';

import { tokens } from './theme';

export default {
  tokens,
  states: { '@mobile': '@media(w < 768px)' },
  recipes: {
    card: { padding: '4x', fill: '#surface', radius: '1r', border: true },
    elevated: { shadow: '2x 2x 4x #shadow' },
  },
} satisfies TastyZeroConfig;
```

List the files it imports (`./theme.ts` here) in `configDeps`, so a change to them rebuilds the CSS.

### TypeScript

If you add custom style properties, use module augmentation so `tastyStatic` recognizes them too. See [TypeScript](configuration.md#typescript) in the configuration docs.

---

## Vite

`@vitejs/plugin-react` 6 no longer runs Babel; add it with `@rolldown/plugin-babel` (`pnpm add -D @rolldown/plugin-babel`):

```typescript
// vite.config.ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import babel from '@rolldown/plugin-babel';

export default defineConfig({
  plugins: [
    react(),
    babel({
      plugins: [
        [
          '@tastyle/compiler/babel-plugin',
          {
            output: 'src/tasty.css',
            config: {
              states: { '@mobile': '@media(w < 768px)' },
            },
          },
        ],
      ],
    }),
  ],
});
```

With `@vitejs/plugin-react` 5 or older, pass the same `plugins` array to `react({ babel: { plugins } })` instead.

Keep `output` outside `public/`: the plugin replaces each `@tastyle/compiler/static` import with an import of the generated file, and Vite does not let JavaScript import files from `public/`. Vite then bundles the CSS like any other stylesheet.

---

## Next.js

The `withTastyZero` wrapper configures both **webpack** and **Turbopack**, whichever one Next.js uses:

```typescript
// next.config.ts
import { withTastyZero } from '@tastyle/compiler/zero/next';

export default withTastyZero({
  configFile: './app/tasty-zero.config.ts',
  configDeps: ['./app/theme.ts'],
})({
  reactStrictMode: true,
});
```

| Option       | Type                 | Default  | Description                                                                        |
| ------------ | -------------------- | -------- | ---------------------------------------------------------------------------------- |
| `mode`       | `'file' \| 'inject'` | `'file'` | `'file'` gives the CSS to Next.js; `'inject'` embeds it in the JavaScript          |
| `enabled`    | `boolean`            | `true`   | Enable or disable the plugin                                                       |
| `configFile` | `string`             | —        | Path to a module that default-exports the build config. Recommended, for Turbopack |
| `config`     | `TastyZeroConfig`    | —        | Inline build config, for a config that doesn't change during dev                   |
| `configDeps` | `string[]`           | `[]`     | Extra files the config depends on, for cache invalidation                          |

**Turbopack**, the default bundler since Next.js 16, needs Next.js 15.3 or later here. It gets `turbopack.rules` with `babel-loader` and JSON-serializable options. That is why it needs `configFile` (a path, loaded with `jiti`) rather than a `config` function, and `babel-loader` installed in your project.

**CSS injection:** every file that imports from `@tastyle/compiler/static` gets that import replaced with an import of its CSS, so you import no CSS yourself. Next.js bundles it like any other CSS that a file imports:

- A page loads the CSS of the files it uses. So put rules for every page, such as `tastyStatic('.heading', …)`, in a file that the root layout imports.
- The `@property` rules, tokens and global styles of the config come first, once. Next.js orders the rest as it orders imported CSS files: the rules of a file mostly come after those of the files it imports, but [Next.js can merge them in another order](https://nextjs.org/docs/app/api-reference/config/next-config-js/cssChunking). When a file has to override another one, use `tastyStatic(base, styles)` or a more specific selector.
- For the tokens and global styles on a page that uses no `tastyStatic()`, add `import '@tastyle/compiler/static'` to the root layout.
- Nothing is written to your project, and a build with a restored `.next/cache` has all the CSS.
- In `url()`, use a path from the root, such as `url(/hero.png)` for `public/hero.png`.

Imports of a base from another file follow the `paths` in your `tsconfig.json` or `jsconfig.json`, the aliases Next.js itself reads, so `@/` imports need no extra setup.

---

## Bases From Other Files

`tastyStatic(base, styles)` can extend a base imported from another file. The plugin finds the base through its import, not by its name, so the result is the same whatever order the bundler transforms the files in. When the file that defines the base hasn't been transformed yet, the plugin reads it from disk and evaluates its `tastyStatic()` call.

**Imports it follows:**

- Named, default and namespace imports (`tastyStatic(ui.button, …)`), under any local name
- Re-exports: `export { button } from './button'`, `export * from './button'` (barrel files), and `export * as ui from './ui'`
- Relative paths, with or without an extension; a `.js` path also finds the `.ts` file
- `paths` and `baseUrl` of the nearest `tsconfig.json` or `jsconfig.json`, including the configs it `extends` and, for a solution-style config, the ones it lists in `references`
- `#` imports from the nearest `package.json` `imports`
- Packages in `node_modules`, workspace packages included, through `exports` (or `module`, `main`)

**What a base can be:** a `tastyStatic(styles)` or `tastyStatic(base, styles)` call, or a `StaticStyle` the plugin already compiled, such as one a package ships in its build (file or inject mode). Its styles must be static literals, as in any `tastyStatic()` call.

**Other aliases**, such as a Vite `resolve.alias` or a webpack alias with no matching tsconfig `paths`, need the plugin's `resolve` option. It's asked before the built-in resolution:

```ts
import path from 'node:path';

const tastyOptions = {
  output: 'src/tasty.css',
  resolve: (source: string) =>
    source.startsWith('~/')
      ? path.resolve('src', source.slice(2))
      : null,
};
```

When the plugin can't resolve an import, can't find the export, or finds something other than a `StaticStyle`, the build fails with an error that names the file and line. It never falls back to a style with the same name somewhere else.

**Cached transforms:** bundlers cache each file's transform in dev mode, and some keep it between builds (webpack's filesystem cache, babel-loader's `cacheDirectory`, Turbopack's cache). Babel can't tell them that a file depends on the module its base comes from. So after you edit a base, files in other modules that extend it keep the old styles until they're transformed again: save them, or restart the dev server or clear the cache.

---

## Build Output

```tsx
// Source
import { tastyStatic } from '@tastyle/compiler/static';

const button = tastyStatic({
  padding: '2x 4x',
  fill: '#purple',
  color: '#white',
});

tastyStatic('.heading', { preset: 'h1' });
```

```tsx
// After the build
import './tasty.css';

const button = {
  className: 'ts3f783b5e ts070801e8',
  styles: { padding: '2x 4x', fill: '#purple', color: '#white' },
  toString() {
    return this.className;
  },
};
```

The `@tastyle/compiler/static` import becomes an import of the generated file (relative to the source file), and the selector-mode call is removed. The generated file:

```css
/* Generated by @tastyle/compiler/zero - DO NOT EDIT */

@property --current-color {
  syntax: '<color>';
  inherits: true;
  initial-value: currentcolor;
}

/* …the rest of Tasty's default @property rules (--white-color, --border-color, --gap, --transition, …), then config.properties */

.ts3f783b5e.ts3f783b5e {
  color: var(--white-color);
  --current-color: var(--white-color);
}

.ts3f783b5e.ts3f783b5e {
  background-color: var(--purple-color);
}

.ts070801e8.ts070801e8 {
  padding: 16px 32px;
}

.heading {
  font-size: var(--h1-font-size, var(--default-font-size));
  /* …line-height, letter-spacing, font-weight, and the rest of the h1 preset */
}
```

The file starts with Tasty's [default `@property` rules](dsl.md#default-properties) and your `config.properties`, written once. Styles are split into chunks (here appearance and spacing), each with its own class. Color tokens compile to custom properties: `#purple` becomes `var(--purple-color)`. Define it in `config.tokens` and the plugin writes it to `:root` in the same file. Units are literal (`2x` is `16px`). Selector-mode rules use the selector as written, without the doubled specificity of class rules.

---

## Inject Mode

**Inject mode** (`mode: 'inject'`) embeds the CSS in your JavaScript and injects it at runtime with a tiny injector. No CSS file is produced, so it suits **reusable components**, **extensions** and **libraries** whose consumers shouldn't manage a stylesheet.

```javascript
// babel.config.js
module.exports = {
  plugins: [
    [
      '@tastyle/compiler/babel-plugin',
      {
        mode: 'inject',
        config: {
          states: { '@mobile': '@media(w < 768px)' },
        },
      },
    ],
  ],
};
```

With Next.js, pass `mode: 'inject'` to `withTastyZero()`. The plugin ignores its `output` and `injectImport` options in this mode.

The `@tastyle/compiler/static` import is rewritten to `@tastyle/compiler/static/inject`, and each `tastyStatic()` call becomes an expression that injects its CSS and evaluates to a `StaticStyle`:

```tsx
import { injectCSS as _$i } from '@tastyle/compiler/static/inject';

_$i(
  '@property',
  '@property --current-color { … }\n@property --white-color { … }\n…',
);

const button =
  (_$i(
    'tsa903d61e ts070801e8',
    '.tsa903d61e.tsa903d61e { background-color: var(--purple-color); }\n.ts070801e8.ts070801e8 { padding: 16px 32px; }',
  ),
  {
    className: 'tsa903d61e ts070801e8',
    styles: { padding: '2x 4x', fill: '#purple' },
    toString() {
      return this.className;
    },
  });

_$i('.heading', '.heading { font-size: var(--h1-font-size, …); … }');
```

Each file that calls `tastyStatic()` starts by injecting Tasty's default `@property` rules and your `config.properties` under the `@property` id. `injectCSS()` skips an id it has already injected, so the page gets them once.

**Publishing a library:** list `@tastyle/compiler` in its `dependencies`. The built code imports `@tastyle/compiler/static/inject`, so the apps that install the library need it.

**Dev mode and HMR:** class names are content hashes (`ts` + MD5). When styles change, a new hash produces a new `_$i` call that injects fresh CSS; unchanged styles are skipped. Old CSS stays in the DOM, harmless since no element uses its classes.

**Limits:**

- **Client-side only**: styles are injected into the DOM, so server-rendered HTML has none. For server-rendered apps, use `mode: 'file'` or `tasty()`.
- **Larger JavaScript bundle**: the CSS ships inside it. Best suited to components and extensions, not a whole app's styles.

---

## Programmatic API

`@tastyle/compiler/zero` turns styles into CSS in Node without Babel or React, for build scripts or CSS shipped to other frameworks:

```ts
import {
  configure,
  extractStylesForSelector,
  extractStylesWithChunks,
} from '@tastyle/compiler/zero';

configure({
  units: { u: 'var(--unit)' },
  states: { '@dark': '@root(schema=dark)' },
});

extractStylesForSelector('.card', { padding: '2u', fill: '#surface' }).css;
// → '.card { padding: calc(2 * var(--unit)); background-color: … }'

extractStylesWithChunks({ display: 'flex', gap: '1u' });
// → [{ className: 'ts…', css: '.ts….ts… { … }' }]
```

`configure()` takes the [build config](#the-build-config) and replaces the previous configuration on each call; `resetConfig()` returns to the defaults. Options that shape the extracted rules apply: `states`, `units`, parse `functions`, `handlers`, `replaceTokens`, `recipes`, `plugins`, `namePrefix`. Definitions that become at-rules or global CSS of their own are not emitted with the rules: `tokens`, `globalStyles`, `fontFaces`, `counterStyles`, `properties` and `$$` `@function` definitions. Render tokens and global styles with `extractStylesForSelector(':root', tokens)` and `extractStylesForSelector(selector, styles)`.

`extractConfigProperties()` returns the `@property` rules the Babel plugin writes at the top of its output: Tasty's [default set](dsl.md#default-properties) (`#border`, `#outline`, `$gap`, `$radius`, `$transition`, …) overlaid with the configured `properties`, or with the `properties` map you pass it. Emit them once per stylesheet. Style handlers read several of these tokens with no fallback of their own (`border: true` reads `#border`, `transition` reads `$transition`), so without them those declarations resolve to nothing.

The configuration is process-wide and shared with the Babel plugin and the runtime `configure()` from `@tastyle/react`. The extractors re-apply their own configuration when the Babel plugin replaced it, but not after a runtime `configure()`: don't mix the runtime and build-time configuration in one process.

`extractStylesForSelector()` output starts with the `@keyframes` its rules animate (local `@keyframes` and configured `keyframes`) under hashed names the `animation` declarations are rewritten to. `extractStylesWithChunks()` returns class rules only.

`mergeStyles()` merges style objects with the rules `tasty(Base, { styles })` extends by (see [Extending vs. Replacing State Maps](dsl.md#extending-vs-replacing-state-maps)), so a build script can layer overrides onto source styles before extracting them:

```ts
import { extractStylesForSelector, mergeStyles } from '@tastyle/compiler/zero';

const styles = mergeStyles(checkboxStyles, {
  Indicator: { radius: '0.5r' },
});

extractStylesForSelector('.checkbox', styles).css;
```

To write the results to a file the way the Babel plugin does, use `createCSSWriter()`. It deduplicates blocks by key and prepends the generated-file header:

```ts
import {
  createCSSWriter,
  extractConfigProperties,
  extractStylesWithChunks,
} from '@tastyle/compiler/zero';

const writer = createCSSWriter('dist/tasty.css', { devMode: true });

for (const prop of extractConfigProperties()) {
  writer.add(`@property:${prop.name}`, prop.css);
}

for (const chunk of extractStylesWithChunks({ display: 'flex', gap: '1u' })) {
  writer.add(chunk.className, chunk.css, 'src/card.ts'); // source is a devMode comment
}

writer.write(); // also: has(key), getCSS(), clear(), getOutputPath()
```

---

## Common Issues

- **Rules are missing from the CSS file**: the Babel plugin writes the CSS of the files that its own process transformed. Don't split the files between processes (`thread-loader`), and don't keep transforms between builds (`cacheDirectory` of `babel-loader`, the filesystem cache of webpack). `withTastyZero()` has no such limit.
- **No CSS file is generated**: make sure the Babel plugin runs for the files that import `@tastyle/compiler/static`, and that the `output` path is writable.
- **Turbopack behaves inconsistently**: use `configFile` instead of an inline `config`, so the options stay JSON-serializable.
- **A file that extends a base keeps old styles**: its transform is cached; see [Bases from other files](#bases-from-other-files).

---

## Related

- [Build-Time Extraction (`tastyStatic`)](tasty-static.md): writing static styles
- [Configuration](configuration.md): every `configure()` option the build config takes
- [Plugins & Extension Points](plugins.md): which extension points work at build time
- [Server-Side Rendering](ssr.md): zero runtime with `tasty()` components
