# AGENTS.md — @tastyle/eslint-plugin

## Project overview

`@tastyle/eslint-plugin` lints the style objects of Tasty, from the `@tastyle` packages: `tasty()`, `tastyStatic()`, `useStyles()`, `useGlobalStyles()`, `mergeStyles()`, the recipes and global styles of `configure()`, style props in JSX, and a design system's own style functions. It runs in ESLint and in Oxlint (through its JavaScript plugins). Projects list their tokens, units, presets, recipes and states in a `tasty.config.*` file, which the rules read.

It is a package of the [Tasty repository](../../AGENTS.md), in `packages/eslint-plugin`. It releases on its own version, and its history before the move came along, so `git log` and `git blame` work.

## Quick reference

Run these in this folder, or from the root as `pnpm plugin <script>`. The tests use Tasty from the workspace, so run `pnpm build` at the root first, and again after you change Tasty.

| Command | Purpose |
| --- | --- |
| `pnpm build` | Build `dist/` with tsdown (ESM, unbundled, `.d.ts`) |
| `pnpm test` | Run the tests once (Vitest) |
| `pnpm test:linters` | Run the built plugin in real ESLint and Oxlint (needs `pnpm build`) |
| `pnpm typecheck` | Type-check without emitting, with `typescript`'s own `tsc`: the `typescript-7` alias, which the TypeScript 7 tests load, installs a `tsc` command too |
| `pnpm lint` | Lint `src/` and `harness/` |
| `pnpm format` | Format with Prettier (`format:check` only checks) |
| `pnpm check:harness` | Validate the agent harness in `harness/` (`harnesspm check`) |
| `pnpm generate:css-properties` | Regenerate the CSS property list from `known-css-properties` |

## Before pushing changes

