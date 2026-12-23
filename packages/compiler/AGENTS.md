# AGENTS.md — @tastyle/compiler

CSS at build time: `tastyStatic()`, the Babel plugin that replaces it with class names and writes a CSS file, wrappers for Next.js, and an API for build scripts. It needs no framework.

Read the [root `AGENTS.md`](../../AGENTS.md) first: its commands, package rules and conventions hold here.

## Entries

| Entry | What it has | Runs in |
| --- | --- | --- |
| `/static` | `tastyStatic()`. The plugin replaces every call. A call it missed warns, and gives a placeholder for a class name | Build |
| `/static/inject` | What compiled code imports with `mode: 'inject'`, as in a published library | Browser |
| `/babel-plugin` | The Babel plugin | Node |
| `/zero` | Extraction for build scripts: `configure()`, `extractStylesWithChunks()`, `CSSWriter` | Node |
| `/zero/next` | `withTastyZero()`: the plugin in a Next.js app, with webpack or Turbopack | Node |
| `/ssr/next-config` | `withTastyNext()`: one global stylesheet for a Next.js app that renders with `tasty()` | Node |

## Structure

```text
src/
  static/               tastyStatic() and the helper of inject mode
  zero/
    babel.ts            The Babel plugin
    static-eval.ts      Reads the literals in a call of tastyStatic()
    static-base.ts      Finds the styles of the base that a call extends, also in another file
    module-resolver.ts  Finds the file of an import, as the bundler would
    extractor.ts        From styles to CSS and class names
    css-writer.ts       Orders the CSS and writes the file
    config.ts           The configuration of a build, without the injector
    config-file.ts      Loads `configFile` with jiti
    next.ts             withTastyZero()
  ssr/next-config.ts    withTastyNext()
```

## Rules

- **No runtime of Tasty.** The compiler must not load the injector, the state of the runtime or `computeStyles()`. Take types from `@tastyle/core`, and values from `@tastyle/core/internal/build`. `static/` ships to pages, so it takes the few helpers it needs from `@tastyle/core/internal/utils`. `pnpm check:build` checks both.
- **The same CSS as `tasty()`.** The styles go through the pipeline of core, so change what they give there, not here. Only the class names differ: they start with `ts`, not `t`, so extracted and injected styles can be on one page.
- **One process, many builds.** The engine keeps its configuration for the whole process, and Babel uses one plugin for many files. So `zero/config.ts` applies the configuration of a build again before each file.
- **Peers are optional.** An app installs Babel, `jiti` or `next` only for the entry that needs it. Load `jiti` when a `configFile` is set, not on import.
- **`zero/next.ts` finds the plugin as `babel.js` next to itself**, so both stay entries of the same folder.

## Tests

- They run in Node, except `static/inject.test.ts` and the `*.test.tsx` files. This package depends on `@tastyle/react` for its tests only: the ones that compare compiled styles with rendered ones are here.
- `pnpm check:babel-compat` runs the packed plugin with each supported version of Babel (after `pnpm build`).
