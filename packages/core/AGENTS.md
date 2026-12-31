# AGENTS.md — @tastyle/core

The engine of Tasty, for any framework: the style language, its compiler to CSS, the injector, the configuration and the server collector. A React app gets it through `@tastyle/react`.

Read the [root `AGENTS.md`](../../AGENTS.md) first: its commands, package rules and conventions hold here.

## Entries

| Entry | What it has | Runs in |
| --- | --- | --- |
| `@tastyle/core` | What apps, UI libraries and plugins use: `configure()`, `computeStyles()`, the injector, the style handlers. `@tastyle/react` exports all of it | Browser, Node |
| `/ssr` | The server collector and `runWithCollector()`. It imports `node:async_hooks` | Node |
| `/ssr/client` | `hydrateTastyClasses()`, with no side effects on import | Browser |
| `/internal/*` | What the other Tasty packages need beyond that | See below |
| `/tasty.config` | The names Tasty itself defines, for the linter and the editor | Build |

[`src/index.ts`](src/index.ts) is the one list of public names. A name is there because a guide documents it, or because it is a type in the signature of one that is. Without that type, a UI library can't publish its own types. What UI libraries build on, such as `filterBaseProps()`, is documented too: [Helpers for Component Libraries](../tastyle/docs/react-api.md#helpers-for-component-libraries). Everything else stays out: a name can be added in a minor release, but removed only in a major one.

### Internal entries

Each `src/internal/*.ts` is for one kind of consumer. The comment at its top says for which one, and what must stay out of its graph:

| Entry | For | Must not load |
| --- | --- | --- |
| `internal/runtime` | A package that renders, such as `@tastyle/react` | A `node:` module |
| `internal/ssr` | A server integration, such as the Astro middleware or the Next.js registry | A `node:` module, the hydration code |
| `internal/async-storage` | A server integration that wraps a render, and has no component at the top of the tree | It imports `node:async_hooks`, so client code must not load it |
| `internal/build` | The compiler | The injector, the runtime state, `computeStyles()` |
| `internal/state-keys` | `tastyle migrate`, which only reads the text of a key | The style engine |
| `internal/utils` | `tastyStatic()` at run time | The parser, the style engine |

- **They are not public.** They can change in any release, because all packages except the ESLint plugin are released together. Export only what another package uses: `pnpm knip` reports the rest.
- **A public entry can load too much for a file:** the whole engine for the compiler, or a `node:` module for the Next.js registry, which also runs in the browser. Such a file takes only types from the public entry, and every value, a public one too, from its internal entry.
- `pnpm check:build` checks these graphs in the built packages.
- `tsdown.config.ts` names the chunks that entries share. A new file that two entries load needs a place in one of them.

## Structure

```text
src/
  config.ts           configure() and the injector it creates
  config-normalize.ts, config-state.ts, config-resources.ts
                      The parts that the compiler and the server load without the injector
  config-inspect.ts   inspectConfig(): a read-only copy of the configuration
  compute-styles.ts   computeStyles(): from a styles object to a class name, without hooks
  component/          tasty() without a framework: options and props in, an element and its attributes out
  prop-handlers.ts    configure({ propHandlers }): changes the props of every component
  rsc-cache.ts        Where styles go now, and the cache of one request for CSS returned inline
  style-functions/    useGlobalStyles(), useKeyframes() and the others without a framework: emitGlobalStyles() and so on
  internal/           The entries for the other packages
  parser/             The parser of style values (parser.md is its specification) and of state keys (state-key.ts)
  pipeline/           From a styles object to CSS rules: packages/tastyle/docs/pipeline.md
  styles/             The handler of each style property
  chunks/             How the styles of an element are split into classes
  states/             State aliases, global and local
  injector/           Writes rules to the page and collects unused ones: packages/tastyle/docs/injector.md
  plugins/            The plugin API, okhsl() and okhst()
  keyframes/ properties/ functions/ font-face/ counter-style/   One folder for each at-rule
  ssr/                The collector, hydration, and how a render finds its collector
  utils/              Helpers: colors, state maps, merging styles, warnings
  test/               Helpers for tests, the cases that every tasty() shares, and a tasty() for Vue
```

The ESLint plugin is built with files of this package: [`tasty-source.ts`](../eslint-plugin/src/tasty-source.ts) lists them. A change to how one of them reads a style changes what lint reports, so run `pnpm plugin test` too.

