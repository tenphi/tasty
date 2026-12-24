---
'@tastyle/eslint-plugin': major
---

The plugin is `@tastyle/eslint-plugin` now, and checks Tasty 4, the `@tastyle` packages. For Tasty 3, stay on `@tenphi/eslint-plugin-tasty`.

**To upgrade, follow the [migration guide of Tasty 4](https://github.com/tenphi/tasty/blob/main/packages/tastyle/docs/migration-v4.md).** `npx tastyle migrate` changes your linter config and `tasty.config`.

**You need** ESLint 9 or later, or Oxlint, and Node.js 22.

**What to change**

- Rename the plugin and the imports of Tasty together. A file that imports from `@tenphi/tasty` is not checked.
- Rules are still called `tasty/<rule>`. In an Oxlint config that lists the plugin as a plain string, `@tenphi/tasty/<rule>` is `@tastyle/<rule>` now.
- In `tasty.config`, `requires` is a range of the new versions, such as `'>=4.0.0'`, and `funcs` is `functions`.

**What is reported now**

- The state key `''` of Tasty 3. The command renames it, not the linter.
- Two colors in `fill`, as an error with a fix for most of them.
- Styles in more places: `configure({ recipes, globalStyles })`, `computeStyles()`, `renderStyles()`, keyframes steps, and objects with `satisfies Styles` or `as Styles`.
- What Tasty ignores: a state at the top level of styles, an unknown `@` key, a keyframes step as a CSS string, a property name such as `--size`, and a modifier without a slash, such as `'h1 strong'`.
- An unknown property with a state map, and more invalid selectors in `tastyStatic()`.
- A `tasty.config` that does not load or exports no object, as a warning.

**What gets better**

- Fixes no longer delete the spreads and comments of a state map, write `fill` twice, or turn `$current-color` into `#current`, which is another color.
- No more false reports for a map without a default in `hide` or in a style that `variants` set too, `preset: '2XL'`, a variable as `recipe`, `maxHeight` in `transition`, and keywords with capitals.
- `extends` in `tasty.config` finds packages with Yarn Plug'n'Play, and those that a package linked by pnpm extends.
- A CommonJS config can load the plugin with `require()`.
