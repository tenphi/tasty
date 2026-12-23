---
'@tenphi/eslint-plugin-tasty': major
---

The plugin checks Tasty 4, the `@tastyle` packages. For `@tenphi/tasty` 3, stay on version 1 of the plugin.

- Styles are found through imports from `@tastyle/react`, `@tastyle/core` and `@tastyle/compiler/static`.
- `extends` in `tasty.config` now follows a package that pnpm links to the packages it extends itself, and packages are found in Yarn PnP projects. Lint can report more or fewer names after it.
