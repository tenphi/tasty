# @tastyle/eslint-plugin — Specification

ESLint plugin for validating `tasty()`, `tastyStatic()`, `useStyles()`, `useGlobalStyles()`, and related APIs of Tasty.

---

## Table of Contents

- [Goals](#goals)
- [Detection Scope](#detection-scope)
- [Validation Config](#validation-config)
- [Rules](#rules)
- [Implementation Notes](#implementation-notes)

---

## Goals

1. Catch typos and invalid syntax in tasty style objects at lint time rather than at runtime.
2. Report each problem that Tasty warns about and that a linter can see in a literal, in the words of Tasty.
3. Enforce best practices from the tasty documentation.
4. Provide project-specific validation via a shared config file (`tasty.config.ts`).
5. Work with both runtime `tasty()` and build-time `tastyStatic()` APIs.

---

## Detection Scope

The plugin must detect style objects in the following locations:

### Function calls

| Call signature | Style object location |
|---|---|
| `tasty({ styles: { ... } })` | `styles` property of the options object |
| `tasty({ variants: { name: { ... } } })` | Each variant value object, as a partial override of `styles` |
| `tasty(Component, { styles: { ... } })` | `styles` property of the second argument |
| `tastyStatic({ ... })` | First argument (when object) |
| `tastyStatic(base, { ... })` | Second argument |
| `tastyStatic('selector', { ... })` | Second argument (selector mode) |
| `useStyles({ ... })`, `computeStyles({ ... })`, `renderStyles({ ... })` | First argument |
| `useGlobalStyles('selector', { ... })` | Second argument |
| `configure({ globalStyles: { selector: { ... } } })` | Each value object |
| `configure({ recipes: { name: { ... } } })` | Each value object, as a partial override: it is merged with other styles |
| `useKeyframes({ step: { ... } })`, `keyframes({ step: { ... } })`, `configure({ keyframes: { name: { step: { ... } } } })` | Each step, for the value rules. `'@keyframes'` in a styles object too |
| `mergeStyles({ ... }, { ... }, …)` | Every argument; the first is the base, later ones are partial overrides (state maps without `_` extend) |
| `helper({ ... }, { ... }, …)` | Same as `mergeStyles`, for a helper named in the linter's `settings.tasty.mergeFunctions` |

`settings.tasty.mergeFunctions` is a list of function names with `mergeStyles` semantics, for project helpers that wrap it. A call matches when its callee is an identifier bound to an import whose imported name is listed (from any module), to a default import, function or variable declared under a listed name, or to no declaration at all. A parameter of the same name shadows it; member calls are not matched. Anything but an array of strings is a configuration error. Every place that treats a `mergeStyles` call specially (style contexts, local state aliases, `no-runtime-styles-mutation`'s load-time values) treats a listed helper the same way.

### Import-aware detection

The plugin should verify that the call targets originate from `@tastyle/react`, `@tastyle/core`, `@tastyle/compiler/static` or `@tastyle/compiler/zero` (or a configured alias). This avoids false positives from unrelated functions named `tasty`. A file that imports from `@tenphi/tasty`, which is Tasty 3, is not checked, and one warning on stderr says so.

### Prop detection

Style values can appear as JSX props when a component exposes them via `styleProps`:

```jsx
const FlexibleBox = tasty({
  as: 'div',
  styles: { display: 'flex' },
  styleProps: ['gap', 'align', 'fill'],
});

// These are explicitly exposed — perfectly fine to use
<FlexibleBox gap="2x" align="center" fill="#surface" />
```

The plugin should validate style values in these JSX attribute positions:

| Pattern | Style object location |
|---|---|
| `<Component styles={{ ... }} />` | JSX `styles` attribute (full style object), except on a component of a library in `CSS_LIBRARY` |
| `<Component tabListStyles={{ ... }} />` | Any JSX attribute ending in `Styles` (full style object) |
| `<Component fill="#purple" padding="2x" />` | Individual style props (string values only) |

For individual style props, the plugin can validate the value syntax (color tokens, units, etc.) but needs to know which props are actually tasty style props. Two detection modes:

1. **Heuristic (implemented, no type info)** — validate JSX attributes on uppercase component/member tags whose names match a known Tasty/CSS style property or `config.styles`. Native HTML/SVG tags and singular React `style` props are excluded, as are tags whose root binding (following `const` aliases) is imported from a bare specifier outside `importSources` and `ownedSources` — `<FocusScope contain />` from `react-aria`. An entry in either list covers the paths below it (`@my/ds` covers `@my/ds/button`). Components declared in the file, `tasty()` wrappers, and relative or in-repo imports stay checked, except that a `tasty({ ... })` element declared in the file takes only its literal `styleProps`, Tasty's `BASE_STYLES`, `config.baseStyleProps` and `config.styles` as styles when it renders a DOM element (no `as`, or a tag name) or a component from such a package; its other props go to that element untouched and are skipped. Any other `as`, an `as` or spread on the JSX element, a wrapped component or options the plugin cannot read keep every matching prop checked. Matching non-style props on unrelated components can still need a rule suppression. With `settings.tasty.typeAwareJSX`, prop types decide, and the package check applies only to props the types leave unclassified.
2. **Type-aware (implemented, opt-in with `settings.tasty.typeAwareJSX`)** — the plugin's own TypeScript program checks whether a prop's declaration originates from tasty's `Styles` interface; a prop the component declares with its own type is not a style prop. Unresolved types keep the heuristic.

One rule reads native tags too: `tasty/no-raw-color-values` checks the literal color presentation attributes (`fill`, `stroke`, `color`, `stopColor`, `floodColor`, `lightingColor`, and their kebab-case spellings) of lowercase tags, outside `<clipPath>` and `<mask>`, with the same color checks as style values.

Implemented value checks share discovery across static literals, templates,
TypeScript wrappers, state maps, conditional/logical branches, and nested
sub-elements in shared styles and JSX `styles`/`*Styles` props. Dynamic bindings,
calls, spreads, and interpolated templates are not evaluated. Token existence
checks keep the existing configured/file-local declaration rules. Quoted strings
and URLs are opaque to raw-color, token, and unit scanning. Function names such as
`$$double(...)` are excluded from token existence checks while their arguments
are checked.

Automatic `var()`/`calc()` rewrites and semantic transition advice use a narrower
JSX gate: a local `const` factory result (`tasty` or a configured options factory)
or a component imported from a Tasty `importSources` module. Shadowed bindings
are excluded.

### Styles types and names

An object outside a Tasty call is a style object when the code next to it says so. The plugin reads this from the syntax tree, by the name `Styles`, without a type checker:

| Pattern | Detection |
|---|---|
| `const s: Styles = { ... }` | Variable with a `Styles` type annotation, whatever its name |
| `const m: Record<K, Styles> = { a: { ... } }` | Values of a map of styles (also `{ [k: string]: Styles }`); the map itself is not a style object |
| `obj satisfies Styles`, `obj as Styles` | The object, wherever it stands |
| `const styles = { ... }`, `const cardStyles = { ... }` | Variable without a type, named `styles` or `*Styles`, that the file does not use as plain CSS: in a prop such as `style`, `contentStyle`, `css` or `sx`, in `Object.assign(element.style, …)`, or in a library such as Emotion or MUI (`CSS_LIBRARY` in `src/constants.ts`) |

A type wins over the name: `const styles: Record<string, CSSProperties>` is not a style object, and nor is `const styles = { ... } satisfies CSSProperties`. An object that only a type checker could tell is styles is not found, such as an argument for a `styles: Styles` parameter, the return value of a function or an item of `Styles[]`.

Only [type-aware JSX props](README.md#type-aware-jsx-props) use types. They come from the plugin's own TypeScript program, not from the parser services of ESLint, so they work in Oxlint too.

---

## Validation Config

The plugin reads the names a project defines from its `tasty.config.*` files. The `tastyle` commands read the same files with the same code.

### Config type

```typescript
interface TastyValidationConfig {
  /**
   * Extend another config file or an npm package's config.
   * - Relative path: resolved relative to this config file.
   * - Package name: the `tasty.config.*` at the root of the package found in
   *   `node_modules`, or the config file a subpath names
   *   (`@my-org/ui/lint/tasty.config`, extension optional, or a directory).
   * The extended config is merged first, then this config's values override.
   * @example '../tasty.config.ts'
   * @example '@my-org/design-tokens'
   */
  extends?: string;

  /**
   * The `@tastyle/eslint-plugin` versions this config needs, as a semver
   * range. Every config in the `extends` chain may declare one; linting fails
   * when the installed plugin does not satisfy them all. Prereleases count, so
   * a snapshot of the next release satisfies a range of the current one.
   * @example '>=4.1.0'
   */
  requires?: string;

  /**
   * Valid token names for validation and autocomplete.
   * Use # prefix for colors, $ prefix for custom properties.
   * Set to `false` to disable token validation entirely.
   * @example ['#primary', '#danger', '$spacing', '$gap']
   */
  tokens?: false | string[];

  /**
   * Valid custom unit names (in addition to built-in units: x, r, cr, bw, ow, sf).
   * Set to `false` to disable unit validation entirely.
   * @example ['cols']
   */
  units?: false | string[];

  /**
   * Valid custom function names (in addition to built-in CSS functions).
   * Set to `false` to disable function validation entirely.
   * @example ['okhsl', 'double']
   */
  functions?: false | string[];

  /**
   * Valid predefined state alias names (must start with @).
   * @example ['@mobile', '@tablet', '@dark']
   */
  states?: string[];

  /**
   * Valid preset names for the `preset` style property.
   * @example ['h1', 'h2', 'h3', 't1', 't2', 't3', 'tag']
   */
  presets?: string[];

  /**
   * Valid recipe names for the `recipe` style property.
   * @example ['card', 'elevated', 'reset', 'input']
   */
  recipes?: string[];

  /**
   * Styles that configure({ handlers }) adds or replaces. Their names are
   * known, and what goes into their values isn't checked.
   * @example ['myGradient', 'customLayout', 'brandBorder']
   */
  styles?: string[];

  /**
   * Style props that configure({ baseStyleProps }) promotes: every
   * tasty({ ... }) element takes them as styles, on top of its own styleProps
   * and Tasty's BASE_STYLES.
   * @example ['radius', 'shadow']
   */
  baseStyleProps?: string[];

  /**
   * Import sources to recognize as tasty imports.
   * Added to '@tastyle/react', '@tastyle/core', '@tastyle/compiler/static' and
   * '@tastyle/compiler/zero'.
   * @example ['@my-org/design-system']
   */
  importSources?: string[];

  /**
   * Functions from `importSources` that take styles, keyed by exported name.
   * @example { defineComponent: { argument: 1, kind: 'options' } }
   */
  styleFunctions?: Record<string, StyleFunctionConfig>;

  /**
   * Import sources whose components this project can edit. Rules that would send
   * the author to a base component's own definition stay quiet over a base from
   * anywhere else. Same-file declarations and relative, absolute, `~`, `#` and
   * `@/` imports are owned without being listed; `*` matches any run of
   * characters.
   * @example ['@my-org/*']
   */
  ownedSources?: string[];

  /**
   * Design-system components consumers should customize through their props
   * instead of restyling, read by `tasty/no-protected-restyle`. Entries from an
   * extended config come first; `false` drops them.
   */
  protectedComponents?: false | ProtectedComponentConfig[];

  /** Read by the Tasty VS Code extension, which shares the file; ignored here. */
  presetDescriptions?: Record<string, string>;
  stateDescriptions?: Record<string, string>;

  /** The modules that call `configure()`. Read by the `tastyle` commands; ignored here. */
  setup?: string | string[];
}

interface StyleFunctionConfig {
  /** Zero-based argument index, or every argument. */
  argument: number | 'all';
  /** A style object, or options with `styles` and `variants`. */
  kind: 'styles' | 'options';
  /** The styles override existing ones. Defaults to false. */
  partial?: boolean;
}

interface ProtectedComponentConfig {
  /** Package the components are imported from; `*` matches any run of characters. */
  source: string;
  /**
   * Exported names to protect. Defaults to every export. A name with a dot is a
   * member path (`Button.Split`, `Menu.*`).
   */
  include?: string[];
  /** Exported names or member paths to leave open, such as `*Icon` or `Button.Group`. */
  exclude?: string[];
  /**
   * Style props that place or size the root and stay allowed. `'position'` and
   * `'dimension'` stand for Tasty's `POSITION_STYLES` and `DIMENSION_STYLES`;
   * anything else is a property name. Defaults to none.
   */
  allowedStyleProps?: string[];
  /**
   * Style props each `*Styles` prop may set, keyed by the prop name, in the
   * same vocabulary as `allowedStyleProps`: `{ popoverStyles: ['dimension'] }`.
   * A `*Styles` prop without a key here is always reported. Defaults to none.
   */
  allowedInnerStyleProps?: Record<string, string[]>;
}
```

### Config resolution

1. Take the `tasty.config.*` of every folder from the linted file's up to the nearest one with a `package.json`. In one folder, the first of `.ts`, `.js`, `.mjs` and `.json` counts.
2. Under them, as a base, goes the `tasty.config.*` that `@tastyle/core` ships, with Tasty's built-in tokens.
3. Each file merges the config it `extends` first, and that config the one it extends:
   - **Relative path** (starts with `.` or `/`): resolved relative to the current config file's directory.
   - **Package name** (anything else): the package is looked up in `node_modules` from the config's directory upward. A bare name uses the `tasty.config.*` at the package root; a subpath (`@my-org/ui/lint/tasty.config`) names a file inside the package, with or without its extension, or a directory holding a `tasty.config.*`.
4. Merge from the base to the nearest file. Lists are joined, `false` replaces a list, and `styleFunctions` are merged by name.

`units` and `functions` are always checked, against the built-in names and the listed ones. `tokens`, `states`, `presets` and `recipes` are checked only when their list has names, which `tokens` always has when Tasty is installed.

### Config contract

Problems in a config file are reported rather than dropped:

- **`requires` not met** — the run fails with `tasty: <file> requires @tastyle/eslint-plugin <range>, but <version> is installed.` A `requires` that is not a valid semver range fails the same way.
- **Unknown keys** — a warning on stderr, once per config file, lists the keys the plugin does not read, such as a typo or a key from a newer plugin. They are ignored.
- **Known keys of the wrong shape** — a list key that is not a list of strings (or `false`, where that turns a check off), or a `styleFunctions` that is not an object, is a warning and ignored, rather than read character by character or as an empty list. When `tokens`, `states` or a similar key is an object keyed by name, the warnings say the file looks like Tasty's runtime config.
- **`extends` resolving to nothing** — a non-string value, a package that cannot be resolved, a package without a `tasty.config.*` at its root, or a package subpath that names no config is a warning, and the `extends` is ignored. So is a chain that leads back to a config already in it. A relative or absolute path that is not a file fails the run.
- **A config that is not an object** — a warning, and the file is ignored.
- **A module that does not load**, such as one with a missing import — a warning with the reason, and the file is ignored. An object literal after `export default` is still read when it uses no other names. A `.json` file with a syntax error fails the run.

Warnings go to `console.warn` with an `[@tastyle/eslint-plugin]` prefix, since neither linter has a channel for problems that belong to no linted file. A failed load is cached against the mtimes of the files it read, like a successful one, so the next file does not reload the chain to fail again.

### Config reloading

An edit of a config applies the next time a file is linted, also in an editor, without a restart. So does a new or a removed config. There is one exception: when a package in `extends` is installed or gets its config later, save the config that extends it.

The plugin searches for the config files once for each linted file, and all rules share the result. It caches the merged config with the mtime of every file it read: the configs, the ones they extend, and the files these import by a relative path, directly or not. It loads them again when one of these changes.

---

## Rules

Every rule has its own page in [`docs/rules/`](docs/rules/): what it checks, why, examples, options and the presets that enable it. The presets themselves are in [`src/configs.ts`](src/configs.ts). A new rule needs a page; `src/rule-docs.test.ts` checks that every rule has one and that this index links it.

### Properties

| Rule | Checks |
| --- | --- |
| [`tasty/known-property`](docs/rules/known-property.md) | Unknown style property names |
| [`tasty/no-nested-selector`](docs/rules/no-nested-selector.md) | Selectors as style keys; use sub-elements and state maps |
| [`tasty/prefer-element-selector`](docs/rules/prefer-element-selector.md) | Element names instead of exact `data-element` attributes in `$` selectors |
| [`tasty/prefer-shorthand-property`](docs/rules/prefer-shorthand-property.md) | Tasty shorthands instead of native CSS longhands |
| [`tasty/prefer-longhand-property`](docs/rules/prefer-longhand-property.md) | `flex` with parts left out instead of its longhands |
| [`tasty/prefer-hide`](docs/rules/prefer-hide.md) | `hide: true` instead of `display: 'none'` |

### Values

| Rule | Checks |
| --- | --- |
| [`tasty/valid-value`](docs/rules/valid-value.md) | Values Tasty cannot read |
| [`tasty/valid-color-token`](docs/rules/valid-color-token.md) | Color token syntax and existence |
| [`tasty/valid-custom-unit`](docs/rules/valid-custom-unit.md) | Unknown units |
| [`tasty/valid-custom-property`](docs/rules/valid-custom-property.md) | `$name` syntax and existence |
| [`tasty/valid-preset`](docs/rules/valid-preset.md) | Unknown preset names and modifiers, and modifiers without a slash |
| [`tasty/valid-recipe`](docs/rules/valid-recipe.md) | Unknown recipe names, and recipes where Tasty can't apply them |
| [`tasty/valid-transition`](docs/rules/valid-transition.md) | Transitions that CSS cannot read, and unknown names |
| [`tasty/valid-boolean-property`](docs/rules/valid-boolean-property.md) | `true` on properties without a default |
| [`tasty/valid-directional-modifier`](docs/rules/valid-directional-modifier.md) | Directions a property does not take, and too many values per group |
| [`tasty/valid-radius-shape`](docs/rules/valid-radius-shape.md) | Unknown `radius` shapes |
| [`tasty/no-important`](docs/rules/no-important.md) | `!important` |
| [`tasty/no-raw-color-values`](docs/rules/no-raw-color-values.md) | Raw hex, color functions and named colors, in styles and SVG color attributes |
| [`tasty/no-raw-transition-duration`](docs/rules/no-raw-transition-duration.md) | Hardcoded `transition` durations |
| [`tasty/no-raw-motion-duration`](docs/rules/no-raw-motion-duration.md) | Hardcoded animation and duration values (opt-in) |
| [`tasty/consistent-token-usage`](docs/rules/consistent-token-usage.md) | Raw pixel lengths |
| [`tasty/prefer-auto-calc`](docs/rules/prefer-auto-calc.md) | `calc(...)` instead of auto-calc `(...)` |
| [`tasty/prefer-custom-property-syntax`](docs/rules/prefer-custom-property-syntax.md) | `var()`, `$x-color`, `transparent` and `currentColor` instead of tokens |
| [`tasty/prefer-fill-mix`](docs/rules/prefer-fill-mix.md) | A `fill` or `backgroundColor` of two colors instead of a compound color or `color-mix()` |
| [`tasty/prefer-directional-shorthand`](docs/rules/prefer-directional-shorthand.md) | Four-value boxes that set one side |

### States

| Rule | Checks |
| --- | --- |
| [`tasty/valid-state-key`](docs/rules/valid-state-key.md) | State keys that Tasty can't read, and unknown pseudo-classes and media features |
| [`tasty/no-unknown-state-alias`](docs/rules/no-unknown-state-alias.md) | `@name` aliases that nothing defines |
| [`tasty/valid-state-definition`](docs/rules/valid-state-definition.md) | The names and values of state aliases, in `configure({ states })` and in styles |
| [`tasty/require-default-state`](docs/rules/require-default-state.md) | State maps without the default state `_` or the fallback floor `__` |
| [`tasty/valid-default-state-order`](docs/rules/valid-default-state-order.md) | Misplaced `_` or `__`, and a `__` that never shows |
| [`tasty/prefer-state-negation`](docs/rules/prefer-state-negation.md) | Top-level `:not()` instead of `!` |
| [`tasty/prefer-local-state-alias`](docs/rules/prefer-local-state-alias.md) | A constant used only in the state keys of one styles object, instead of a local alias |
| [`tasty/no-own-at-root`](docs/rules/no-own-at-root.md) | `@own()` in root styles |

### Structure

| Rule | Checks |
| --- | --- |
| [`tasty/valid-styles-structure`](docs/rules/valid-styles-structure.md) | The shape of a styles object, its at-rule keys, keyframes steps and `@property` names |
| [`tasty/valid-sub-element`](docs/rules/valid-sub-element.md) | Sub-element names, values and `$` selectors |
| [`tasty/no-nested-state-map`](docs/rules/no-nested-state-map.md) | State maps inside state maps |
| [`tasty/no-state-in-selector`](docs/rules/no-state-in-selector.md) | Conditions in sub-element `$` selectors |
| [`tasty/no-ignored-pseudo-element-state`](docs/rules/no-ignored-pseudo-element-state.md) | States Tasty ignores on a pseudo-element |

### Component props and composition

| Rule | Checks |
| --- | --- |
| [`tasty/no-style-prop`](docs/rules/no-style-prop.md) | React's `style` on Tasty components and in `tasty()`'s options |
| [`tasty/no-classname-prop`](docs/rules/no-classname-prop.md) | `className` on Tasty components and in `tasty()`'s options |
| [`tasty/no-styles-prop`](docs/rules/no-styles-prop.md) | Instance `styles` on Tasty components |
| [`tasty/no-protected-restyle`](docs/rules/no-protected-restyle.md) | Restyling a design system's protected components |
| [`tasty/no-runtime-styles-mutation`](docs/rules/no-runtime-styles-mutation.md) | Style values computed at render time |
| [`tasty/no-style-spread`](docs/rules/no-style-spread.md) | Spreads in style objects; `mergeStyles` for composition |

### tastyStatic

| Rule | Checks |
| --- | --- |
| [`tasty/static-no-dynamic-values`](docs/rules/static-no-dynamic-values.md) | Dynamic values in `tastyStatic()` |
| [`tasty/static-valid-selector`](docs/rules/static-valid-selector.md) | Invalid `tastyStatic()` selectors |

ESLint's `no-dupe-keys` reports duplicate keys in a state map.

---

## Implementation Notes

### Project Setup

- **Package name:** `@tastyle/eslint-plugin`
- **ESLint version:** ESLint 9 or later.
- **Language:** TypeScript
- **Test framework:** Vitest (consistent with tasty ecosystem)
- **Parser:** Use `@typescript-eslint/parser` for TypeScript/JSX support. The plugin itself should work with both JS and TS files.

### Presets

The plugin exports two presets, `recommended` and `strict`, from [`src/configs.ts`](src/configs.ts). `strict` is `recommended` plus `valid-custom-property`. `recommended` has every rule that reports what Tasty warns about. Each rule's page names the presets that enable it.

### AST Detection Strategy

`TastyContext` in [`src/context.ts`](src/context.ts) finds the style objects, so every rule sees the same ones:

1. It tracks the imports from Tasty and from `importSources`.
2. An argument of a tracked function that [Function calls](#function-calls) lists is a style object. So is an object that [its type or name](#styles-types-and-names) declares to be styles.
3. Inside it, a capitalized key holds a sub-element, and an object under a style property is a state map.
4. JSX style props are matched by name, or by type with `typeAwareJSX`.

Rules ask it:

- `getStyleContext(node)`: the kind of style object, or `null`. It says if the call is `tastyStatic()` (`isStaticCall`), takes a selector (`isSelectorMode`) or extends a component (`isExtending`, `baseComponent`).
- `isStyleObject(node)`, `isStateMap(node, property)`, `isInsideSubElement(node)`: what an object literal is.
- `isTastyCall(node)`, `isMergeStylesCall(node)`: which function a call runs.
- `isTastyJSXComponent(node, name)`, `checksJSXPropValue(attribute)`: if a JSX tag is a Tasty component, and if a prop of it is a style.

### Reading styles as Tasty does

The plugin runs Tasty's own code on the styles it sees, so lint and Tasty read a style the same way and say the same about it.

`src/tasty-source.ts` is the only file that imports Tasty's source. The build compiles it into the plugin, so it works with any version of `@tastyle/core`, or without it. The loader of `tasty.config.*` (`packages/tastyle/bin/config-files.mjs`) comes from there too.

There are two layers:

1. **What Tasty says** (`src/tasty-warnings.ts`). It gives a value to the style handlers, or a key to the readers of states and selectors, and collects the warnings. A rule reports these texts as they are. For a value, `valueWarnings()` also says which rule reports each warning, so that no two of them do.
2. **What only lint knows** (`src/parsers/` and the rules). Tasty passes on to CSS what it doesn't know, and it can't compare a name with a list. So the plugin checks tokens, units, functions, presets, recipes and aliases against the config, and pseudo-classes and property names against CSS.

A new warning of a style handler needs no change here: `valid-value` reports it. A new kind of check in Tasty needs a function in `src/tasty-warnings.ts` and a rule that calls it.

The plugin can't run the functions of the config. So a value that calls one gets no report about its parts.

`src/parsers/parity.test.ts` compares the plugin with Tasty on the same styles.

#### Value Parser (`src/parsers/value-parser.ts`)

Splits a value with Tasty's `scan()` and gives each token a type, for the rules that look for a token of one kind: raw colors, units, functions, durations. It reports a quote or a parenthesis without its pair, and unknown functions.

#### State Key Parser (`src/parsers/state-key-parser.ts`)

Splits a key with Tasty's `tokenizeStateKey()`. It reports what Tasty can't read, or else the names in the key that CSS doesn't have: pseudo-classes, media types and the features of queries. It also lists the aliases in the key, for `no-unknown-state-alias`.

### Testing Strategy

Each rule should have tests covering:
1. Valid cases (should not report).
2. Invalid cases (should report with correct message and location).
3. Edge cases (dynamic values, spread operators, computed keys — should be skipped gracefully).
4. Config-dependent behavior (with and without relevant config fields).
5. Both `tasty()` and `tastyStatic()` contexts.
