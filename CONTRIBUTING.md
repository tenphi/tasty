# Contributing to Tasty

Thanks for your interest in contributing to Tasty! This document covers everything you need to get a development environment running, propose changes, and ship them.

By participating in this project you agree to abide by the [Code of Conduct](CODE_OF_CONDUCT.md).

## Ways to Contribute

- **Report a bug** — open a [GitHub issue](https://github.com/tenphi/tasty/issues) with a minimal reproduction (CodeSandbox/StackBlitz link or a small repo is ideal).
- **Propose a feature** — open an issue describing the use case before opening a PR. For non-trivial changes it's worth discussing the design first to save you time.
- **Improve the docs** — typo fixes, clarifications, and new examples are all welcome. Docs live under `packages/tastyle/docs/`, with the README next to them.
- **Submit a fix or feature** — see the workflow below.

For security vulnerabilities, do **not** open a public issue — see [SECURITY.md](SECURITY.md).

## Prerequisites

- Node.js **22.19+**, **24.11+** or **26+** for the tools of this repository. The published packages support Node.js 22 and later.
- pnpm **11**, in the version that `packageManager` in `package.json` names
- Git

## Local Setup

```bash
git clone https://github.com/tenphi/tasty.git
cd tasty
pnpm install
pnpm test:setup
pnpm build
pnpm test
```

`pnpm test:setup` downloads the headless Chromium that the browser tests run in. You need it once: see [Testing](#testing).

## Project Layout

```
packages/
  core/              The style engine: parser, pipeline, injector, server collector
  react/             tasty() and the style functions for React
  compiler/          tastyStatic, the Babel plugin and the build-time API
  astro/             The Astro integration
  tastyle/           tastyle: the command line, public documentation and agent harness
  eslint-plugin/     @tastyle/eslint-plugin, a package with its own version
apps/
  website/           tasty.style: the landing page, playground and docs
tests/               The snapshot of every public export, and `tastyle migrate` against Tasty 3
scripts/             Checks, benchmarks and CI helpers
.changeset/          Pending changelog entries
```

[`AGENTS.md`](AGENTS.md) has the rules for the whole repository, for people and for coding agents. The `AGENTS.md` in each package has its entries, structure, tests and design decisions: read it before you change the package.

## Common Scripts

| Script | Purpose |
| --- | --- |
| `pnpm build` | Build every package with `tsdown` |
| `pnpm test` | Run the test suite once (both projects) |
| `pnpm test:node` | Run only the Node project (pure logic, no DOM) |
| `pnpm test:browser` | Run only the browser project (headless Chromium) |
| `pnpm test:setup` | Download the Chromium binary the browser project needs |
| `pnpm test:watch` | Watch mode for tests |
| `pnpm typecheck` | Type-check the source and the type tests with TypeScript 7 |
| `pnpm lint` / `pnpm lint:fix` | Lint with ESLint |
| `pnpm format` / `pnpm format:check` | Prettier formatting |
| `pnpm hygiene` | Lint + format check + typecheck |
| `pnpm hygiene:fix` | Auto-fix lint + format, then typecheck |
| `pnpm size` | Run size-limit checks against the built bundles |
| `pnpm bench:compare` | Compare the speed of the branch's base and the working tree ([Comparing a Change](packages/tastyle/docs/runtime-benchmarks.md#comparing-a-change)) |
| `pnpm bench` | Run the benchmarks in Node: parsing and generation |
| `pnpm bench:browser` | Run the benchmarks of components, with the development build of React (headless Chromium) |
| `pnpm bench:overhead` / `bench:injection` / `bench:interaction` / `bench:tree` | Browser benchmarks with the production build of React (see [Runtime Benchmarks](packages/tastyle/docs/runtime-benchmarks.md)) |
| `pnpm bench:cold-start` | Page-load cold-start benchmark (run `pnpm build` first) |
| `pnpm knip` | Dead-code check |
| `pnpm check:harness` | Check the agent harness in `packages/tastyle/harness/` and `packages/react/harness/` |
| `pnpm check:build` / `check:react-compat` / `check:babel-compat` / `check:apps-compat` / `check:test-only` | Check the built entries, the packed packages with React, with Babel and in small apps, and that no test-only code is published (run after `pnpm build`) |
| `pnpm check:v3-parity` | Compare the output with 3.27.1 (after `pnpm build`), until v4 is released: [`scripts/v3-parity/`](scripts/v3-parity/README.md) |
| `pnpm plugin <script>` | Run a script of the ESLint plugin: `build`, `test`, `test:linters`, `typecheck`, `lint`, `format`, `check:harness` |
| `pnpm website <script>` | Run a script of the website: `dev`, `validate`, `hygiene`, `check:harness` |

Run `pnpm hygiene` and the tests before you push. CI runs them too, and [more](#ci).

`pnpm build` builds every package. The other scripts cover all of them except the ESLint plugin, which has its own. Its tests use the Tasty build in the workspace, so run `pnpm build` before `pnpm plugin test`. If a change to Tasty breaks a plugin test, fix both in one PR.

The [website](apps/website/README.md) runs published versions, so your change to Tasty or its docs reaches it with a release of the major version it uses.

## Testing

The tests use [Vitest](https://vitest.dev/) and are in two projects, which [`vitest.config.ts`](vitest.config.ts) sets up:

| Project   | Environment                    | Covers                                                                              |
| --------- | ------------------------------ | ----------------------------------------------------------------------------------- |
| `node`    | Node, without a DOM            | The parser, the pipeline, server output, the compiler                               |
| `browser` | Headless Chromium (Playwright) | What touches `document`, renders React, or asserts on CSS that a browser has parsed |

The second one exists because only a CSS engine can tell if CSS is valid. jsdom and happy-dom drop `@container`, `@starting-style`, `@property`, `@function` and nesting, so a test there can pass with CSS that does nothing.

**Adding a test.** Put it next to the code that it covers. If it touches `document` or asserts on injected CSS, add it to the `BROWSER_TESTS` list in `vitest.config.ts`. That list has every `*.test.tsx` already. All other tests run in `node`, where a test that needs a DOM fails with `document is not defined`.

**Writing browser assertions.** The browser writes the CSS that it accepts in its own way: `oklch(var(--x)/.1)` reads back as `oklch(var(--x) / .1)`. So don't compare exact strings. To test the exact text that Tasty writes, configure `forceTextInjection: true` and read it with `getCSSText()`.

**Testing types.** `type-tests/` in a package has code that must compile, or fail under a `@ts-expect-error`. `pnpm typecheck` is its test. Don't write a Vitest test that starts a compiler.

**Testing the pipeline.** Test what `renderStyles()` returns, so that all stages take part. For which state wins, see [Testing Priority](packages/tastyle/docs/pipeline.md#testing-priority).

## Development Workflow

1. **Fork** the repository and create a feature branch from `main`:
   ```bash
   git checkout -b fix/short-description
   ```
2. **Make your change.** Keep PRs focused — one logical change per PR is much easier to review and ship.
3. **Add or update tests.** Bug fixes should include a regression test; features should include coverage for the new behavior. See [Testing](#testing) for where they go.
4. **Update the docs.** Public-API changes need a corresponding update under `packages/tastyle/docs/` (and usually the relevant section of `packages/tastyle/README.md`).
5. **Add a changeset** (see below) describing the user-facing change.
6. **Run hygiene + tests:**
   ```bash
   pnpm hygiene
   pnpm test
   ```
7. **Commit and push.** Write [Conventional Commits](https://www.conventionalcommits.org/) in the present tense: `fix: …`, `feat: …`, `docs: …`.
8. **Open a pull request** against `main`. Describe the motivation, the change, and any trade-offs. Link the related issue if there is one.

## Dependency upgrades

Choose the newest **compatible, stable, non-deprecated** release that has been
published for at least **14 full days**. This applies to npm packages, the pinned
pnpm version, and GitHub Actions, except first-party packages (see below). Verify npm's `time` metadata (for example,
`pnpm view <package> time --json`) or the action's GitHub release publication date;
do not infer age from a dependency PR's creation date or use an unreviewed
`@latest` update.

Record the UTC cutoff and the selected versions and publication dates in the PR.
Review major-version migration guides, Node requirements, and peer dependencies.
Upgrade coupled packages together (React and React DOM, Babel, Vitest and its
browser provider, Astro and its React integration, and Size Limit plugins). If the
newest mature version conflicts with the supported API or tooling, use the newest
compatible release and explain the hold in the PR. Keep Node types aligned with
the supported LTS tooling. A tooling upgrade does not justify raising public
peer minima, narrowing peer ranges, or raising the published Node requirement.
Preserve existing consumer ranges unless the package actually needs a newer
version; any necessary support change must be explicit in the PR and changeset,
with tests against the remaining supported versions. Check packed declarations
against older supported React types as well as checking runtime compatibility.

`pnpm-workspace.yaml` enforces 14 days (`minimumReleaseAge: 20160`) for direct and
transitive npm dependencies, fails when no eligible version exists, and requires
publication timestamps. Keep these checks enabled when refreshing the lockfile.
The packages of `@tastyle/*`, `@tenphi/*`, `@harnesspm/*` and `@uniaria/*`, and
`tastyle`, come from the same maintainer, so they are excluded through `minimumReleaseAgeExclude` and
Dependabot's `cooldown.exclude`, and a fix in one of them can be adopted the day
it ships. Dependabot uses the same 14-day cooldown for version updates and groups coupled
packages and other minor/patch updates to reduce PR noise. Dependabot security
updates bypass its cooldown; an urgent fix requiring a younger npm release needs
a documented, version-specific `minimumReleaseAgeExclude` exception reviewed in
the PR. Remove that exception after the release matures.

Run the full submit workflow, both test projects, and the CI checks (including
the built-entrypoint, packed React and Babel compatibility, and test-only-code
checks).
Runtime/type dependency or generated-build changes need a changeset; tooling-only
updates do not.

## Adding a package

A package is a folder of `packages/` with a `package.json`, `tsdown.config.ts`, `README.md` and `LICENSE`, and its name in `fixed` in `.changeset/config.json`. The build, the checks, the snapshots and the release find it there. Copy the fields of `package.json` from another package:

- `exports` are the entries of the build: `./dist/ssr/next.js` is built from `src/ssr/next.ts`.
- `sideEffects` lists the entries that do something on import. A bundler drops an import of any other file when nothing uses its exports.
- `dependencies` has the other packages as `workspace:*`. A package never lists one that depends on it.

A few places name the packages by hand:

| Where | When | What reports a missing name |
| --- | --- | --- |
| `DEPENDENTS` in `packages/tastyle/bin/config-files.mjs` | The package depends on `@tastyle/core`. When pnpm links only that package to an app, the command line and the ESLint plugin find core through it | A test |
| `nodeEntries` and `expectedChunks` in `scripts/check-built-entries.mjs` | An entry runs only on a server; two entries share a file | `pnpm check:build` |
| `paths` in `tsconfig.json` | Another package imports a subpath | Nothing: the types and the tests then come from its last build, not from its source |
| `.size-limit.js` | An entry ships to the browser | Nothing |
| `DEFAULT_IMPORT_SOURCES` in `src/constants.ts` of the ESLint plugin, and `TASTY` in its `harness/dev.harnesspm/scripts/lint.mjs` | Apps import `tasty()` or a style function from it | A test |
| `TASTY_MODULES` in `src/constants.ts` of the ESLint plugin | Apps import the types of styles from it | Nothing |
| `check:harness` in the root `package.json` | The package has a `harness/` | Nothing |
| The tables of packages in `AGENTS.md`, `README.md` and this file | Always | Nothing |

On npm, a maintainer creates the package and makes the release workflow its trusted publisher.

**A package for another framework** takes the place of `@tastyle/react`: apps install only that one. [What a framework package does](packages/core/AGENTS.md#what-a-framework-package-does) describes what it takes from core and what it adds. Like `@tastyle/react`, it exports all of `@tastyle/core`, core's `/ssr` entries and a `tasty.config.ts`, and depends on `tastyle`, with a `harness/plugin.json` that extends it. Then an app has the command, the documentation and the agent rules too.

## Changesets

Tasty uses [Changesets](https://github.com/changesets/changesets) to manage versions and the changelog. Every PR with a user-visible change must include a changeset:

```bash
pnpm changeset
```

The CLI walks you through selecting the package, the bump type (`patch`, `minor`, `major`) and writing a short summary. The summary becomes the changelog entry, so write it for the *consumer*, not the implementer:

> Fix overlapping selectors when default and custom-state token values coincide but other state values differ.

`packages/tastyle/docs` and the README next to it are published, so a change to them needs a changeset for `tastyle`. Internal-only changes (refactors, CI tweaks, updates to contributor docs) don't need one — note that in the PR description.

## Coding Guidelines

- **TypeScript first.** Keep the public API fully typed; prefer narrow, descriptive types over `any`.
- **No hooks in `tasty()` and the style functions.** So they work in React Server Components, in a condition and in a loop. They read the context of `TastyRegistry` with `use()`, which allows that.
- **React only in `packages/react`.** The other packages work without it, types included.
- **Determinism.** The selector model relies on mutually exclusive conditions. When touching the pipeline, add tests that exercise selector exclusivity, not just snapshot output.
- **Performance.** After a change to the pipeline or to what a component does in a render, run `pnpm bench:compare` and put the result in the PR.
- **Bundle size.** `pnpm size` has a limit for each entry. If a change needs a higher one, say why in the PR.
- **Prettier + ESLint.** No style debates — let the tools format the code.

## Documentation Style

- Audience-first headings (the docs hub at `packages/tastyle/docs/README.md` is organized by role and task).
- Short, real-world code examples over exhaustive enumerations.
- Link to the relevant source files when describing internals.

## Reviewing Pull Requests

Reviewers look for:

- A clear description of motivation and scope
- Tests that fail without the change and pass with it
- Updated docs and a changeset (when user-visible)
- Green [CI](#ci)
- No unrelated changes (formatting drift, dependency churn, etc.)

PRs that touch the pipeline or SSR collectors will usually take an extra round of review — that's expected.

## CI

[`ci.yml`](.github/workflows/ci.yml) runs on every pull request and on `main`, in parallel jobs. A new push to a pull request cancels its previous run. A job that needs `dist/` builds it.

- **Checks:** lint, format, harness, dead code (`knip`), types, test-only code, built entries and size.
- **Tests:** the `node` and `browser` projects, each with the comparison with 3.27.1 (until v4 is released).
- **Packed packages:** with React, with Babel, and in small apps (`check:react-compat`, `check:babel-compat`, `check:apps-compat`).
- **ESLint plugin:** its own checks against the Tasty of the same commit, with TypeScript 5.9 and the newest ESLint. Its tests also run on TypeScript 5.6 and 6.0, and on ESLint 9.0.

[`website.yml`](.github/workflows/website.yml) checks the website when a pull request touches it, the lockfile or the workspace file, and deploys it from `main`. [`website-bump.yml`](.github/workflows/website-bump.yml) moves it to new releases of `@tenphi/tasty` 3 and Glaze, every day or when started.

## Releases

Releases are automated via the [release workflow](.github/workflows/release.yml):

- Merging changesets to `main` opens a PR, **chore: version packages**, that sets the versions and adds the changesets to the `CHANGELOG.md` of each package.
- Merging that PR publishes each changed package to npm via OIDC trusted publishing. Then it creates the GitHub Releases: one `v<version>` for the packages that always share a version (`fixed` in `.changeset/config.json`: all except the ESLint plugin), and `<package>@<version>` for each other package. If the job fails, run it again: it does only what is missing.
- To try a PR before its release, a maintainer gives it the `snapshot` label. The current commit and every later push then publish snapshots of all packages under the `pr_<number>` dist-tag. PRs from forks can't publish one.

Maintainers merge that PR. Contributors only add changesets.

## Getting Help

- Open an [issue](https://github.com/tenphi/tasty/issues) for bugs, concrete proposals, design questions, or general help.

Thanks again — every contribution helps make Tasty better.
