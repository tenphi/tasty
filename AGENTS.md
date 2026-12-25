# AGENTS.md — Tasty

Tasty is a CSS-in-JS styling system and DSL, with an API for React: styles that depend on states, design tokens, sub-elements, and CSS extracted at build time.

Repository: <https://github.com/tenphi/tasty>, a pnpm workspace with a private root. This file has what every change needs. **Before you change a folder, read its own `AGENTS.md`:**

| Folder | What it is |
| --- | --- |
| [`packages/core`](packages/core/AGENTS.md) | `@tastyle/core`, the engine for any framework: parser, pipeline, injector, configuration, server collector |
| [`packages/react`](packages/react/AGENTS.md) | `@tastyle/react`: `tasty()` and the style functions. A React app installs only this one, so it also exports what an app needs from core |
| [`packages/compiler`](packages/compiler/AGENTS.md) | `@tastyle/compiler`: `tastyStatic()`, the Babel plugin, the Next.js wrappers and the API for build scripts |
| [`packages/astro`](packages/astro/AGENTS.md) | `@tastyle/astro`: the Astro integration and its middleware |
| [`packages/tastyle`](packages/tastyle/AGENTS.md) | `tastyle`: the command line, the documentation and the agent harness |
| [`packages/eslint-plugin`](packages/eslint-plugin/AGENTS.md) | `@tastyle/eslint-plugin`, with its own version and its own commands |
| [`apps/website`](apps/website/AGENTS.md) | [tasty.style](https://tasty.style). It runs **published** versions, so your change appears there after a release, not before |
| `docs`, `CHANGELOG.md` | Only old addresses, so that the links of Tasty 3 still work. The documentation is in `packages/tastyle/docs` |
| `tests`, `scripts` | The snapshot of every public export, and the tests of `tastyle migrate` against Tasty 3, with their styles; checks, benchmarks and CI helpers |

## Commands

| Command | Purpose |
| --- | --- |
| `pnpm build` | Build every package |
| `pnpm test:node`, `pnpm test:browser` | Run one of the two test projects; `pnpm test` runs both. Add a path to run fewer files: `pnpm test:node packages/core/src/parser` |
| `pnpm typecheck` | Type-check the source and the type tests |
| `pnpm lint`, `pnpm format` | Check with ESLint, format with Prettier. `pnpm lint:fix` also fixes |
| `pnpm knip` | Find dead code |
| `pnpm size`, `pnpm check:build` | Check the size of the bundles, and what each built entry loads (after `pnpm build`) |
| `pnpm bench:compare` | Compare the speed of the branch's base and the working tree |
| `pnpm check:harness` | Check the agent harness of `tastyle` and `@tastyle/react` |
| `pnpm check:v3-parity` | Compare the output with the published 3.27.1, until v4 is released (after `pnpm build`): [`scripts/v3-parity/`](scripts/v3-parity/README.md) |
| `pnpm plugin <script>` | Run a script of the ESLint plugin, such as `pnpm plugin test` (after `pnpm build`). The commands above don't cover that package, except the build |
| `pnpm website <script>` | Run a script of the website |

The tests of the command line run the built packages, so build first. The browser tests need `pnpm test:setup` once in a new checkout. [CONTRIBUTING.md](CONTRIBUTING.md#common-scripts) lists the other commands, with the benchmarks and the checks of the packed packages.

## Before you push

[`.cursor/commands/submit-changes.md`](.cursor/commands/submit-changes.md) has the steps in order. For any branch:

1. **Checks.** `pnpm typecheck`, `pnpm lint` and the tests pass. Then run `pnpm format`.
2. **Speed.** After a change to `packages/core/src/pipeline/`, `packages/core/src/component/`, `packages/core/src/compute-styles.ts` or `packages/react/src/tasty.tsx`, run `pnpm bench:compare`. Fix a slowdown in a case that runs your code, or explain it in the PR. [Comparing a Change](packages/tastyle/docs/runtime-benchmarks.md#comparing-a-change) says which suites to run and how to tell a slowdown from noise.
3. **Public API.** A diff in `tests/__snapshots__/public-api.md` **is** a change of the public API: an export added, removed or renamed. Read it line by line, and never update the snapshot without a changeset.
4. **Changeset.** Each published package whose behavior or documentation changes gets one. `packages/tastyle/docs` and the README next to it are published, so they count. The ESLint plugin is built with the files its [`src/tasty-source.ts`](packages/eslint-plugin/src/tasty-source.ts) exports from, so changing how one of them reads a style or a config changes both packages. Contributor docs, CI and tests need none.
5. **Commit** as [Conventional Commits](https://www.conventionalcommits.org/), with the changeset in the same commit.
6. **Never push to `main`.**

## Package rules

`@tastyle/react`, `@tastyle/compiler` and `@tastyle/astro` depend on `@tastyle/core`, and not on each other.

- **Import from another package by its name**, never by a path. `paths` in `tsconfig.json` is the only map from a name to a source file: the type checker, the tests and Astro read it. The build reads `tsconfig.base.json`, which has no `paths`, so the names stay imports and an app has each module once.
- **Public names come from the public entries** of core. The rest come from `@tastyle/core/internal/*`, one entry for each kind of consumer: [internal entries](packages/core/AGENTS.md#internal-entries).
- **Tests and benchmarks** of the other packages reach any module of core through `@tastyle/core/src/*`. ESLint reports it in other files.
- **`pnpm check:build` follows the imports from package to package.** It reports a name the other package doesn't export, code of one package inside another, and a `node:` module or React in an entry that must not load it.
- **An app sees only the package it installs.** Name `@tastyle/react` in the documentation and in the examples of JSDoc, also for what core defines.

To add a package, such as one for another framework, follow [Adding a package](CONTRIBUTING.md#adding-a-package) and [What a framework package does](packages/core/AGENTS.md#what-a-framework-package-does).

## Tests

A test sits next to the code it covers. One that needs two packages sits in the one that may depend on both: a test that renders React and compiles `tastyStatic()` is in `packages/compiler`.

- **`node`** runs in Node without a DOM: the parser, the pipeline, server output, the compiler. A new test runs here by default.
- **`browser`** runs in headless Chromium, because only a CSS engine can tell if CSS is valid: jsdom drops `@container`, `@starting-style`, `@property` and nesting. A test that touches `document`, renders React or asserts on injected CSS goes in the `BROWSER_TESTS` list of [`vitest.config.ts`](vitest.config.ts), which has every `*.test.tsx` already.
- **`type-tests/`** in a package holds code that must compile, or fail under a `@ts-expect-error`. `pnpm typecheck` is its test.

[Testing in CONTRIBUTING.md](CONTRIBUTING.md#testing) says how to write browser assertions.

## Conventions

- TypeScript in strict mode, with `import type` for types. `tsc` is TypeScript 7; `import 'typescript'` gives TypeScript 6, whose API the linter, the build and the test of the public API use.
- Prettier: single quotes, semicolons, trailing commas, 80 columns. Unused names start with `_`.
- The API is functions, not classes. A service with state, such as `ServerStyleCollector`, is a class with a `create*()` function, which the documentation uses.
- Comments say why, in short sentences, and describe the code as it is now.
- Node 22 or later, pnpm 11. Choose a dependency version that is at least 14 days old, and don't raise what the packages ask of an app: [Dependency upgrades](CONTRIBUTING.md#dependency-upgrades).
- All packages except the ESLint plugin are released together, under one version: [CI](CONTRIBUTING.md#ci) and [Releases](CONTRIBUTING.md#releases).
