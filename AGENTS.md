# AGENTS.md — @tenphi/tasty

## Project Overview

`@tenphi/tasty` is a CSS-in-JS styling system and DSL for React. It provides declarative, state-aware styling with design token integration, sub-element styling, and zero-runtime extraction via Babel.

Repository: <https://github.com/tenphi/tasty>

The repository is a pnpm workspace with two published packages, each with its own version and changelog. `@tenphi/tasty` is the root folder, and this file is about it. `@tenphi/eslint-plugin-tasty` is [`packages/eslint-plugin`](packages/eslint-plugin): read its [`AGENTS.md`](packages/eslint-plugin/AGENTS.md) before you change it. Commands run at the root cover only Tasty; `pnpm plugin <script>` runs one of the plugin's.

## Quick Reference

| Command                  | Purpose                                                                                                                          |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm build`             | Build via tsdown (ESM chunks + .d.ts)                                                                                            |
| `pnpm test`              | Run tests (vitest — both projects)                                                                                               |
| `pnpm test:node`         | Run only the `node` project (pure logic, no DOM)                                                                                 |
| `pnpm test:browser`      | Run only the `browser` project (headless Chromium)                                                                               |
| `pnpm test:setup`        | Download the Chromium binary the browser project needs                                                                           |
| `pnpm typecheck`         | Type-check the source and the type tests in `type-tests/` with TypeScript 7 (needs `pnpm build` first)                           |
| `pnpm lint`              | Lint source files                                                                                                                |
| `pnpm lint:fix`          | Lint and auto-fix                                                                                                                |
| `pnpm format`            | Format with Prettier                                                                                                             |
| `pnpm format:check`      | Check formatting                                                                                                                 |
| `pnpm bench`             | Run Node pipeline/parser benchmarks (results in docs/runtime-benchmarks.md)                                                      |
| `pnpm bench:overhead`    | Run the empty `tasty({})` wrapper overhead benchmark (production React, headless Chromium)                                       |
| `pnpm bench:injection`   | Run the cold generation + injection benchmark against equivalent CSS already present (production, headless Chromium)             |
| `pnpm bench:browser`     | Run component-render benchmarks (headless Chromium)                                                                              |
| `pnpm bench:interaction` | Run the steady-state interaction benchmark — mod flips and subtree churn (production React, headless Chromium)                   |
| `pnpm bench:tree`        | Run the 1,000-element tree update benchmark (production React, headless Chromium)                                                |
| `pnpm bench:cold-start`  | Run the page-load cold-start benchmark — transfer, compile, execute, first paint under CDP throttling (needs `pnpm build` first) |
| `pnpm bench:compare`     | Run the benchmarks on the branch's base and on the working tree, and print each case's change (docs/runtime-benchmarks.md)       |
| `pnpm size`              | Check bundle sizes (size-limit)                                                                                                  |
| `pnpm check:test-only`   | Verify test-only code stays out of the build (run after `pnpm build`)                                                            |
| `pnpm hygiene`           | Run lint + format check + typecheck together                                                                                     |
| `pnpm hygiene:fix`       | Auto-fix lint + format, then typecheck                                                                                           |
| `pnpm check:harness`     | Validate the agent harness in `harness/` (`harnesspm check`)                                                                     |
| `pnpm plugin <script>`   | Run a script of the ESLint plugin, such as `pnpm plugin test` (needs `pnpm build` first)                                         |

## Before pushing changes

Follow the ordered steps in [`.cursor/commands/submit-changes.md`](.cursor/commands/submit-changes.md) for the full release-oriented workflow. Before you push **any** branch, at minimum:

1. **Typecheck** — Run `pnpm typecheck`. If it fails, stop and fix errors before formatting or committing.
2. **Lint** — Run `pnpm lint`. If it fails, stop and fix errors before formatting or committing.
3. **Format** — Run `pnpm format` so committed code matches Prettier output.
4. **Performance** — If the change touches the style pipeline (`src/pipeline/`) or `tasty()` (`src/tasty.tsx`, `src/compute-styles.ts`), run `pnpm bench:compare`: it runs the benchmarks on the branch's base and on your working tree. Narrow it to what the change touches: `--suites node,injection` for the pipeline, `--suites overhead,interaction,tree` for `tasty()`. A case it marks slower blocks the push only when it runs the code you changed: elsewhere it is noise, since identical code moves 5–10% on a shared or virtual machine ([Comparing a Change](docs/runtime-benchmarks.md#comparing-a-change)). Read a Tasty case against the raw case from the same run. Fix a slowdown that holds, or explain it in the PR, which shows the table.
5. **Public API** — If `src/__snapshots__/public-api.md` changed, the diff **is** a public API change (an added, removed, or renamed export on a `package.json` subpath). Review it line by line and make sure a changeset covers it. Never update that snapshot without one.
6. **Changeset** — If the change affects published package behavior (features, fixes, refactors, perf), create a changeset file in `.changeset/` as described in `submit-changes.md` and include it in the commit. Use `patch` for fixes/small changes, `minor` for new features/non-breaking API changes, `major` for breaking changes. Name the package the change is in: `@tenphi/tasty` or `@tenphi/eslint-plugin-tasty`, one changeset for each when both change. Skip the changeset only when the change is purely internal (docs, CI, repo-only churn, tests with no behavior change).
7. **Commit** — Use [Conventional Commits](https://www.conventionalcommits.org/) (`feat`, `fix`, `refactor`, `test`, `docs`, `chore`, `perf`, `ci`; optional scope). Keep the subject line short. Include the changeset file in the same commit.
8. **Push** — Do not push to `main`. Confirm the current branch, then push with `git push -u origin HEAD`.

## Dependency upgrades

Follow [Dependency upgrades in CONTRIBUTING.md](CONTRIBUTING.md#dependency-upgrades).
Select the newest compatible stable, non-deprecated release published at least
**14 full days** ago. Verify npm publication timestamps and GitHub Actions release
dates; record the cutoff, selected versions, and compatibility holds in the PR.
Keep coupled packages in sync and review migrations before major upgrades. Keep
the pnpm release-age checks and Dependabot cooldown enabled. First-party
`@tenphi/*` and `@harnesspm/*` packages are the one standing exception: they are
excluded from both, so their latest release can be adopted right away.
Preserve consumer support: a tooling upgrade does not justify raising public
peer minima, narrowing peer ranges, or raising the published Node requirement.
Any necessary consumer support change must be called out and reviewed explicitly.

## Stack

- **Language**: TypeScript (strict mode, `consistent-type-imports` enforced). Two versions are installed: `tsc` is TypeScript 7 (the `typescript-7` alias), and `import 'typescript'` is TypeScript 6 (`@typescript/typescript6`, with the command `tsc6`), whose JavaScript API typescript-eslint, tsdown and `public-api.test.ts` use
- **Build**: tsdown — ESM, code-split into shared chunks (`dist/chunks/`), `platform: 'browser'` with Node built-ins external, sourcemaps; a second pass emits `.d.ts` only
- **Test**: Vitest 5, globals enabled, split into two projects (see [Test environments](#test-environments))
- **Lint**: ESLint 10 + typescript-eslint + prettier + `@tenphi/eslint-plugin-tasty` (from its source in the workspace, on the repo's own style objects; see `eslint.config.js` for the rules disabled because this repo tests the parser)
- **Format**: Prettier — single quotes, semicolons, trailing commas, 80 cols
- **Versioning**: Changesets
- **Runtime**: Node >= 20, pnpm 11

## Entry Points

| Import path                                                                                                                                                                                | Description                                                                                                                                                           | Platform       |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| `@tenphi/tasty`                                                                                                                                                                            | React style engine (`tasty`, style functions, `configure`)                                                                                                            | Browser / Node |
| `@tenphi/tasty/core`                                                                                                                                                                       | Runtime engine (config, parser, pipeline, injector, style handlers). In v3 this entry loads the React peer through the RSC cache.                                     | Browser / Node |
| `@tenphi/tasty/static`                                                                                                                                                                     | Build-time static style generation (tastyStatic)                                                                                                                      | Build time     |
| `@tenphi/tasty/static/inject`                                                                                                                                                              | Runtime helper the Babel plugin rewrites `tastyStatic` imports to in inject mode                                                                                      | Browser        |
| `@tenphi/tasty/babel-plugin`                                                                                                                                                               | Babel plugin for zero-runtime CSS extraction                                                                                                                          | Node           |
| `@tenphi/tasty/zero`                                                                                                                                                                       | Programmatic zero-runtime extraction API                                                                                                                              | Node           |
| `@tenphi/tasty/zero/next`                                                                                                                                                                  | Next.js integration wrapper for zero-runtime                                                                                                                          | Node           |
| `@tenphi/tasty/ssr`                                                                                                                                                                        | Server-side rendering collector + hydration                                                                                                                           | Node           |
| `@tenphi/tasty/ssr/next`                                                                                                                                                                   | Next.js App Router SSR integration                                                                                                                                    | Node           |
| `@tenphi/tasty/ssr/next-config`                                                                                                                                                            | Next.js config wrapper for a shared global stylesheet (`withTastyNext`)                                                                                               | Node           |
| `@tenphi/tasty/ssr/astro`                                                                                                                                                                  | Astro integration + middleware                                                                                                                                        | Node           |
| `@tenphi/tasty/ssr/client`                                                                                                                                                                 | Browser-safe `hydrateTastyClasses()` for any framework, no side effects                                                                                               | Browser        |
| `@tenphi/tasty/ssr/astro-client`                                                                                                                                                           | Astro client-side cache hydration                                                                                                                                     | Browser        |
| `@tenphi/tasty/ssr/astro-middleware`<br>`@tenphi/tasty/ssr/astro-middleware-static`<br>`@tenphi/tasty/ssr/astro-middleware-extract`<br>`@tenphi/tasty/ssr/astro-middleware-extract-static` | Middleware entrypoints `tastyIntegration()` hands to Astro's `addMiddleware()`. Exported only so Astro can resolve them by specifier — never reference them directly. | Node           |

## Project Structure

```
packages/eslint-plugin/  @tenphi/eslint-plugin-tasty
src/
  index.ts              Main entry point (runtime exports)
  tasty.tsx              Core tasty() factory — creates styled React components
  config.ts              Global configuration system (configure())
  config-inspect.ts      inspectConfig(): a read-only snapshot of the resolved config
  types.ts               Core TypeScript types
  debug.ts               Runtime debug/diagnostic utilities (tastyDebug)

  core/                  Core engine without SSR side-effects
  static/                tastyStatic() — build-time style generation
  zero/                  Zero-runtime CSS extraction & Babel plugin
    babel.ts             Babel plugin entry
    next.ts              Next.js wrapper
    extractor.ts         Style extraction logic
    css-writer.ts        CSS file writer

  hooks/                 Style functions (`useStyles` is the only real hook; the rest are plain functions)
    useStyles.ts         Generate className from style definitions
    useGlobalStyles.ts   Inject global styles for a selector
    useRawCSS.ts         Inject raw CSS strings
    useKeyframes.ts      Inject @keyframes animations
    useProperty.ts       Inject CSS @property definitions
    useFontFace.ts       Inject @font-face definitions
    useCounterStyle.ts   Inject @counter-style definitions
    useFunction.ts       Inject CSS @function (custom function) definitions

  injector/              Runtime CSS injection engine
    injector.ts          Core injector (content-hash classes, pinning, DOM-driven GC, at-rules)
    batch.ts             Batched sheet writes (configure({ batchInjection }))
    chunk-sheet-registry.ts  Per-chunk stylesheet bookkeeping
    sheet-manager.ts     CSSStyleSheet management
  pipeline/              Style rendering pipeline (parse → exclusives → materialize); see docs/pipeline.md
  parser/                Style value parser & tokenizer (custom DSL)
  styles/                Style property handlers (fill, padding, border, etc.)
  chunks/                Style chunking system
  states/                State-alias registry (global configure({ states }) and local @name aliases)
  plugins/               Plugin system (OKHSL color support, etc.)
  keyframes/             @keyframes support
  properties/            CSS @property support
  functions/             CSS @function support (+ opt-in polyfill)
  font-face/             @font-face support
  counter-style/         @counter-style support
  prop-handlers.ts       Props middleware registry (configure({ propHandlers }))
  compute-styles.ts      Hook-free computeStyles(), the render core shared by tasty() and style functions
  batch-provider.tsx     TastyBatchProvider (flushes batched writes in useInsertionEffect)
  rsc-cache.ts           Per-request React.cache for inline RSC styles
  test/                  Test helpers (state oracle, dev-env switch, browser setup)
  ssr/                   Server-side rendering (collector, hydration, framework bindings)
  utils/                 Shared utilities
```

## Core API

- `tasty(options)` — create a styled React component
- `tasty(BaseComponent, options)` — extend an existing component: styles, plus its own `styleProps` / `modProps` / `tokenProps` / `variants` / `elements`; keeps the base's sub-elements
- `configure(opts)` — set global config (tokens, replaceTokens, units, states, functions, polyfills, keyframes, properties, fontFaces, counterStyles, recipes, presets, handlers, propHandlers, baseStyleProps, globalStyles, plugins)
- `inspectConfig()` — a read-only copy of the config in effect (tokens, presets, recipes, states, units, functions, …), with no side effects; the `tasty:config` harness tool is built on it
- `useStyles(styles)` — generate a className from a style object
- `useGlobalStyles(selector, styles)` — inject global styles
- `useRawCSS(css)` — inject raw CSS
- `useKeyframes` / `useProperty` / `useFontFace` / `useCounterStyle` / `useFunction` — inject the corresponding at-rule
- `tastyStatic(styles)` — build-time style generation (zero runtime)

## Documentation Files (`docs/`)

| File                                                       | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`docs/migration-v3.md`](docs/migration-v3.md)             | Migration guide v2 → v3 — every breaking change with a search-and-replace cheat sheet, plus an explicit "not changed" list. Update it whenever a `major` changeset is added.                                                                                                                                                                                                                                                                                                                        |
| [`docs/README.md`](docs/README.md)                         | Documentation hub — routes readers by role, rendering mode, and task across onboarding, API docs, internals, and debugging.                                                                                                                                                                                                                                                                                                                                                                         |
| [`docs/getting-started.md`](docs/getting-started.md)       | Getting started guide — prerequisites, installation, first component, configuration setup, ESLint plugin setup, editor tooling, rendering mode decision tree. Start here for initial setup.                                                                                                                                                                                                                                                                                                         |
| [`docs/methodology.md`](docs/methodology.md)               | Methodology — the recommended patterns for structuring Tasty components: root + sub-elements model (vs BEM), `styleProps` as the public API, `tokens` prop, `styles` vs `style` props, wrapping/extension, how configuration simplifies components, and anti-patterns.                                                                                                                                                                                                                              |
| [`docs/design-system.md`](docs/design-system.md)           | Building a design system — practical how-to for DS teams: designing token vocabularies, defining state aliases, creating recipes, building layout primitives with `styleProps`, compound components with sub-elements, override contracts, and project structure.                                                                                                                                                                                                                                   |
| [`docs/component-parts.md`](docs/component-parts.md)       | Task page: a component made of parts — which parts are sub-elements and which are their own `tasty()` components, `*Styles` props, `mods` for root states, portals, restyling. Its examples type-check against `react-aria-components`.                                                                                                                                                                                                                                                             |
| [`docs/interactive-states.md`](docs/interactive-states.md) | Task page: hover, press, focus, selection, invalid, disabled and size; React Aria's `data-*` states per component; state order; `@own()` / `@parent()`; `modProps` sizes.                                                                                                                                                                                                                                                                                                                           |
| [`docs/motion.md`](docs/motion.md)                         | Task page: transitions with semantic names and duration tokens, keyframes and `animation`, entering and leaving (`@starting`, React Aria overlays), reduced motion.                                                                                                                                                                                                                                                                                                                                 |
| [`docs/typography.md`](docs/typography.md)                 | Task page: presets and their modifiers, `font`, defining presets in `configure()` and the `default` preset fallback.                                                                                                                                                                                                                                                                                                                                                                                |
| [`docs/llms.txt`](docs/llms.txt)                           | The installed index links directly to the short tasks in `docs/agent/`. List longer consumer pages in `docs/agent/reference.md` and internal pages in `src/harness.test.ts`. Check paths and CLI examples with that test. Use `scripts/check-react-compat.mjs` and `scripts/check-babel-compat.mjs` to validate packed examples. Only top-level Markdown pages feed the public site, so write those for people. Keep the short brief (`docs/agent/style.md`) and the always-on harness rule in step with the DSL and style-property docs.                                                                                                                |
| [`docs/dsl.md`](docs/dsl.md)                               | Style DSL reference — the Tasty style language shared by runtime and static modes: state maps, state key types, color tokens, built-in units, replace tokens, recipes, extending/replacing semantics, advanced states (@media, @parent, @root, :is, :has), keyframes, @property, @font-face, @counter-style, and @function.                                                                                                                                                                         |
| [`docs/react-api.md`](docs/react-api.md)                   | React API — `tasty()` factory, component creation, extending, `styleProps`, `modProps`, `tokenProps`, variants, sub-element styling (`elements` prop, selector affix), and style functions (`useStyles`, `useGlobalStyles`, `useRawCSS`, `useKeyframes`, `useProperty`, `useFontFace`, `useCounterStyle`, `useFunction`).                                                                                                                                                                           |
| [`docs/configuration.md`](docs/configuration.md)           | Global configuration via `configure()` — CSP nonce, custom state aliases, parser cache size, custom units, custom functions, polyfills, design tokens (`:root` CSS variables), replace tokens (parse-time substitution), recipes, style handlers, props middleware, base style props, and plugins; `inspectConfig()`; the `tasty.config.ts` the linter and editor read, with its `setup` field and `tasty:config-sync`.                                                                             |
| [`docs/plugins.md`](docs/plugins.md)                       | Plugins & extension points — what a plugin is, how to choose between `functions`/`units`/`states`/`handlers`/`propHandlers`/`recipes`/`baseStyleProps`, the style-handler and props-middleware contracts, typing your extension, and a worked end-to-end plugin.                                                                                                                                                                                                                                    |
| [`docs/styles.md`](docs/styles.md)                         | Style properties reference — documents all custom style handlers (`fill`, `padding`, `margin`, `border`, `radius`, `flow`, `preset`, `shadow`, `outline`, `display`, `width`/`height`, `gap`, `inset`, `fade`, `scrollbar`) with their enhanced syntax and modifiers.                                                                                                                                                                                                                               |
| [`docs/tasty-static.md`](docs/tasty-static.md)             | Build-time extraction (`tastyStatic`): writing static styles: `StaticStyle`, extending a base (also from another file), global selectors, states and recipes, limitations. What an agent in a project already set up reads.                                                                                                                                                                                                                                                                         |
| [`docs/tasty-static-setup.md`](docs/tasty-static-setup.md) | Setting up build-time extraction: requirements, the Babel plugin and its options, the build config (`TastyZeroConfig`: how it differs from `configure()`), Vite, Next.js and Turbopack, bases from other files, build output, inject mode, and the programmatic API (`@tenphi/tasty/zero`).                                                                                                                                                                                                         |
| [`docs/pipeline.md`](docs/pipeline.md)                     | Style rendering pipeline — stages from parsed state keys through exclusive conditions, handler snapshots, merge-by-value, and CSS materialization; condition types, simplification, and caching. Implementation in `src/pipeline/`.                                                                                                                                                                                                                                                                 |
| [`docs/injector.md`](docs/injector.md)                     | Internal style injector architecture — content-hash class names, pinning and DOM-driven garbage collection, selector assembly, at-rule injection, sheet management, SSR support, and Shadow DOM roots. Low-level infrastructure doc.                                                                                                                                                                                                                                                                |
| [`docs/debug.md`](docs/debug.md)                           | Debug utilities (`tastyDebug`) — runtime CSS inspection, cache performance metrics, style chunk analysis, and troubleshooting via browser console. Development-only diagnostics.                                                                                                                                                                                                                                                                                                                    |
| [`docs/runtime-benchmarks.md`](docs/runtime-benchmarks.md) | Runtime benchmarks — methodology, results, and reproduction for the Node pipeline, empty-wrapper overhead, cold generation and injection, steady-state interaction, and page-load cold start.                                                                                                                                                                                                                                                                                                       |
| [`docs/ssr.md`](docs/ssr.md)                               | Server-side rendering guide — zero-cost hydration, `ServerStyleCollector`, framework integrations (Next.js App Router, Astro), streaming compatibility. Requires React 18+.                                                                                                                                                                                                                                                                                                                         |
| [`docs/comparison.md`](docs/comparison.md)                 | Comparison with other styling systems — Tailwind, Panda CSS, vanilla-extract, StyleX, Stitches, Emotion. Covers positioning, abstraction levels, trade-offs, and when Tasty fits vs. alternatives.                                                                                                                                                                                                                                                                                                  |
| [`docs/adoption.md`](docs/adoption.md)                     | Adoption guide — where Tasty sits in the stack, who should use it, what the DS team defines, incremental adoption phases, and what changes for product engineers.                                                                                                                                                                                                                                                                                                                                   |

## Agent harness (`harness/`) and the `tasty` command (`bin/`)

The harness that apps get through [harnesspm](https://www.npmjs.com/package/@harnesspm/cli). It is for people who **use** Tasty; contributor instructions stay in this file. `pnpm check:harness` validates it, and CI runs it. Its tools are commands of the package's own `tasty` bin, which people and CI can also run directly.

| File                                                                           | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`harness/plugin.json`](harness/plugin.json)                                   | Agent Plugins manifest: plugin `tasty`, `docs` pointing at `../docs` (indexed by `docs/llms.txt`), and the `styles`, `config` and `config-sync` scripts. Each runs a command of the `tasty` bin (`"bin": "tasty"`, `"args": ["<command>"]`), which needs harnesspm 0.24.0 or later. Each `usage` is the first line of the command's `--help` after `tasty <command>`: `harnesspm help tasty:styles` prints it without running the script, and `src/harness.test.ts` checks that the two match.                                                                                                                                                                       |
| [`harness/dev.harnesspm/rules/usage.md`](harness/dev.harnesspm/rules/usage.md) | The always-on rule points to `docs/agent/style.md`, `tasty:config` and `tasty:styles`. It is copied into every consumer's `AGENTS.md`, so keep it under 640 bytes (a test checks). Its `##` sections let a consumer, such as a UI kit, patch one of them.                                                                                                                                                                                                                                                                                                                                                                                                            |
| [`bin/tasty.mjs`](bin/tasty.mjs)                                               | The `tasty` command (`bin` in `package.json`): takes the command's name from its first argument and imports that command's module, which reads its options from `process.argv`. `tasty --help` lists the commands. People run it as `npx @tenphi/tasty <command>` or `pnpm exec tasty <command>`: where `@tenphi/tasty` is not installed, `npx tasty` installs the unscoped `tasty` package, another one. `src/harness.test.ts` runs it through its `#!` line, so keep it executable, and `check:react-compat` runs it from the packed package.                                                                                                                      |
| [`bin/styles.mjs`](bin/styles.mjs)                                             | `tasty styles` (the tool `tasty:styles`): renders a styles object with the app's setup loaded, prints the CSS and the warnings. It renders with the copy of Tasty the setup modules configure, which can be another version than its own (harnesspm keeps one version of the harness per repository, while a monorepo can install several), and warns when they configure two copies. Its own copy is `../dist/core/index.js`, so in this repository run `pnpm build` first.                                                                                                                                                                                         |
| [`bin/config.mjs`](bin/config.mjs)                                             | `tasty config` (the tool `tasty:config`): lists the names the app's config defines, by kind, or the values of one kind (`tokens`, `recipes`, `states`). An unknown name exits with 1 and lists the known ones.                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| [`bin/config-sync.mjs`](bin/config-sync.mjs)                                   | `tasty config-sync` (the tool `tasty:config-sync`): checks the lists in `tasty.config` against the names `configure()` defines. Exits with 0 in sync, 1 on drift (for CI), 2 when it cannot compare.                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| [`bin/cli.mjs`](bin/cli.mjs)                                                   | What the commands share: their options, the `--setup` help, errors, and `loadProject()`, which loads the `--setup` modules or else the ones the `setup` field of the nearest `tasty.config` names. It collects Tasty's warnings from the start and sends a setup's `console.log` to stderr, so `--json` stays parseable. Package paths in `--setup` resolve from the current folder.                                                                                                                                                                                                                                                                                 |
| [`bin/setup.mjs`](bin/setup.mjs)                                               | `openSetup()` loads the copies of Tasty before any app code runs; its `load()` imports the setup modules (one that calls `configure()`, or one that default-exports a config) with jiti when it can find one, else with `import()`, and chooses the copy of Tasty to use. It reports what each module did, using `configFingerprint()` from `render.mjs`.                                                                                                                                                                                                                                                                                                            |
| [`bin/tasty-config.mjs`](bin/tasty-config.mjs)                                 | Reads the `tasty.config.*` files the ESLint plugin reads for a folder and merges them as it does: from the folder up to the package root, following `extends`, over the config `@tenphi/tasty` ships. Mirrors the plugin's `src/config.ts`: change both together. Also resolves the `setup` paths. Loads files with jiti (`loadJiti()` finds it next to the file, in the ESLint plugin, or next to this package), else with `import()`, else as text, as the plugin does.                                                                                                                                                                                            |
| [`bin/optional-react.mjs`](bin/optional-react.mjs)                             | Lets `openSetup()` load a copy of Tasty where React is not installed: the modules of its `dist/core` import graph, which read only `React.cache`, get an empty `react` through a Node module hook (`registerHooks()`, else `register()`). Every other module, such as a setup that imports `@tenphi/tasty`, needs the real one. `check:react-compat` runs the commands without React.                                                                                                                                                                                                                                                                                |
| [`bin/inspect.mjs`](bin/inspect.mjs)                                           | What `tasty config` and `tasty config-sync` compute, as plain data: every token with its value, CSS variable and source, the overview, and the sync report. It reads `inspectConfig()`, or the older module state for copies of Tasty that predate it. `src/harness-config.test.ts` runs it against the source.                                                                                                                                                                                                                                                                                                                                                      |
| [`bin/render.mjs`](bin/render.mjs)                                             | What `tasty styles` computes. It renders through `computeStyles()`, the core `tasty()` uses, because a bare `renderStyles()` skips recipes. Also the config summary, the checks for values Tasty leaves unresolved, and the CSS printer. Every function takes the Tasty module, so `src/harness.test.ts` runs them against the source. It reads config tokens from `globalThis.__tasty_cfg_tokens__`; a test pins that key. `configFingerprint()` also tracks the identity of the copy's `getConfig()`, since every `configure()` replaces it: tokens live on a key all copies share, so a setup that sets only tokens would otherwise look like it changed nothing. |

## Code Conventions

- TypeScript strict mode; `consistent-type-imports` enforced
- Test files: `*.test.ts` / `*.test.tsx`, co-located in `src/`
- Unused variables prefixed with `_` are allowed
- JSX transform: `react-jsx` (no `import React` needed)
- Functional API pattern: factory functions + hooks, no class components. The _styling_ API (`tasty`, `useStyles`, `configure`, etc.) is entirely functional. Stateful infrastructure services (`ServerStyleCollector`, `CSSWriter`, `StyleInjector`) are classes but each exposes a `create*()` factory wrapper (`createServerStyleCollector`, `createCSSWriter`, `createInjector`) as the canonical public entry point; the class is also exported for advanced/internal use.
- All style values go through the Tasty parser — supports design tokens (`#color`, `$token`), custom units (`2x`, `1r`), auto-calc, and color opacity (`#purple.5`)

## Test environments

Vitest runs two projects, configured in [`vitest.config.ts`](vitest.config.ts):

| Project   | Environment                      | Covers                                                                                            |
| --------- | -------------------------------- | ------------------------------------------------------------------------------------------------- |
| `node`    | plain Node, no DOM               | Parser, style handlers, pipeline, SSR string output, Babel extractor, config merging — pure logic |
| `browser` | headless Chromium via Playwright | Everything that touches `document`, renders React, or asserts on CSS the engine actually parsed   |

**Where a new test goes.** Add it to the `BROWSER_TESTS` list in `vitest.config.ts` if it touches `document`, renders React, or asserts on injected CSS; otherwise it lands in `node` automatically. All `*.test.tsx` files are already matched by the list. A DOM test left in the `node` project fails loudly with `document is not defined`, so the mistake is cheap.

**State-map priority.** A state map resolves by authored order: the last key whose condition holds wins. `src/test/state-oracle.ts` states that rule directly, and two suites hold the pipeline to it: `src/pipeline/exclusive.test.ts` (Node, per stage) and `src/pipeline/state-priority*.test.ts` (browser, computed values plus rule overlap, through the pipeline, runtime, and SSR paths). Any change to `src/pipeline/` or to cache keys must keep both green. A snapshot pins CSS text, not what it resolves to, so it cannot catch a priority bug. See [Testing Priority](docs/pipeline.md#testing-priority).

**Type tests.** `type-tests/` holds code that only has to compile, or to fail under a `@ts-expect-error`: `pnpm typecheck` is its test. Add a check of a public type there, not in a Vitest test that starts a compiler. A fixture that augments Tasty's types goes in `type-tests/augmented/`, which is a program of its own.

**Why a real browser.** Tasty compiles to CSS, and only a CSS engine can tell you whether that CSS is valid. jsdom and happy-dom reject `@container`, `@starting-style`, `@property`, `@function`, and CSS nesting outright — under jsdom, 53 of the 54 snapshots in `advanced-states.test.tsx` were empty strings asserting nothing, and `@container`/`@starting-style` coverage did not exist at all. Chromium accepts these rules, so the snapshots now pin real CSS and an invalid declaration shows up as a dropped property.

**Consequences to keep in mind:**

- The engine reserializes what it accepts. `oklch(var(--x)/.1)` comes back as `oklch(var(--x) / .1)`, and `CSSKeyframesRule.cssText` spans multiple lines. Assert with tolerant matchers, or use `forceTextInjection: true` when the point is to pin Tasty's own output byte-for-byte (see `injector/at-rule-docs.test.ts`).
- Degradation paths must be simulated, not inherited. Chromium supports `@property`, so the "engine has no `@property` support" branch is exercised by stubbing `CSSStyleSheet.prototype.insertRule` — see `simulateNoAtPropertySupport()` in `injector/injector.test.ts`.
- There is no `process` global in the browser, so `vi.stubEnv('NODE_ENV', …)` cannot reach `isDevEnv()`. Use `enableDevWarnings()` from `src/test/dev-env.ts`, which flips the `TASTY_DEBUG` localStorage flag — the switch that works in a real browser.
- First checkout needs `pnpm test:setup` once to download the Chromium binary.

## CI/CD

- **CI**: build, lint, format check, typecheck, harness check (`check:harness`), dead-code check (`knip`), built-entry check (`check:build`), React and Babel compatibility checks (`check:react-compat`, `check:babel-compat`), test-only code check, tests, size limit on push to `main` and PRs. The checks run in parallel jobs, and a new push to a PR cancels its previous run. A job that needs `dist/` builds it. Chromium is installed via Playwright and cached per Playwright version.
- **Release**: Changesets — on push to `main`, either creates a version PR or publishes to npm
- **ESLint plugin**: its own jobs in `ci.yml` build it and run its checks against the Tasty of the same commit, on TypeScript 5.9, 5.6 and 6.0
- **Release tags**: `v<version>` for Tasty and `@tenphi/eslint-plugin-tasty@<version>` for the plugin, created with the GitHub releases by `scripts/ci/create-releases.mjs`
- **Snapshots** (Tasty only): every PR push publishes `0.0.0-snapshot.<sha>` under the `pr_<number>` dist-tag and comments the install command on the PR
- **npm trusted publishing**: OIDC provenance via the `release` GitHub environment

## Key Design Decisions

- **One runtime dependency**: `csstype` (types only). `jiti` is an optional peer dependency used by the build-time entries (`babel-plugin`, `zero/next`, `ssr/next-config`) to load config files, and only when `configFile` is set; `react`, `next`, and the Babel packages are optional peers too
- **Content-addressed class names** (`t` + base36 hash, e.g. `t5zq1f7`; prefix set by `namePrefix`) — identical on server and client for the same config, so equivalent styles share one class
- **DOM-driven style lifetime** — the render path (`tasty()`, `useStyles`, `computeStyles`) injects unpinned; a class becomes collectible once no element carries it (after a `gc.grace` window, default 10 s). Automatic sweeps run only when `configure({ gc })` is set; otherwise call `gc()` / `cleanup()`. Direct `inject()` callers pin until `dispose()`. Styles from the standalone functions (`useGlobalStyles`, `useRawCSS`, `useKeyframes`, …) are _not_ cleaned up on unmount; they are replaced per slot (`id`/selector/`name`, per `root`)
- **Streaming-compatible SSR** — works with `renderToPipeableStream` and framework streaming
- **Browser-independent output** — the generated CSS depends only on the styles and the config, never on the engine that will run it. No feature detection, user-agent checks, or per-browser support tables decide what the pipeline emits, so the server, the client, and zero-runtime builds produce the same CSS. When a style can't produce meaningful CSS, drop it with a dev warning (`emitWarning`) rather than guessing per browser
- **Plugin system** — extensible via `configure({ plugins: [...] })` for custom color spaces, style handlers, props middleware, and more; see `docs/plugins.md`
