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
- `no-unknown-state-alias` and `valid-state-definition` are errors in the recommended preset now, and `require-default-state` is a warning. List the states that your app defines in `states` of `tasty.config`.

**What is reported now**

- What Tasty 4 warns about, in the same words. In a value: unknown words, values and parts that a style doesn't take, an empty string, and a state that does nothing. Numbers are read too, such as `transition: 0.2`. Also a selector as a style key, such as `'&:hover'`, a `$` that Tasty can't read, and a name that a state alias or a recipe can't have.
- The state key `''` of Tasty 3. The command renames it, not the linter.
- Two colors in `fill`, as an error. The linter fixes most of them.
- A second color in `color` and in CSS properties such as `caretColor`, and wrong values of color tokens, such as `'#overlay': '#dark/50'`. Colors that Tasty 4 leaves out, such as `white+#dark.04`, are reported in every style.
- Styles in more places: `configure({ recipes, globalStyles })`, `computeStyles()`, `renderStyles()`, keyframes steps, objects with `satisfies Styles` or `as Styles`, and an argument with `as const`, such as `useStyles({ … } as const)`.
- What Tasty ignores: an object at a key such as `'@media(…)'` or `'@fontFace'`, a keyframes step as a CSS string, a property name such as `--size`, and a preset modifier without a slash, such as `'h1 strong'`.
- A media feature that CSS doesn't have, such as `'@media(dark)'`, also in a state alias.
- An unknown property with a state map, a token with a name that CSS can't read, such as `'$$name'`, and more invalid selectors in `tastyStatic()`.
- An invalid state in a JSX style prop, such as `<Box padding={{ _: '1x', 'hovered pressed': '2x' }} />`.
- A `tasty.config` that does not load or exports no object, as a warning.

**What gets better**

- `prefer-shorthand-property` no longer reports a style for one side or one limit alone, such as `paddingTop` or `maxWidth`, because it sets only that in Tasty 4. It reports `padding: '1x', paddingTop: '2x'`, which is `padding: '1x, 2x top'`.
- `prefer-longhand-property` is a warning, and leaves a `flex` alone that has all three parts or is a keyword, such as `none`.
- `no-unknown-state-alias` reports an alias only where it can see all of them: with `states` in the config, and not in styles that extend a component or have a spread.
- The values of a style that you list in `styles` are not checked, also when Tasty has a style of this name, because your own handler reads them.
- `no-nested-selector` writes `'&::before': { … }` as a sub-element.
- `--fix` no longer removes `!important` or writes `display: 'none'` as `hide: true`, because another style can win then. An editor offers both changes.
- Fixes no longer delete the spreads and comments of a state map, write a key twice, turn `$current-color` into `#current`, which is another color, or `var(--Gap)` into `$Gap`, which is `--gap`. They no longer write a color token where a style takes no color, such as `#a` for `padding: '$a-color'`.
- No more false reports:
  - for values: `true` in `align`, `justify`, `place`, their longhands, `rowGap`, `fontStyle` and one side such as `paddingTop`, `flexBasis: 'content'`, `preset: '2XL'`, `svgFill: 'url(#g) #purple'`, which Tasty 4 reads, `position: '-webkit-sticky'`, keywords, units and functions with capitals, and `/* … */` in a string or a URL.
  - for functions: `okhsl()` and `okhst()`, your own ones such as `--tint()`, and new ones of CSS such as `if()`, `inherit()`, `sibling-index()` and `shape()`.
  - for new CSS properties, such as `interestDelay` and `ruleInset`.
  - for `'@inherit'` in the states of `preset` and `transition`.
  - in `transition`: `color ($slow, 1s)`, `maxHeight`, `-webkit-mask`, and styles such as `svgFill` and `gridColumns`.
  - for tokens such as `$fill-transition`, tokens in `light-dark()`, those that only keyframes or `'@property'` define, and those that a component in the same file sets with `tokens`, `tokenProps` or an inline `style`.
  - for a map without a default in `hide`, next to a `recipe`, in `tastyStatic(base, { … } satisfies Styles)`, in a style that `variants` set too, and in a longhand or a logical style next to its shorthand.
  - for a variable as `recipe`, and for plain CSS in a variable named `*Styles`: inline styles of React, and styles for a library such as Emotion, MUI or Ant Design. The fixes rewrote them too.
  - for `@own()` in a prop such as `inputStyles` and in more shared styles, such as `const CELL = mergeStyles(…)`. They can go into a sub-element, where the fix changed the page.
- A mistake in a value is no longer reported twice, such as an unknown unit.
- For a state at the top level of styles, the message says where to put it. For `WebkitMask`, it says to write `-webkit-mask`.
- The link of a rule opens the page for your version of the plugin.
- Linting is faster. The search for `tasty.config` runs once for each file, not once for each rule. A constant with a long inline type, and an `index` that has `export *` from hundreds of files, no longer slow it down.
- The linter no longer hangs on code in which variables take turns (`a = b; b = c; c = a`), such as a generated parser.
- An editor sees an edit of a CommonJS `tasty.config`, and of each file that a config imports: also JSON, and also through an import on several lines, a re-export or another file.
- `extends` in `tasty.config` finds packages with Yarn Plug'n'Play, and those that a package linked by pnpm extends.
- A CommonJS config can load the plugin with `require('@tastyle/eslint-plugin').default`.