## What a framework package does

Core decides which CSS an element needs and where it goes. A framework package decides when to ask, and puts the class name on the element. `@tastyle/react` is the one that exists. A package for another framework takes the same parts, from `@tastyle/core` and `internal/runtime`:

- **The request.** Core doesn't know what a request is. The framework tells it with one object, the `RequestScope` of [`rsc-cache.ts`](src/rsc-cache.ts), and core calls its functions for every style, because requests overlap:
  - `getCollector()` returns the collector of the server render that calls. Where there is none, in the browser and outside a render, it returns nothing and must not throw. Read it from a value that the framework passes down its tree, never from a variable that the last request set. React reads the context of `TastyRegistry` with `use()`; Vue has `inject()` behind `hasInjectionContext()`. Without it, core takes the collector that `runWithCollector()` bound.
  - `getInlineCache()` returns the cache for CSS that is returned inline. React makes it with `React.cache`, which works only in Server Components. A framework that has none leaves it out, and then needs a collector for every server render.
- **A component.** [`component/`](src/component) has all of `tasty()` that needs no framework. Each function takes the options once, and returns the function that a render calls with the props of an instance:
  - `createElementResolver(options, scope)`: returns the element as `{ type, props, inlineStyles }`. It runs the prop handlers, reads the variants, style props, mods and tokens, and keeps class names between renders in the browser.
  - `createExtensionResolver(options, bases)`: for `tasty(Base, { … })`. It returns the props for `Base`. `bases` are the options of `Base` and of its own bases, only when `tasty()` made it, so the package keeps the options of each component. Call it in the first render, because it reads the configuration.
  - `createSubElementResolver(name, options)`: for one of the `elements`. It returns `{ type, props }`. It runs no prop handlers. It takes no `scope`, because a sub-element has no styles of its own.

  The package makes the components, names them, copies the sub-elements of a base, and has the types. Props go in and come out with the names that React has, because prop handlers read them: `className`, `style` as an object, `ref`, and `true` for an attribute without a value. A component such as those of React Aria can take a function for `className`: then the result is a function too, which adds the generated class. A package with other names translates them on both sides. Leave out a prop that nobody passed, or pass `undefined`, because `false` turns off a mod that the options set. A prop that comes out `undefined` is not set either. A styles object must not change in place, because its class name is kept.
- **The CSS of an element** goes to the first of three places that exists: the collector, `inlineStyles` when there is no `document`, or the page. The caller must output `inlineStyles` itself: a style with an `href` can stay in the page for good, and one without has to leave with the element. It is `[]`, not `undefined`, for an element without styles: the next request can give it some. React does it in [`inline-styles.ts`](../react/src/inline-styles.ts). For `useStyles()`, `computeStylesWith(styles, options, scope)` gives the class name of a styles object to the same three places.
- **A style function**, such as `useGlobalStyles()`. Core has each one without a framework, in [`style-functions/`](src/style-functions): `emitGlobalStyles()` and the others write to the same three places. Wrap them in functions with the names that the framework's users expect, and pass the scope as the last argument.
- **The output of a server render.** `collector.flushCSS()` gives the CSS since the last call, for each part of a stream. Send `collector.getRenderedClassNames()` in a script that adds them to `window.__TASTY__`. In the browser, call `hydrateTastyClasses()` before the first render, so that nothing is injected twice. The list has the class names, and `hashAtRule()` of each `@keyframes`, `@font-face`, `@counter-style` and `@function` rule: the browser skips a rule only when its whole text is the same. It also has a key for the CSS of each `emitGlobalStyles()` and `emitRawCSS()` call: when it changes, the browser replaces or empties those rules. The `href` of a Server Component's `<style>` is a class name or such a key too: see `rscAtRuleStyle()`. [The generic integration](../tastyle/docs/ssr.md#generic-framework-integration) shows all of it.
- **Batched writes** (`configure({ batchInjection: true })`). Call `openBatchWindow()` before the children render, and `closeBatchWindow()` after them, before any code can measure the page. React closes it in `useInsertionEffect()`. Vue renders from top to bottom, so the last child of the provider can close it.

[`src/test/vue/tasty.ts`](src/test/vue/tasty.ts) has the request, the components and the batched writes for Vue, in one small file. It is not published. Its tests show that `internal/runtime` has enough for a second framework, so a change that breaks them breaks that.

