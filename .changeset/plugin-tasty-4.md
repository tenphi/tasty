---
'@tastyle/eslint-plugin': major
---

The plugin is `@tastyle/eslint-plugin` now, `@tenphi/eslint-plugin-tasty` before. It checks Tasty 4, the `@tastyle` packages. For Tasty 3, stay on the old package.

- Rules are still called `tasty/<rule>`. Replace the package name in your ESLint or Oxlint config, and in `trust` in `harnesspm.json`. Where the config gives the plugin no name (an Oxlint `jsPlugins` entry without `name`), the linter makes one from the package: rules called `@tenphi/tasty/<rule>` are `@tastyle/<rule>` now.
- Rename the imports together with the plugin. A file that imports from `@tenphi/tasty` is not checked, and the plugin says so once.
- `requires` in `tasty.config` is a range of `@tastyle/eslint-plugin` versions, which start at 4.0.0. Change a range such as `^1.20.0`: linting fails with it.
- It needs ESLint 9 or later, or Oxlint.
- Styles are found through imports from `@tastyle/react`, `@tastyle/core`, `@tastyle/compiler/static` and `@tastyle/compiler/zero`.
- The styles in `configure({ recipes, globalStyles })`, `computeStyles()` and `renderStyles()` are checked too, so lint can report more. So are keyframes steps and objects with `satisfies Styles` or `as Styles`. The tokens that a `configure()` call declares are known in its file.
- Every rule reads `_` as the default state of a state map and `__` as the fallback floor. `valid-state-key` reports the `''` of Tasty 3 as an error, without a fix: `npx tastyle migrate` renames both keys, in all your styles at once. It also reports a `__` that is combined with other states, such as `__ & hovered`.
- `prefer-fill-mix` is an error in both presets, because `fill` takes one color in Tasty 4. `eslint --fix` turns two colors into one that looks the same: `'#surface #dark.04'` and `'#dark 4%, #surface'` become `'#surface+#dark.04'`. It reports without a fix what has no such color: a second color without an opacity, three colors, two colors around a slash. It does not find all of them, such as two colors in a constant or in a template with `${…}`: [its page](https://github.com/tenphi/tasty/blob/main/packages/eslint-plugin/docs/rules/prefer-fill-mix.md#not-checked) says what to search for.
- The fix of `valid-default-state-order` no longer deletes the spreads and the comments of a state map. A key after a spread is not reported, because the spread can have that key already.
- `valid-styles-structure` reports every object at an `@` key that Tasty ignores, such as `'@fontFace': { … }` or `'@media(w < 600px)': { … }`. It no longer rewrites the at-rule keys of Tasty 2. It also reports what Tasty 4 ignores in `@keyframes` and `@property`, in `configure({ keyframes, properties })` and in `useKeyframes()`: a step written as a CSS string, and a property name other than `$name` or `#name`.
- `prefer-shorthand-property` has no fix when the shorthand is in the same object: `{ backgroundColor: '#a', fill: '#b' }` became two `fill` keys, and another color. It has none for `backgroundColor` next to `background` either. For `fontFamily: 'inherit'` it names `font`, which takes such keywords in Tasty 4, and no longer `preset`.
- `require-default-state` no longer reports `hide`, or a map in the `styles` of a component whose `variants` set the same style.
- `no-own-at-root` also fixes `@own()` with several states: `'@own(hovered, focused)'` becomes `'hovered, focused'`. It reports without a fix when the map has that key already, because the fix would change which state wins.
- `tasty.config` no longer reads `funcs`, the old name of `functions`. Rename the list.
- A CommonJS config can load the plugin with `require()`.
- In the exported type `ResolvedConfig`, `ownedSources`, `baseStyleProps`, `styleFunctions` and `protectedComponents` are always present, and `funcs` is gone.
- `extends` in `tasty.config` now follows a package that pnpm links to the packages it extends itself, and packages are found in Yarn PnP projects. Lint can report more or fewer names after it.
- A `/* … */` in a string or a URL is not reported as a comment, because Tasty 4 keeps it.
- `tasty/valid-custom-unit` no longer reports a preset that starts with a digit, such as `preset: '2XL'`. Tasty 4 finds it.
- `tasty/valid-preset` and `tasty/valid-transition` take keywords in any case, as Tasty does.
- `prefer-custom-property-syntax` leaves `$current-color` alone, and `valid-custom-property` knows it. The fix made it `#current`, which is the `currentcolor` keyword: another color in an element with a style such as `color: '#current.4'`.
