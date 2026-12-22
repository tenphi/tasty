# Linting Tasty styles

## After you change styles

- Lint the changed files and fix every `tasty/*` problem.
- `tasty-lint:check <files>` runs only the Tasty rules.
- Read a rule's page only when it reports: its message says what to change.

## Exceptions

- Disable a rule for one line only: `// eslint-disable-next-line tasty/<rule> -- <reason>`. Oxlint also takes `oxlint-disable-next-line`.
