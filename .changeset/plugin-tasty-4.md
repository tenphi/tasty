---
'@tastyle/eslint-plugin': major
---

The plugin is `@tastyle/eslint-plugin` now, `@tenphi/eslint-plugin-tasty` before. It checks Tasty 4, the `@tastyle` packages. For Tasty 3, stay on the old package.

- Rules are still called `tasty/<rule>`. Replace the package name in your ESLint or Oxlint config, and in `trust` in `harnesspm.json`. Where the config gives the plugin no name (an Oxlint `jsPlugins` entry without `name`, or an `.eslintrc`), the linter makes one from the package: rules called `@tenphi/tasty/<rule>` are `@tastyle/<rule>` now.
- Styles are found through imports from `@tastyle/react`, `@tastyle/core` and `@tastyle/compiler/static`.
- `extends` in `tasty.config` now follows a package that pnpm links to the packages it extends itself, and packages are found in Yarn PnP projects. Lint can report more or fewer names after it.
