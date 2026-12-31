# Setting Up Build-Time Extraction

A Babel plugin compiles [`tastyStatic()` calls](tasty-static.md) into CSS during the build. In Vite and Next.js, Tasty runs it for you. Choose the section for your setup:

- [Vite, also with Astro](#vite)
- [Next.js](#nextjs)
- [Another build with Babel](#babel-plugin)
- [A library that brings its own CSS](#inject-mode)
- [A build script without Babel](#programmatic-api)

---

## Requirements

Install `@tastyle/compiler` and the peer dependencies that your setup needs:

| Dependency | Version | For |
| --- | --- | --- |
| `@babel/core`, `@babel/helper-plugin-utils`, `@babel/types` | 7.24 or newer, or 8 | Every setup except a build script. All three from the same major version |
| `vite` | 6.3 or newer | The Vite plugin |
| `babel-loader` | Any. 10 or newer with Babel 8 | The Next.js wrapper |
| `jiti` | 2, from 2.6.1 | The `configFile` option |

```bash
# Vite, or your own Babel config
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

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `output` | `string` | `'tasty.css'` | The path of the CSS file |
| `mode` | `'file' \| 'inject'` | `'file'` | `'file'` writes the CSS to a file. `'inject'` puts it in the JavaScript: see [Inject Mode](#inject-mode) |
| `config` | `TastyZeroConfig \| () => TastyZeroConfig` | `{}` | The [build config](#the-build-config), or a function that returns it. It wins over `configFile` |
| `configFile` | `string` | - | The path of a module that exports the build config as its default export. Needs `jiti` |
| `configDeps` | `string[]` | `[]` | The paths of other files that the config depends on. A change in one of them compiles the styles again |
| `injectImport` | `boolean` | `true` | Replaces the import of `@tastyle/compiler/static` with an import of the CSS file. With `false`, load the CSS yourself: see [The CSS File in a Bundler](#the-css-file-in-a-bundler) |
| `resolve` | `(source, importer) => string \| null` | - | Finds the file of an import that the plugin can't follow: see [Bases from other files](#bases-from-other-files) |

A relative path in `output`, `configFile` and `configDeps` starts at the working directory of the build.

### The CSS File in a Bundler

With `mode: 'file'`, all modules share one CSS file, and each of them imports it. A bundler reads that file once, often before the last module is compiled. Then the build has only a part of the rules, and ends without an error. The plugin warns about it when a second file has styles.

In Vite, use [`tastyVite()`](#vite), and in Next.js [`withTastyZero()`](#nextjs). There each module has its own CSS, so no rule gets lost. For other bundlers, such as webpack without Next.js, Rollup or Rolldown, Tasty has no plugin of its own. Use the Babel plugin with one of these:

- **`mode: 'inject'`** puts the CSS in the JavaScript. It works in development and in a build. See [its limits](#inject-mode).
- **`injectImport: false`** and a `<link>` to the file. The file is complete when the build ends. In development, a page can show old styles until you reload it, and the rules of a selector that you rename or remove, such as `tastyStatic('.card', { … })`, stay in the file until you restart. Write it to a folder that the bundler doesn't empty, such as `public`, and turn off each cache that stays between builds, such as `cacheDirectory` of `babel-loader`: a file from the cache isn't compiled, so its rules are missing.

A tool that compiles each file by itself, such as `@babel/cli`, has no such problem. The import is the path from the source file to the CSS file. So write the code to a folder at the depth of the source: `dist` for `src`, and not `dist/esm`.

### The Build Config

`config`, or the module `configFile` names, is a `TastyZeroConfig`: the options of [`configure()`](configuration.md#options), such as `tokens`, `states`, `units`, `recipes`, `presets`, `keyframes`, `fontFaces`, `globalStyles`, `handlers` and `plugins`. The plugin writes the tokens, `globalStyles`, `fontFaces` and the other at-rules at the top of the output, once. Differences from `configure()`:

- `nonce`, `maxRulesPerSheet`, `forceTextInjection` and `gc` are not accepted: only the browser's injector uses them.
- `devMode` adds a comment with the source file to each rule. Default `false`.
- `namePrefix` defaults to `'ts'`, so build-time classes never collide with `tasty()` classes (`'t'`) on the same page. If you change one prefix, change the other ([Name Prefix](configuration.md#coexistence-with-build-time-extraction)). Give a library a prefix of its own, such as `'mylib'`: a class name comes from the styles as you write them, so in two builds with one prefix, `padding: '2x'` has the same class, also when `x` is another size in each.
- `propHandlers`, `baseStyleProps` and `batchInjection` have no effect: `tastyStatic()` takes styles, not props, and nothing is injected at runtime.

`tastyStatic()` doesn't read `configure()`, and `tasty()` doesn't read the build config. In an app with both, put the options in a module of its own, as its default export. Import it in the module that calls `configure()`, and give the plugin its path as `configFile`.

Put the build config in a file of its own when it imports other modules, or for Turbopack, which can't pass a function to the plugin:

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

```typescript
// vite.config.ts
import { tastyVite } from '@tastyle/compiler/zero/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [
    react(),
    tastyVite({ config: { states: { '@mobile': '@media(w < 768px)' } } }),
  ],
});
```

It works next to `@vitejs/plugin-react`, with or without the React Compiler, and in an app without React. You need no other plugin to run Babel.

The options are those of [the Babel plugin](#plugin-options), without `output` and `injectImport`. A relative path in `configFile` and `configDeps` starts at [the `root` of Vite](https://vite.dev/config/shared-options.html#root).

**The CSS:** every file with `tastyStatic()` imports its own CSS, so you import none yourself. Vite bundles it like any other CSS that a file imports:

- A build has all the rules. A chunk that loads later brings its own CSS.
- The CSS of the config, such as tokens, fonts and global styles, comes first, once. The rules of a file come after those of the files it imports.
- Don't use this order to override a rule from another file. When two files have the same style, both have its rule, and the last one wins. A lazy chunk also brings its CSS later. Use `tastyStatic(base, styles)` or a more specific selector.
- For the CSS of the config on a page that uses no `tastyStatic()`, add `import '@tastyle/compiler/static'` to a file of the page. If only lazy files call `tastyStatic()`, add it to the entry file. Otherwise, a build can load the global styles after the rules of a lazy file, and then they win.
- In `url()`, `/hero.png` is `public/hero.png`. A relative path starts at the folder of the file that calls `tastyStatic()`, and in the config at the `root` of Vite. So don't use one in a base that a file in another folder extends.

**In development**, an edit of a style shows without a reload, and you never restart the server yourself. If [the config](#the-build-config) is in a file of its own, you have two ways to pass it:

- `configFile: './tasty-zero.config.ts'` needs `jiti`. List the files that it imports in `configDeps`.
- Import it in `vite.config.ts`, and pass it as `config`. Then Vite restarts its server after an edit.

**Files it compiles:** JavaScript and TypeScript, with or without JSX, and `.astro`. In a Vue or Svelte app, call `tastyStatic()` in a `.ts` file, and import the class names from there. The plugin leaves files in `node_modules` alone.

**Astro:** add the plugin to `astro.config.mjs`. Use `configFile`, because Astro doesn't restart when a file changes that its config imports:

```js
// astro.config.mjs
import { tastyVite } from '@tastyle/compiler/zero/vite';
import { defineConfig } from 'astro/config';

export default defineConfig({
  vite: {
    plugins: [tastyVite({ configFile: './tasty-zero.config.ts' })],
  },
});
```

- If the site has `tasty()` components too, they need [the integration](ssr.md#astro), which can share the configuration.
- To change a configured token or global style on one page, use a more specific selector, such as `body.wide` for `body`. In Astro, the CSS of the config isn't always first: a build can put the CSS of one page before the CSS that pages share, and the integration repeats a shared configuration at the end of the `<head>`.
- When a page has a component both in an island and outside of one, an edit of its static styles shows only in the island. Reload the page to see the rest.

**A library:** in [library mode](https://vite.dev/guide/build.html#library-mode), Vite writes the CSS to one file next to the JavaScript, and the apps have to import it. With [`mode: 'inject'`](#inject-mode) they don't. A library built with Rollup or tsdown needs [the Babel plugin](#the-css-file-in-a-bundler) instead.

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
| `configFile` | `string`             | -        | The path, from the project root, of a module that has the build config as its default export |
| `config`     | `TastyZeroConfig`    | -        | The build config itself, if it doesn't change during development                   |
| `configDeps` | `string[]`           | `[]`     | Other files that the config depends on, from the project root                      |

**Turbopack**, the default bundler of Next.js 16, needs Next.js 15.3 or newer here. It passes options to `babel-loader` as JSON, so use `configFile` when the config has a function or a plugin.

**What the config imports:** Next.js keeps the compiled files between builds. So list each file that the config imports in `configDeps`. For a package, list its `package.json`, such as `'./node_modules/@acme/tokens/package.json'`. Otherwise an update of the package doesn't change the CSS until you delete `.next`.

**The CSS:** every file with `tastyStatic()` imports its own CSS, so you import none yourself. Next.js bundles it like any other CSS that a file imports:

- A page loads the CSS of the files it uses. So put rules for every page, such as `tastyStatic('.heading', …)`, in a file that the root layout imports.
- The CSS of the config, such as tokens, fonts and global styles, comes first, once. Next.js orders the rest as it orders imported CSS files: the rules of a file mostly come after those of the files it imports, but [Next.js can merge them in another order](https://nextjs.org/docs/app/api-reference/config/next-config-js/cssChunking). When a file has to override another one, use `tastyStatic(base, styles)` or a more specific selector.
- For the CSS of the config on a page that uses no `tastyStatic()`, add `import '@tastyle/compiler/static'` to the root layout.
- Nothing is written to your project, and a build with a restored `.next/cache` has all the CSS.
- In `url()`, use a path from the root, such as `url(/hero.png)` for `public/hero.png`.

If your Next.js config is a function, call the wrapper inside of it: `export default (phase) => withTastyZero(options)(getConfig(phase))`.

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
  resolve: (source: string) =>
    source.startsWith('~/')
      ? path.resolve('src', source.slice(2))
      : null,
};
```

When the plugin can't resolve an import, can't find the export, or finds something other than a `StaticStyle`, the build fails with an error that names the file and line. It never falls back to a style with the same name somewhere else.

**Cached transforms:** `tastyVite()` and `withTastyZero()` compile a file again when its base changes. With the Babel plugin alone, bundlers cache each file's transform in dev mode, and some keep it between builds (webpack's filesystem cache, babel-loader's `cacheDirectory`). Babel can't tell them that a file depends on the module its base comes from. So after you edit a base, files in other modules that extend it keep the old styles until they're transformed again: save them, or restart the dev server or clear the cache.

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

The file starts with Tasty's [default `@property` rules](dsl.md#default-properties) and your `config.properties`, written once. Styles are split into chunks, each with its own class: here `fill` with `color`, and `padding`. Color tokens compile to custom properties: `#purple` becomes `var(--purple-color)`. Define it in `config.tokens` and the plugin writes it to `:root` in the same file. Units are literal (`2x` is `16px`). Selector-mode rules use the selector as written, without the doubled specificity of class rules.

---

## Inject Mode

With `mode: 'inject'`, the CSS is in your JavaScript, and a small function writes it to the page. There is no CSS file. Use it for a library or an extension whose users shouldn't have to import a stylesheet.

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

With Vite, pass `mode: 'inject'` to `tastyVite()`, and with Next.js to `withTastyZero()`. The plugin ignores its `output` and `injectImport` options in this mode.

The `@tastyle/compiler/static` import is rewritten to `@tastyle/compiler/static/inject`, and each `tastyStatic()` call becomes an expression that injects its CSS and evaluates to a `StaticStyle`:

```tsx
import { injectCSS as _$i } from '@tastyle/compiler/static/inject';

_$i('@property --current-color { … }\n@property --white-color { … }\n…');

const button =
  (_$i(
    '.tsa903d61e.tsa903d61e { background-color: var(--purple-color); }\n.ts070801e8.ts070801e8 { padding: 16px 32px; }',
  ),
  {
    className: 'tsa903d61e ts070801e8',
    styles: { padding: '2x 4x', fill: '#purple' },
    toString() {
      return this.className;
    },
  });

_$i('.heading { font-size: var(--h1-font-size, …); … }');
```

Each file that imports `@tastyle/compiler/static` starts with Tasty's default `@property` rules, and with the at-rules, tokens and global styles of your config. `injectCSS()` skips CSS that it has written already, so the page gets them once.

**Publishing a library:** list `@tastyle/compiler` in its `dependencies`. The built code imports `@tastyle/compiler/static/inject`, so the apps that install the library need it. Set [`namePrefix`](#the-build-config) in its `config`, or its classes can be those of the app or of another library.

**Hot reload:** changed styles get a new class name, so their CSS is added. The old CSS stays in the page, and no element uses it. A call with a selector, such as `tastyStatic('body', { … })`, and a definition in `'@property'` keep their old rules until you reload the page: the new rules come after them.

**Limits:**

- **Only in the browser**: server-rendered HTML has none of this CSS. For an app that renders on a server, use `mode: 'file'` or `tasty()`.
- **No relative URLs**: `url(./hero.svg)` starts at the address of the page, not at the folder of your file. Use a path from the root or a data URL.
- **Larger JavaScript**: the CSS is part of it, and each file that calls `tastyStatic()` has the tokens and global styles of your config again. An app with many such files or tokens can load [a CSS file with a `<link>`](#the-css-file-in-a-bundler) instead.

---

## Programmatic API

`@tastyle/compiler/zero` turns styles into CSS in Node, without Babel or React. Use it in a build script, for example to write the CSS of a library for another framework:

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

writer.write(); // also: has(key), size, getCSS(), clear(), getOutputPath()
```

---

## Common Issues

- **Rules are missing from the build, but the CSS file has them**: the bundler read the file too early. See [The CSS File in a Bundler](#the-css-file-in-a-bundler).
- **Rules are missing from the CSS file**: the Babel plugin writes the CSS of the files that its own process transformed. Don't split the files between processes (`thread-loader`), and don't keep transforms between builds (`cacheDirectory` of `babel-loader`, the filesystem cache of webpack). `tastyVite()` and `withTastyZero()` have no such limit.
- **No CSS file is generated**: make sure the Babel plugin runs for the files that import `@tastyle/compiler/static`, and that the `output` path is writable.
- **"tastyStatic() was called at runtime"**: the Babel plugin did not process that file. Check that the plugin runs for it, and that it isn't in `node_modules`.
- **Turbopack ignores or refuses a part of the config**: it takes only JSON in `config`. Use `configFile`.
- **A file that extends a base keeps old styles**: its transform is cached; see [Bases from other files](#bases-from-other-files).

---

## Related

- [Build-Time Extraction (`tastyStatic`)](tasty-static.md): writing static styles
- [Configuration](configuration.md): every `configure()` option the build config takes
- [Plugins & Extension Points](plugins.md): which extension points work at build time
- [Server-Side Rendering](ssr.md): `tasty()` components that render on a server