Only `@tastyle/react` imports React, types included. ESLint reports it in the source of the other packages, and `pnpm check:build` in their built entries. What core needs from a framework comes as an optional argument. Don't let a framework register it on import instead: a bundler can drop a module that is there only for its side effects. What only one framework needs goes in its package.

## Tests

- **The priority of states.** In a state map, the last key whose condition holds wins. `src/test/state-oracle.ts` states that rule by itself, and two suites compare the pipeline with it: `pipeline/exclusive.test.ts` for each stage, in Node, and `pipeline/state-priority*.test.ts` for computed values and overlapping rules, in the browser. After a change to `pipeline/` or to a cache key, both must pass. A snapshot has the text of the CSS, not what it resolves to, so it can't find a wrong priority. See [Testing Priority](../tastyle/docs/pipeline.md#testing-priority).
- **What a `tasty()` component renders** is in `src/test/component-cases.ts`, as data: options and props in, an element with its styles out. The tests of React and of the `tasty()` for Vue render every case, on a server and on a page. Add a case there for behavior that doesn't depend on the framework.
- **The at-rules of a page** are in `src/test/at-rule-cases.ts`: what to render, and the rules that it gives. The browser, the server and Server Components must write the same ones, so the tests of `ssr/` render every case in each.
- **A browser without a feature** has to be simulated, because Chromium supports `@property` and the rest: see `simulateNoAtPropertySupport()` in `injector/injector.test.ts`.
- **Development warnings** are off in tests. Turn them on with `vi.stubEnv('NODE_ENV', 'development')` in Node. In the browser that has no effect, because Vite puts `"test"` into the code: use `enableDevWarnings()` from `src/test/dev-env.ts`. A warning is given once, so call `resetStyleWarnings()` before a test that expects one.

## Design decisions

- **The CSS doesn't depend on the browser.** It depends only on the styles and the configuration: no feature detection, no user agent, no table of browser support. So the server, the page and the compiler give the same CSS. When a style can't give useful CSS, drop it with a warning in development.
- **Every development warning goes through `utils/warnings.ts`**, or through `emitWarning()` in the pipeline. `warnOnceInDevBuild()` keeps the text out of a production bundle made with Vite or esbuild, so take it unless `TASTY_DEBUG` has to show the warning in production: then take `warnOnceDev()`. Put the condition of a warning, and every function and pattern that only it uses, inside of the `checkInDevBuild()` callback: esbuild drops the callback, but keeps what a module declares for it. Don't read `process.env.NODE_ENV` anywhere else: on a page without a bundler it throws. Don't keep the result of `isDevEnv()` in a constant of a module either, or a test can't change it. A failure of the browser is not such a warning: `sheet-manager.ts` reports a rule or a sheet that it can't write at all times.
- **A generated name is a hash of its content**, such as the class `t5zq1f7`, with the prefix from `namePrefix`. It is the same on the server and in the browser, and elements with equal styles share one class. A number would not do: the browser calls in another order than the server, and a page can have several collectors.
- **Two versions of Tasty can share a page.** So a name that Tasty puts on `globalThis` or `process.env` starts with `__tastyle_` or `TASTYLE_`, and a generated name differs from the one `@tenphi/tasty` 3 makes. What both can use together keeps its name: the list in `window.__TASTY__`, `TASTY_DEBUG`, and the attributes `data-tasty` and `data-tasty-*`. Two copies of Tasty 4 share these names on purpose: a server or a dev server can load core twice.
- **The page decides how long a style lives.** `computeStyles()` injects without a pin: garbage collection can remove a class once no element has it for `gc.grace`. It runs by itself only with `configure({ gc })`. A direct `inject()` keeps its rules until `dispose()`. What a style function writes stays after its component is gone, and is replaced by the next write to the same slot (`id`, selector or name, in one root).
- **Regular expressions are optimized for speed** on the styles that developers write. Selectors and state keys are code, not input of users, so a CodeQL report about a slow pattern on hostile text is no reason to make a pattern slower or longer. Only a value can come from a user of the app: the parser of values has to end soon on any text.
- **Plugins extend it**, with `configure({ plugins })`: [plugins.md](../tastyle/docs/plugins.md).
- **One dependency:** `csstype`, for types.