1. Run `pnpm typecheck`, `pnpm lint`, `pnpm format`, `pnpm test`, `pnpm build`, `pnpm test:linters` and `pnpm check:harness`.
2. **Changeset.** A change that users notice (a rule, a message, a fix, an option, the presets, the docs pages or the harness) needs a changeset for `@tastyle/eslint-plugin`: run `pnpm changeset` at the root, pick `patch`, `minor` or `major`, and write one line for users. When Tasty changes too, write one changeset for each package, so that each changelog gets only its own text. Commit it with the change. Changes to CI, tests or repo-only files need none. Do not edit `CHANGELOG.md` or `version` in `package.json` by hand: the release flow writes them.
3. **Commits.** Use [Conventional Commits](https://www.conventionalcommits.org/) (`feat`, `fix`, `docs`, `test`, `chore`, `ci`, …).
4. **Branches.** Do not push to `main`. Open a pull request.

## Project structure

```text
src/
  index.ts          Plugin entry: the rule map, the recommended and strict presets
  configs.ts        The presets
  create-rule.ts    createRule(): every rule's meta.docs.url is docs/rules/<rule>.md at the tag of the release
  context.ts        TastyContext: import tracking and style object detection
  config.ts         Loads tasty.config.* with Tasty's loader (requires, mtime cache)
  tasty-source.ts   The code of Tasty the plugin is built with. Import Tasty's source only here
  tasty-warnings.ts What Tasty says about a value, a state key or a selector, for the rules that report it
  constants.ts      Known properties, units, mappings (part generated)
  parsers/          The tokens of values and state keys, and the checks that only lint can do
  rules/            One file per rule, with its tests next to it
docs/rules/         One page per rule
harness/            The agent harness that projects get through harnesspm
test/               ESLint and Oxlint integration (linter-integration.mjs) and fixtures
SPECIFICATION.md    Goals, detection scope, config, implementation notes and the rule index
```

## Rules and their docs

- **A new rule needs `docs/rules/<rule>.md`**, and a row in the index in `SPECIFICATION.md`. Add it to the rule map in `src/index.ts`, to a preset in `src/configs.ts` if it belongs there, and to the README tables.
- A page starts with `# tasty/<rule>`, then one line on what it checks, then `**Presets:** … **Fix:** …`, then why, examples (❌ and ✅), details and options. `src/rule-docs.test.ts` checks that every rule has a page, that every page names a rule, that the presets line matches `src/configs.ts`, that the fix line matches the rule's meta, and that the index links every page.
- When a rule's behavior, message, options or preset changes, change its page in the same commit.
- The pages ship in the package. The harness's docs index lists them, so agents read the page of the installed version.

## Agent harness (`harness/`)

The harness that projects get through [harnesspm](https://www.npmjs.com/package/@harnesspm/cli), as plugin `tasty-lint`. It is for people who **use** the plugin; contributor instructions stay in this file. Tasty's own harness (plugin `tasty`) covers how to write styles; this one covers linting them. `pnpm check:harness` validates it, and CI runs it.

| File | Description |
| --- | --- |
| [`harness/plugin.json`](harness/plugin.json) | Agent Plugins manifest: plugin `tasty-lint`, `docs` pointing at `../docs` (indexed from each page's H1, so there is no `llms.txt`), the `check` script (with `allow`) and the `check-edit` script, which has no description because only the hook runs it. `check`'s `usage` is the first line of its `--help` after the run command: `harnesspm help tasty-lint:check` prints it without running the script, and `src/harness.test.ts` checks that the two match. `answers` mark the exit codes that report problems rather than a broken tool: 1 for `check` (lint errors), 2 for `check-edit` (problems handed to the agent). |
| [`harness/dev.harnesspm/rules/usage.md`](harness/dev.harnesspm/rules/usage.md) | The one always-on rule: lint what you change, the `check` tool, the rule pages, and how to disable a rule for one line. It is copied into every consumer's `AGENTS.md`, so keep it under 400 bytes (a test checks). Its `##` sections let a consumer, such as a UI kit, patch one of them. |
| [`harness/dev.harnesspm/hooks.json`](harness/dev.harnesspm/hooks.json) | `tasty-lint:hooks/check-edit`: `PostToolUse` on Claude Code's `Edit`, `Write` and `MultiEdit`. Codex is left out: its `apply_patch` event gives the patch text in `tool_input.command`, not a file path. |
| [`harness/dev.harnesspm/scripts/check.mjs`](harness/dev.harnesspm/scripts/check.mjs) | `tasty-lint:check <files or folders> [--strict] [--json]`: runs only the `tasty/*` rules with ESLint's API, as the project's lint config sets them for each file (else the recommended or strict preset), with the project's `tasty.config.*`. A file named on the command line that has no problems and imports nothing from the `@tastyle` packages or a configured `importSources` module gets a note (`noTastyImport` in `--json`): the rules may have found no styles in it, such as when a package re-exports or wraps Tasty. Files found in a folder get none. Exit 1 on errors, 2 when it cannot lint. |
| [`harness/dev.harnesspm/scripts/check-edit.mjs`](harness/dev.harnesspm/scripts/check-edit.mjs) | The hook. Reads the event on stdin and returns at once unless `tool_input.file_path` is a JS or TS file that imports a `@tastyle` package or a configured `importSources` module. Lints it with the project's Tasty rules, without `typeAwareJSX` (seconds per edit), keeps only the problems the edit added (from `tool_response.originalFile`), and on problems exits 2 with them on stderr, which Claude Code hands to the agent. Without `eslint` in the project (Yarn does not install peers), it exits 0 with JSON on stdout whose `hookSpecificOutput.additionalContext` tells the agent that the edit was not linted and why, once per session (a marker file in the temp folder, keyed by `session_id` and project). Plain stdout on `PostToolUse` does not reach the agent; `additionalContext` does, without blocking. Another setup problem, such as no TypeScript parser, exits 1, which only the person sees. |
| [`harness/dev.harnesspm/scripts/lint.mjs`](harness/dev.harnesspm/scripts/lint.mjs) | What both compute: the lint config, the parser wrapper that reads Oxlint's `oxlint-disable` comments as ESLint's (it rewrites each directive comment's `value` after parsing, so the text, lines and columns stay), the problems, the diff against the original file, and the output. TypeScript files use the project's `@typescript-eslint/parser` or the one `typescript-eslint` brings, with [Oxc](harness/dev.harnesspm/scripts/oxc-eslint-parser.mjs) as a syntax-only fallback. Functions take ESLint, the plugin and the parsers as arguments, so `src/harness.test.ts` runs them against the source. The scripts load the plugin from `../../../dist/`, so in this repository run `pnpm build` first. |
| [`harness/dev.harnesspm/scripts/project-config.mjs`](harness/dev.harnesspm/scripts/project-config.mjs) | The project's Tasty lint config for a file: the nearest `.oxlintrc.json`, `.oxlintrc.jsonc`, `oxlint.config.ts` or `oxlint.config.mts` (the names Oxlint finds), or `oxlint.config.js`, `.mjs` or `.cjs` (read through `--config`), that lists the plugin in `jsPlugins`, or ESLint flat config whose text names `@tastyle/eslint-plugin`. Both also accept a package of the `importSources` of `tasty.config.*` (but the `@tastyle` ones), as a design system re-exports the plugin: an ESLint config by a text test (loading a config loads every plugin it uses), a `jsPlugins` specifier by importing it and comparing it with the plugin or its `meta.name`. Without a config, `forFile()` returns `unused`, the nearest lint config it passed over, and `tasty-lint:check` names it. An Oxlint config becomes a flat config with only its Tasty part (rules, overrides, `settings.tasty`, `ignorePatterns`, `extends`), and both are read through ESLint's `calculateConfigForFile()`. `test/fixtures/harness/oxlint/` is an Oxlint project, and `pnpm test:linters` checks that `tasty-lint:check` reports what Oxlint and ESLint report there. |

## Code conventions

- TypeScript in strict mode; `consistent-type-imports` is enforced.
- Tests are `*.test.ts`, next to the code they test. Unused names start with `_`.
- A rule that reports what Tasty warns about takes the text from `src/tasty-warnings.ts`: [Reading styles as Tasty does](SPECIFICATION.md#reading-styles-as-tasty-does). A test asserts the whole text once.
- Every rule is created with `createRule()` and finds style objects through `TastyContext`.
- A lookup that has the same answer for every rule, such as one on the disk, goes in `FileFacts` in `src/context.ts`. Then one rule does it for all rules of the file. `src/context.facts.test.ts` checks that no path is read twice.
- The lists in `src/constants.ts` are written by hand, and `src/constants.round-trip.test.ts` compares them with Tasty. When Tasty gets a style, a unit, an at-rule key or an entry that takes styles, a test names what to add.
- The plugin supports ESLint 9 and later, and TypeScript 5.6 and later. CI runs the tests on the oldest version of each.
- Prettier: single quotes, semicolons, trailing commas, 80 columns.
- Node 22 or later; pnpm.
