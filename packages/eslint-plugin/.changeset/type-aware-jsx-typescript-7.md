---
'@tenphi/eslint-plugin-tasty': minor
---

`settings.tasty.typeAwareJSX` works with TypeScript 7.1 and later, which runs its compiler in a separate process and keeps the program out of the linter's memory. typescript-eslint needs TypeScript 6.0 or earlier as `typescript`, so with ESLint, install TypeScript 7 under another name and set `typeAwareJSX: { typescript: 'typescript-7' }`. Under Oxlint on Linux, TypeScript 7 needs Oxlint 1.98 or later.
