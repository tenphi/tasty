# AGENTS.md — @tastyle/compiler

CSS at build time: `tastyStatic()`, the Babel plugin that replaces it with class names and writes a CSS file, a plugin for Vite, wrappers for Next.js, and an API for build scripts. It needs no framework.

Read the [root `AGENTS.md`](../../AGENTS.md) first: its commands, package rules and conventions hold here.

## Entries

| Entry | What it has | Runs in |
| --- | --- | --- |
| `/static` | `tastyStatic()`. The plugin replaces every call. A call it missed warns, and gives a placeholder for a class name | Build |
| `/static/inject` | What compiled code imports with `mode: 'inject'`, as in a published library | Browser |
| `/babel-plugin` | The Babel plugin | Node |
| `/zero` | Extraction for build scripts: `configure()`, `extractStylesWithChunks()`, `CSSWriter` | Node |
| `/zero/next` | `withTastyZero()`: the plugin in a Next.js app, with webpack or Turbopack | Node |
| `/zero/vite` | `tastyVite()`: the plugin in Vite, also inside Astro | Node |
| `/ssr/next-config` | `withTastyNext()`: one global stylesheet for a Next.js app that renders with `tasty()` | Node |

## Structure

```text
src/
  static/               tastyStatic() and the helper of inject mode
  zero/
    babel.ts            The Babel plugin
    build-css.ts        Loads the configuration of a build and writes its CSS
    static-eval.ts      Reads the literals in a call of tastyStatic()
    static-base.ts      Finds the calls of tastyStatic(), and the styles of the base that one extends, also in another file
    module-resolver.ts  Finds the file of an import, as the bundler would
    extractor.ts        From styles to CSS and class names
    css-writer.ts       Orders the CSS and writes the file
    writer-cache.ts     The writers of the plugin, one for each CSS file
    config.ts           The configuration of a build, without the injector
    configure.ts        configure() and resetConfig() of `/zero`
    config-file.ts      Loads `configFile` with jiti
    next.ts             withTastyZero()
    next-css.ts         The CSS that a compiled module of a Next.js app imports
    vite.ts             tastyVite()
  ssr/next-config.ts    withTastyNext()
tastyle-static.css      The file that those modules import, and its loader
tastyle-babel-hooks.cjs Names the files that a module depends on to Next.js
```

## Rules

- **No runtime of Tasty.** The compiler must not load the injector, the state of the runtime or `computeStyles()`. Take types from `@tastyle/core`, and values from `@tastyle/core/internal/build`. `static/` ships to pages, so it takes the few helpers it needs from `@tastyle/core/internal/utils`. `pnpm check:build` checks both.
- **The same CSS as `tasty()`.** The styles go through the pipeline of core, so change what they give there, not here. Only the class names differ: they start with `ts`, not `t`, so extracted and injected styles can be on one page.
- **One process, many builds.** The engine keeps its configuration for the whole process, and Babel uses one plugin for many files. So `zero/config.ts` applies the configuration of a build again before each file. A dev server of Vite also renders the app in this process, with `tasty()`. So `tastyVite()` puts back what the app configured after each file.
- **In Next.js, one process never has all the CSS.** Turbopack compiles files in several processes, both bundlers keep results between builds, and both read a CSS file before the last file is compiled. So `withTastyZero()` writes no file. Each module imports `tastyle-static.css` as it is, for the CSS of the configuration, and with its own CSS in the query. After a change here, also edit a style in `next dev`, with Turbopack and with `--webpack`: each one finds changed CSS in its own way.
- **Turbopack keeps results and errors,** also after a restart and between builds, until an option or a file changes that it knows of. So `tastyle-babel-hooks.cjs` names each file before the plugin reads it, and the options have the versions of the packages that compile. After a change here, also break a config and a base in `next dev` and repair them.
- **In Vite, the id of a CSS module has the name of the file, not its CSS.** The import has the CSS in the query, as in Next.js, and `resolveId` takes it out. So the dev server puts new CSS in the place of the old, and the order of the rules stays. A module of the client and one of the server share this CSS: after an edit, tell the module graph of each environment, in every dev server that has the plugin. Nuxt runs two. After a change here, also edit a style in `vite` and in `astro dev`, with Vite 6 and with the newest one. In Astro, edit one of a component that a page has in an island and outside of it: for its server, Astro drops the modules that the browser has too.
- **Peers are optional.** An app installs Babel, `jiti`, `next` or `vite` only for the entry that needs it. The types of `/zero/vite` don't import Vite. Load `jiti` when a `configFile` is set, not on import.
- **`zero/next.ts` finds the plugin as `babel.js` next to itself**, so both stay entries of the same folder. It finds `tastyle-static.css`, its loader and the hooks for Babel in the folder of the package. `sideEffects` in `package.json` lists the CSS file, or webpack drops its imports.

## Tests

- They run in Node, except `static/inject.test.ts` and the `*.test.tsx` files. This package depends on `@tastyle/react` for its tests only: the ones that compare compiled styles with rendered ones are here.
- `zero/vite.test.ts` builds an app and edits it in a dev server, without a browser. `pnpm check:apps-compat` builds one with the oldest Vite and the packed package.
- `pnpm check:babel-compat` runs the packed plugin with each supported version of Babel (after `pnpm build`).
