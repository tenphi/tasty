# AGENTS.md — @tenphi/tasty

## Project Overview

`@tenphi/tasty` is a CSS-in-JS styling system and DSL for React. It provides declarative, state-aware styling with design token integration, sub-element styling, and zero-runtime extraction via Babel.

Repository: <https://github.com/tenphi/tasty>

The repository is a pnpm workspace with three published packages and the website:

- `@tenphi/tasty` is the root folder, and this file is about it.
- `tastyle` is [`packages/tastyle`](packages/tastyle): the command line, the documentation and the agent harness. Read its [`AGENTS.md`](packages/tastyle/AGENTS.md) before you change it. It has Tasty's version, and the commands at the root cover it.
- `@tenphi/eslint-plugin-tasty` is [`packages/eslint-plugin`](packages/eslint-plugin), with its own version. Read its [`AGENTS.md`](packages/eslint-plugin/AGENTS.md) before you change it. `pnpm plugin <script>` runs one of its scripts; the commands at the root do not cover it.

[`apps/website`](apps/website) is [tasty.style](https://tasty.style), a private package that runs **published** versions of Tasty and the plugin. Read its [`AGENTS.md`](apps/website/AGENTS.md) before you change it; `pnpm website <script>` runs one of its scripts. Your change to `src/` or the documentation appears there after a release, not before.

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
| `pnpm bench`             | Run Node pipeline/parser benchmarks (results in packages/tastyle/docs/runtime-benchmarks.md)                                     |
| `pnpm bench:overhead`    | Run the empty `tasty({})` wrapper overhead benchmark (production React, headless Chromium)                                       |
| `pnpm bench:injection`   | Run the cold generation + injection benchmark against equivalent CSS already present (production, headless Chromium)             |
| `pnpm bench:browser`     | Run component-render benchmarks (headless Chromium)                                                                              |
| `pnpm bench:interaction` | Run the steady-state interaction benchmark — mod flips and subtree churn (production React, headless Chromium)                   |
| `pnpm bench:tree`        | Run the 1,000-element tree update benchmark (production React, headless Chromium)                                                |
| `pnpm bench:cold-start`  | Run the page-load cold-start benchmark — transfer, compile, execute, first paint under CDP throttling (needs `pnpm build` first) |
| `pnpm bench:compare`     | Compare the benchmarks of the branch's base and the working tree (packages/tastyle/docs/runtime-benchmarks.md)                   |
| `pnpm size`              | Check bundle sizes (size-limit)                                                                                                  |
| `pnpm check:test-only`   | Verify test-only code stays out of the build (run after `pnpm build`)                                                            |
| `pnpm check:v3-parity`   | Compare the output with the published 3.27.1 until v4 is released (`scripts/v3-parity/`, needs `pnpm build` first)               |
| `pnpm hygiene`           | Run lint + format check + typecheck together                                                                                     |
| `pnpm hygiene:fix`       | Auto-fix lint + format, then typecheck                                                                                           |
| `pnpm check:harness`     | Validate the agent harness in `packages/tastyle/harness/` (`harnesspm check`)                                                    |
| `pnpm plugin <script>`   | Run a script of the ESLint plugin, such as `pnpm plugin test` (needs `pnpm build` first)                                         |
| `pnpm website <script>`  | Run a script of the website, such as `pnpm website dev`                                                                          |

## Before pushing changes

Follow the ordered steps in [`.cursor/commands/submit-changes.md`](.cursor/commands/submit-changes.md) for the full release-oriented workflow. Before you push **any** branch, at minimum:

1. **Typecheck** — Run `pnpm typecheck`. If it fails, stop and fix errors before formatting or committing.
2. **Lint** — Run `pnpm lint`. If it fails, stop and fix errors before formatting or committing.
3. **Format** — Run `pnpm format` so committed code matches Prettier output.
4. **Performance** — If the change touches the style pipeline (`src/pipeline/`) or `tasty()` (`src/tasty.tsx`, `src/compute-styles.ts`), run `pnpm bench:compare`: it runs the benchmarks on the branch's base and on your working tree. Narrow it to what the change touches: `--suites node,injection` for the pipeline, `--suites overhead,interaction,tree` for `tasty()`. A case it marks slower blocks the push only when it runs the code you changed: elsewhere it is noise, since identical code moves 5–10% on a shared or virtual machine ([Comparing a Change](packages/tastyle/docs/runtime-benchmarks.md#comparing-a-change)). Read a Tasty case against the raw case from the same run. Fix a slowdown that holds, or explain it in the PR, which shows the table.
5. **Public API** — If `src/__snapshots__/public-api.md` changed, the diff **is** a public API change (an added, removed, or renamed export on a `package.json` subpath). Review it line by line and make sure a changeset covers it. Never update that snapshot without one.
6. **Changeset** — If the change affects published package behavior (features, fixes, refactors, perf), create a changeset file in `.changeset/` as described in `submit-changes.md` and include it in the commit. Use `patch` for fixes/small changes, `minor` for new features/non-breaking API changes, `major` for breaking changes. Name the package the change is in: `@tenphi/tasty`, `tastyle` or `@tenphi/eslint-plugin-tasty`, one changeset for each that changes. `tastyle` is always released with `@tenphi/tasty`, under the same version. The plugin is built with the files its [`src/tasty-source.ts`](packages/eslint-plugin/src/tasty-source.ts) exports from: changing how one of them reads a style or a config changes both packages. `packages/tastyle/docs` and the README next to it are published, so a change to them needs a `tastyle` changeset. Skip the changeset only when the change is purely internal (contributor docs, CI, repo-only churn, tests with no behavior change).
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
packages/tastyle/        tastyle: command line, documentation, agent harness
packages/eslint-plugin/  @tenphi/eslint-plugin-tasty
apps/website/            tasty.style, on published versions
src/
  index.ts              Main entry point (runtime exports)
  tasty.tsx              Core tasty() factory — creates styled React components
  config.ts              Global configuration system (configure())
  config-inspect.ts      inspectConfig(): a read-only snapshot of the resolved config
  types.ts               Core TypeScript types
  debug.ts               Runtime debug/diagnostic utilities (tastyDebug)

  core/                  Core engine without SSR side-effects
  internal/              What the other packages may import beyond the public API; see Package Boundaries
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
  pipeline/              Style rendering pipeline (parse → exclusives → materialize); see packages/tastyle/docs/pipeline.md
  parser/                Style value parser & tokenizer (custom DSL), and the reader of state notation (state-key.ts). The ESLint plugin is built with them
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

## Package Boundaries

`src/` holds the code of four packages, and a file imports from another package by that package's name. The source files of each:

- `@tastyle/react`: `index.ts`, `tasty.tsx`, `batch-provider.tsx`, `hooks/`, `ssr/{context,next,next-navigation.d}.ts`, `utils/{get-display-name,is-valid-element-type}.ts`
- `@tastyle/compiler`: `zero/`, `static/`, `ssr/next-config.ts`
- `@tastyle/astro`: `ssr/astro*.ts`
- `@tastyle/core`: everything else

Rules:

- `paths` in `tsconfig.json` is the only map from a name to a source file. The type checker and the build read it, and `vitest.aliases.ts` makes the Vite aliases from it. Astro reads it too when it builds the test fixture: for each file, from the nearest `tsconfig.json`, and only if its `include` covers that file.
- Public names come from `@tastyle/core`, `@tastyle/core/ssr` or `@tastyle/core/ssr/client`. The rest come from `@tastyle/core/internal/*`, one entry for each kind of consumer: the comment at the top of each file says for whom it is and what must stay out of its graph. Where a public entry loads too much for a file (the engine for the compiler, a `node:` module or the hydration code for a server integration), take only types from it, and every value, a public one too, from an internal entry.
- Tests and benchmarks of the other packages reach the modules of core through `@tastyle/core/src/*`. ESLint reports a static import of it in any other file of `src/`.
- The build resolves every name to its file, so `dist/` never contains `@tastyle/`.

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

## Code Conventions

- TypeScript strict mode; `consistent-type-imports` enforced
- Test files: `*.test.ts` / `*.test.tsx`, co-located in `src/` and `packages/tastyle/src/`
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

**State-map priority.** A state map resolves by authored order: the last key whose condition holds wins. `src/test/state-oracle.ts` states that rule directly, and two suites hold the pipeline to it: `src/pipeline/exclusive.test.ts` (Node, per stage) and `src/pipeline/state-priority*.test.ts` (browser, computed values plus rule overlap, through the pipeline, runtime, and SSR paths). Any change to `src/pipeline/` or to cache keys must keep both green. A snapshot pins CSS text, not what it resolves to, so it cannot catch a priority bug. See [Testing Priority](packages/tastyle/docs/pipeline.md#testing-priority).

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
- **Website**: `website.yml` checks it on PRs that touch `apps/website`, the lockfile or the workspace file, and deploys it to GitHub Pages from `main`. `website-bump.yml` moves it to each stable Tasty release (started by `release.yml`) and to new Glaze releases, commits that to `main` and deploys
- **ESLint plugin**: its own jobs in `ci.yml` build it and run its checks against the Tasty of the same commit, on TypeScript 5.9, 5.6 and 6.0
- **Release tags**: `v<version>` for Tasty and `<package>@<version>` for the others, created with the GitHub releases by `scripts/ci/create-releases.mjs`
- **Snapshots**: on a PR with the `snapshot` label, every push publishes all packages as `0.0.0-snapshot.<sha>` under the `pr_<number>` dist-tag and comments the install commands on the PR (`scripts/ci/snapshots.mjs`)
- **npm trusted publishing**: OIDC provenance via the `release` GitHub environment

## Key Design Decisions

- **One runtime dependency**: `csstype` (types only). `jiti` is an optional peer dependency used by the build-time entries (`babel-plugin`, `zero/next`, `ssr/next-config`) to load config files, and only when `configFile` is set; `react`, `next`, and the Babel packages are optional peers too
- **Content-addressed class names** (`t` + base36 hash, e.g. `t5zq1f7`; prefix set by `namePrefix`) — identical on server and client for the same config, so equivalent styles share one class
- **DOM-driven style lifetime** — the render path (`tasty()`, `useStyles`, `computeStyles`) injects unpinned; a class becomes collectible once no element carries it (after a `gc.grace` window, default 10 s). Automatic sweeps run only when `configure({ gc })` is set; otherwise call `gc()` / `cleanup()`. Direct `inject()` callers pin until `dispose()`. Styles from the standalone functions (`useGlobalStyles`, `useRawCSS`, `useKeyframes`, …) are _not_ cleaned up on unmount; they are replaced per slot (`id`/selector/`name`, per `root`)
- **Streaming-compatible SSR** — works with `renderToPipeableStream` and framework streaming
- **Browser-independent output** — the generated CSS depends only on the styles and the config, never on the engine that will run it. No feature detection, user-agent checks, or per-browser support tables decide what the pipeline emits, so the server, the client, and zero-runtime builds produce the same CSS. When a style can't produce meaningful CSS, drop it with a dev warning (`emitWarning`) rather than guessing per browser
- **Plugin system** — extensible via `configure({ plugins: [...] })` for custom color spaces, style handlers, props middleware, and more; see `packages/tastyle/docs/plugins.md`
