# @tenphi/eslint-plugin-tasty

ESLint plugin for validating `tasty()`, `tastyStatic()`, `useStyles()`, `useGlobalStyles()`, and related APIs from `@tenphi/tasty`.

Catch typos, invalid syntax, and enforce best practices in your tasty style objects at lint time.

**Targets `@tenphi/tasty` v3.8+.** v1 of this plugin validates the v3 style DSL: kebab-case at-rule keys (`@property`, `@font-face`, `@counter-style`, `@function`), `$$name(...)` CSS-function calls, and one value per directional group. The v2 at-rule spellings are reported with an auto-fix, so `eslint --fix` handles most of the upgrade. For tasty v2, pin `@tenphi/eslint-plugin-tasty@^0.11`.

## Installation

```bash
pnpm add -D @tenphi/eslint-plugin-tasty
```

## Usage

### ESLint Flat Config (ESLint 9+)

```js
// eslint.config.js
import tasty from '@tenphi/eslint-plugin-tasty';

export default [
  tasty.configs.recommended,
  // your other configs...
];
```

For stricter checks:

```js
import tasty from '@tenphi/eslint-plugin-tasty';

export default [
  tasty.configs.strict,
];
```

### Manual Rule Configuration

```js
import tasty from '@tenphi/eslint-plugin-tasty';

export default [
  {
    plugins: { tasty },
    rules: {
      'tasty/known-property': 'warn',
      'tasty/valid-value': 'error',
      'tasty/valid-color-token': 'error',
      // ...
    },
  },
];
```

### oxlint

Use oxlint's [JavaScript plugins](https://oxc.rs/docs/guide/usage/linter/js-plugins)
to load the same plugin and rule maps. JavaScript plugin support is experimental;
the integration tests run against oxlint 1.83.0.

```ts
// oxlint.config.ts
import { defineConfig } from 'oxlint';
import { recommended } from '@tenphi/eslint-plugin-tasty';

export default defineConfig({
  jsPlugins: [{ name: 'tasty', specifier: '@tenphi/eslint-plugin-tasty' }],
  rules: recommended,
});
```

Run `oxlint --config oxlint.config.ts src`. Both linters read `tasty.config.*`
relative to the file being linted, including custom function signatures below.

## Project Configuration

Create a `tasty.config.ts` (or `.js`, `.json`) at your project root to configure validation:

```ts
// tasty.config.ts
export default {
  tokens: ['#primary', '#danger', '#surface', '$spacing', '$gap'],
  units: ['cols'],
  functions: ['double', 'okhsl'],
  states: ['@mobile', '@tablet', '@dark'],
  presets: ['h1', 'h2', 'h3', 't1', 't2', 't3'],
  recipes: ['card', 'elevated', 'reset'],
  styles: ['glaze'],
  baseStyleProps: ['radius'],
  importSources: ['@my-org/design-system'],
  ownedSources: ['@my-org/*'],
};
```

Every list defaults to "don't check": omit `tokens` and token existence is not
validated, set `tokens: false` to disable the check even though a parent config
sets it. `importSources` matters when you re-export `tasty()` from your own
module — the plugin only recognizes `tasty({ styles })` when the call comes from a
tracked import, so a local barrel needs listing here.

`ownedSources` answers a different question: which base components you can edit.
When a rule's advice is "change the component you are extending", it stays quiet
over a base imported from someone else's package. Components declared in the same
file and relative, absolute, `~`, `#` or `@/` imports count as yours already —
list a scope here only for a design system you publish from your own monorepo
(`*` matches any run of characters). An entry also covers its package's subpaths,
so `@my-org/ui` owns `@my-org/ui/button`.

`baseStyleProps` repeats what your `configure({ baseStyleProps })` call promotes:
style props every `tasty({ ... })` element takes without listing them in its
`styleProps`. The plugin reads it to tell a style prop from one the element passes
on (see [Value validation in JSX](#value-validation-in-jsx)).

A design system can also list the components consumers should customize through
their props instead of restyling, in `protectedComponents`; consumers inherit the
list through `extends`. See [`tasty/no-protected-restyle`](docs/rules/no-protected-restyle.md).

> `functions` was called `funcs` before v1. The old spelling is still read as a
> deprecated alias.

### Versioning a shared config

A config that relies on newer plugin features can say so with `requires`, a
semver range of `@tenphi/eslint-plugin-tasty` versions:

```ts
// tasty.config.ts of a design system that consumers extend
export default {
  requires: '>=1.13.0',
  protectedComponents: [{ source: '@my-org/ui', exclude: ['Button.Group'] }],
};
```

Every config in the `extends` chain may declare one, and linting fails when the
installed plugin does not satisfy them all, naming the config, the range and the
installed version. A consumer that lags behind its design system finds out on
the first lint run instead of getting silently different results.

The plugin also warns, on stderr and once per config file, about keys it does not
read (a typo, or a key from a newer plugin), about known keys of the wrong shape
(`states: '@mobile'` instead of a list), and about an `extends` that names
nothing usable: a non-string value, a package that cannot be resolved, a package
without a `tasty.config.*`, or a chain that leads back to itself. A package
`extends` can also name a file inside the package, such as
`@my-org/ui/lint/tasty.config`. `presetDescriptions` and `stateDescriptions`,
which the Tasty VS Code extension reads from the same file, and `setup`, which
Tasty's harness tools read from it, are accepted.

### Custom style functions

Design systems can wrap Tasty with their own component factories and style
helpers. Register their named exports in `styleFunctions` and list their modules
in `importSources`:

```ts
// tasty.config.ts
import type { TastyValidationConfig } from '@tenphi/eslint-plugin-tasty';

export default {
  importSources: ['@my-org/styling'],
  styleFunctions: {
    defineComponent: { argument: 1, kind: 'options' },
    resolveComponentStyles: { argument: 1, kind: 'styles' },
    applyOverrides: { argument: 'all', kind: 'styles', partial: true },
  },
} satisfies TastyValidationConfig;
```

```ts
import { defineComponent as component, resolveComponentStyles, applyOverrides } from '@my-org/styling';

component('Card', {
  styles: { padding: '1x', Label: { color: '#text' } },
  variants: { compact: { padding: '0.5x' } },
});
resolveComponentStyles('Card', { padding: '1x' });
applyOverrides(base, { fill: { hovered: '#active' } });
```

| Option | Meaning |
| --- | --- |
| `argument` | Zero-based argument index, or `'all'` to inspect every argument. |
| `kind: 'styles'` | The argument itself is a Tasty style object. |
| `kind: 'options'` | The argument contains `styles` and/or `variants`; each variant is a style object. Other options are ignored. |
| `partial` | Defaults to `false`. Set to `true` for helpers that merge partial overrides into existing styles. Allows state maps without a default and disables shorthand fixes that could overwrite a base style. Variants remain independent definitions, like `tasty(Base, options)`. |

Signatures are keyed by the **exported name**, so named import aliases work.
Default imports, namespace calls, local functions, and imports from unlisted
modules are not matched through this configuration. A local binding that shadows
an imported helper is ignored. Only inline object literals are inspected, including
TypeScript `as` and `satisfies` wrappers; arguments are not evaluated or followed
through variable references. Existing `Styles` variable detection still applies.
For a fixed argument index, calls with a preceding spread argument are skipped
because its length could move the object to a different parameter.

Sub-elements inherit their containing style context. Built-in Tasty signatures
take precedence and cannot be redefined. `mergeStyles` is built in: its first
object argument is a base style object and each later one is a partial override. Config inheritance merges `styleFunctions`
by name, with the nearest config replacing the entire signature for that name.
The `functions` setting above continues to describe functions inside style values;
`styleFunctions` describes JavaScript calls. `StyleFunctionConfig` is also exported
for typing shared signatures.

### Project merge helpers

A project helper that wraps `mergeStyles`, often imported from a relative path,
can get the same checks. List it in `mergeFunctions` in the **linter config**
(ESLint or Oxlint `settings`), not `tasty.config.*`:

```js
settings: {
  tasty: {
    mergeFunctions: ['mergeStyleLayers'],
  },
},
```

```tsx
import { mergeStyleLayers } from '../../utils/styles';

mergeStyleLayers(styles, inputStyles ? { Input: inputStyles } : null);
```

Each object argument of a listed helper is then linted like a `mergeStyles`
argument: the first is the base, later ones are partial overrides, including
objects behind a conditional or held in a render-scope variable. A helper matches
by its imported name, from any module (so named import aliases work), or by the
name it is declared or default-imported under in the file. A parameter of the
same name shadows it, and member calls such as `utils.mergeStyleLayers(...)` are
not matched.

## Rules

Every rule has a page in [`docs/rules/`](docs/rules/) with examples and options. The pages ship in the package.

### Recommended

| Rule | Severity | Description |
|------|----------|-------------|
| [`tasty/known-property`](docs/rules/known-property.md) | warn | Unknown style property names (checked against the full MDN/W3C CSS property set) |
| [`tasty/valid-value`](docs/rules/valid-value.md) | error | Malformed style values (unbalanced parens, !important) |
| [`tasty/valid-color-token`](docs/rules/valid-color-token.md) | error | Invalid color token syntax or unknown tokens |
| [`tasty/valid-custom-unit`](docs/rules/valid-custom-unit.md) | error | Unknown custom units |
| [`tasty/valid-boolean-property`](docs/rules/valid-boolean-property.md) | error | `true` on properties that don't support it, in a state map as well as on a direct value. Includes `fill`, which tasty documents as taking `true` but currently renders as `background-color: true` |
| [`tasty/valid-state-key`](docs/rules/valid-state-key.md) | error | Invalid state key syntax in style mappings (including misuse of the `_` fallback floor) |
| [`tasty/valid-styles-structure`](docs/rules/valid-styles-structure.md) | error | Invalid styles object structure, and the v2 at-rule key spellings (auto-fixable) |
| [`tasty/no-nested-state-map`](docs/rules/no-nested-state-map.md) | error | Nested state maps (not supported) |
| [`tasty/no-important`](docs/rules/no-important.md) | error | `!important` usage (breaks tasty specificity) |
| [`tasty/valid-sub-element`](docs/rules/valid-sub-element.md) | error | Invalid sub-element names, values or `$` selector targets |
| [`tasty/valid-directional-modifier`](docs/rules/valid-directional-modifier.md) | error | Directional modifiers on wrong properties, and more than one value in a group that names directions. Physical properties take `top`/`right`/`bottom`/`left`, logical ones `start`/`end`, and mixing the two is reported in either direction |
| [`tasty/valid-radius-shape`](docs/rules/valid-radius-shape.md) | error | Unknown radius shape keywords |
| [`tasty/valid-preset`](docs/rules/valid-preset.md) | error | Unknown preset names |
| [`tasty/valid-recipe`](docs/rules/valid-recipe.md) | error | Unknown recipe names |
| [`tasty/valid-transition`](docs/rules/valid-transition.md) | warn | Unknown transition names, and camelCase CSS names that Tasty would emit as no property (`gridTemplateColumns` → `grid-template-columns`) |
| [`tasty/no-nested-selector`](docs/rules/no-nested-selector.md) | warn | `&`-prefixed nested selectors (use sub-elements) |
| [`tasty/no-state-in-selector`](docs/rules/no-state-in-selector.md) | warn | Pseudo-class and attribute conditions in sub-element `$` selectors; put conditions in property state maps |
| [`tasty/prefer-element-selector`](docs/rules/prefer-element-selector.md) | warn | Prefer element names such as `Primary > Search` over exact `data-element` attributes in sub-element `$` selectors (safely autofixable) |
| [`tasty/static-no-dynamic-values`](docs/rules/static-no-dynamic-values.md) | error | Dynamic values in `tastyStatic()` |
| [`tasty/static-valid-selector`](docs/rules/static-valid-selector.md) | error | Invalid selector in `tastyStatic(selector, ...)` |
| [`tasty/require-default-state`](docs/rules/require-default-state.md) | error | Missing default (`''`) or fallback floor (`_`) key in state mappings (skipped for extending calls and maps that spread another) |
| [`tasty/no-own-at-root`](docs/rules/no-own-at-root.md) | warn | `@own()` used at root level where it is redundant (not in shared style constants, which may be spread into a sub-element) |
| [`tasty/no-ignored-pseudo-element-state`](docs/rules/no-ignored-pseudo-element-state.md) | error | States Tasty ignores on a pseudo-element, such as `@own([open])` on `$: 'a::before'`: attributes, modifiers, classes, and tree-structural pseudo-classes |
| [`tasty/valid-default-state-order`](docs/rules/valid-default-state-order.md) | warn | Misplaced default (`''`) or redundant `''` when only `_` is present |
| [`tasty/prefer-shorthand-property`](docs/rules/prefer-shorthand-property.md) | warn | Use Tasty shorthand instead of native CSS properties (`backgroundColor` → `fill`, `paddingBlock` → `blockPadding`, etc.). Report-only warnings explain how to override one part through a token, with concrete min/max dimension examples. Extension warnings point at the base component and are skipped over bases you cannot edit (see `ownedSources`) |
| [`tasty/no-raw-color-values`](docs/rules/no-raw-color-values.md) | warn | Raw hex/rgb/`okhsl`/`okhst`/`oklch`/named colors instead of `#color` tokens, in styles and SVG `fill` / `stroke` attributes |
| [`tasty/no-raw-transition-duration`](docs/rules/no-raw-transition-duration.md) | warn | Hardcoded `transition` duration (`fill 0.2s`) in Tasty styles or a local `tasty()` component's `transition` prop. Suggests a configured duration token or the implicit per-name timing; zero and delays are left alone |
| [`tasty/no-runtime-styles-mutation`](docs/rules/no-runtime-styles-mutation.md) | warn | Render-time JavaScript in Tasty style values (props, state, hook results, parameters, local bindings, calls, computed keys); use states and tokens instead. A style object no function encloses is built once at load and not checked; inside a function, module-scope constants, imports, `undefined` and static `mergeStyles(...)` calls are fixed at load and allowed |
| [`tasty/no-style-spread`](docs/rules/no-style-spread.md) | warn | Object or array spreads inside runtime Tasty styles; recommends `mergeStyles` for multiple root spreads; intentional spreads need a per-line suppression and reason |
| [`tasty/no-style-prop`](docs/rules/no-style-prop.md) | warn | `style` on recognized Tasty components and in `tasty()`'s options; use token references and the `tokens` prop. The `elements` option covers every component or element, so it can replace React's `style` restriction; `values: 'static'` reports only static styles. Tasty syntax in `style` is always reported |
| [`tasty/no-classname-prop`](docs/rules/no-classname-prop.md) | warn | `className` on recognized Tasty components and in `tasty()`'s options; keep styling in Tasty or use `data-element` for sub-elements |
| [`tasty/no-styles-prop`](docs/rules/no-styles-prop.md) | warn | Instance `styles` on recognized Tasty components; use `tokens`, `mods`, exposed props/variants, or `tasty(Component, { styles })`. A component may pass on a `styles` or `*Styles` prop it received |
| [`tasty/no-protected-restyle`](docs/rules/no-protected-restyle.md) | warn | Restyling a design system's `protectedComponents`: instance `styles` and `*Styles`, appearance style props, and `tasty()` wrappers that restyle them, followed through aliases, wrappers and relative re-exports. `usages: 'wrappers'` reports only the wrappers. Inactive without the config |
| [`tasty/consistent-token-usage`](docs/rules/consistent-token-usage.md) | warn | Nonzero raw pixel lengths, including compounds, expressions and numeric inputs to enhanced length handlers. The `pixels: 'replaceable'` option reports only lengths with an exact unit, such as `8px` → `1x` |
| [`tasty/prefer-auto-calc`](docs/rules/prefer-auto-calc.md) | warn | `calc(...)` instead of Tasty auto-calc `(...)` |
| [`tasty/prefer-state-negation`](docs/rules/prefer-state-negation.md) | warn | Top-level `:not(...)` in state keys instead of the `!` prefix (autofixable; nested CSS selectors stay intact) |
| [`tasty/prefer-local-state-alias`](docs/rules/prefer-local-state-alias.md) | warn | A string constant used only in the state keys of one styles object (`[MOVING]: …`) instead of a local state alias (`'@moving': '…'` in the styles). Shared and exported constants are left alone |
| [`tasty/prefer-custom-property-syntax`](docs/rules/prefer-custom-property-syntax.md) | warn | `var(--prop)` / `$x-color` / `transparent` / `currentColor` instead of `$prop` / `#color` / `#clear` / `#current` |
| [`tasty/prefer-hide`](docs/rules/prefer-hide.md) | warn | `display: 'none'` instead of `hide: true` |
| [`tasty/prefer-fill-mix`](docs/rules/prefer-fill-mix.md) | warn | Deprecated two-color `fill`, space-separated (`'#surface #dark.04'`) or comma-mixed (`'#dark 4%, #surface'`), instead of a compound color (`'#surface+#dark.04'`) or `color-mix()`, autofixed when the result is the same color; mix parts weighted by their opacity (`'#dark.04, #surface'`). Needs `@tenphi/tasty` 3.15, and 3.16 for compound colors |
| [`tasty/prefer-directional-shorthand`](docs/rules/prefer-directional-shorthand.md) | warn | 4-value `margin`/`padding`/`inset`/`radius`/`fade`/`border` with placeholder positions instead of directional form |
| [`tasty/prefer-longhand-property`](docs/rules/prefer-longhand-property.md) | error | Lossy `flex` shorthand instead of `flexGrow` / `flexShrink` / `flexBasis` |

### Strict (includes all recommended rules)

| Rule | Severity | Description |
|------|----------|-------------|
| [`tasty/valid-custom-property`](docs/rules/valid-custom-property.md) | warn | Unknown `$name` custom properties |
| [`tasty/valid-state-definition`](docs/rules/valid-state-definition.md) | warn | Invalid state definition values in `configure()` or `tasty.config` |
| [`tasty/no-unknown-state-alias`](docs/rules/no-unknown-state-alias.md) | warn | Unknown `@name` state aliases |

### Structural selectors and state maps

`tasty/valid-sub-element` reports selectors such as
`Level1: { $: '&:is(h1)', preset: 'h1' }` as errors: `&:is(h1)` selects the
component root. Use a root `preset` state map to style a root heading, or
`$: 'h1'` to select descendant headings. Root pseudo-elements such as
`&::before` remain supported. See the [sub-element rule guide](docs/rules/valid-sub-element.md)
for both alternatives.

Keep a sub-element's `$` selector focused on the element's identity and position.
`tasty/no-state-in-selector` warns on conditions such as `img:not([width])`,
`button[disabled]`, and `>@:hover`. Express those conditions in property state
maps, using `@own(...)` for the sub-element's own state. Root states stay outside
`@own(...)`.

Tags, combinators, classes, IDs, exact `[data-element="Name"]` identities, and
pseudo-elements remain valid structural selectors. When a `$` item ends in a
pseudo-element, conditions on the element it belongs to stay in `$`
(`a[rel="next"]::before`, `dialog[open]::backdrop`) because Tasty applies
`@own(...)` to the pseudo-element itself; pseudo-classes after it
(`@::part(label):hover`) are still reported and move to `@own(:hover)`.
`tasty/no-ignored-pseudo-element-state` reports the `@own(...)` states that
Tasty ignores on such a sub-element, such as `@own([rel="next"])` or
`@own(:last-child)`. `:is()` and `:where()` may
group structural selectors, but conditions inside them still produce a warning:
`:where(picture)` is accepted, while `:where(img:not([width]))` is reported.
The rule does not autofix because moving a condition can change its scope and
the behavior of other properties. See the [rule guide](docs/rules/no-state-in-selector.md)
for examples and migration advice.

### Static values and intentional spreads

The recommended rules flag JavaScript-computed style values, including
identifiers, conditionals, function calls, computed keys, and template
interpolation. Use a Tasty state map with `mods` for discrete states, or a token
for a value that changes per instance. Literal CSS strings, token references,
and state maps are accepted.

Spreads in runtime style objects get a separate warning because they hide which
properties are defined and can make overrides hard to review. If a spread is
necessary, suppress just that line and explain why:

```js
const Card = tasty({
  styles: {
    // eslint-disable-next-line tasty/no-style-spread -- generated defaults are shared by all cards
    ...sharedStyles,
    fill: { '': '#surface', active: '#primary' },
  },
});
```

When a root style object contains two or more spreads, the rule reports one
composition warning at the first spread and recommends `mergeStyles`:

```ts
import { mergeStyles, type Styles } from '@tenphi/tasty';

// Warning: shallow composition can discard sub-element properties and states.
const finalStyles: Styles = { ...outerStyles, ...styles };

// Use Tasty's merge semantics, in the same override order.
const mergedStyles: Styles = mergeStyles(outerStyles, styles);
```

For example, spreading `Label: { fill: '#accent' }` over
`Label: { padding: '2x', fill: '#surface' }` loses `padding`; `mergeStyles`
preserves it. Its object arguments are linted like any other style object. State maps without a default key extend inherited entries, while
maps with a `''` default deliberately replace them. This is a behavioral choice,
so the rule provides no automatic rewrite. If shallow replacement is intentional,
suppress the warning at the first spread with a reason. Single spreads and spreads
inside state maps, sub-elements or arrays retain the ordinary spread warning.

`tastyStatic()` still rejects spreads and dynamic expressions as errors because
its build-time extractor cannot evaluate them. An ESLint suppression does not
make a spread valid there. To make warnings fail CI until addressed or explicitly
suppressed, run ESLint with `--max-warnings=0`.

### Optional motion duration rule

Enable [`tasty/no-raw-motion-duration`](docs/rules/no-raw-motion-duration.md) as a warning if your design system uses
tokens for animation timing and explicit CSS durations:

```js
import tasty from '@tenphi/eslint-plugin-tasty';

export default [
  tasty.configs.recommended,
  { rules: { 'tasty/no-raw-motion-duration': 'warn' } },
];
```

It checks `animation`, `animationDuration`, and `transitionDuration` in Tasty
style objects and JSX style props. It suggests configured `$…duration` tokens when
available. It never suggests removing a duration, since these properties do not
inherit Tasty's implicit transition timing. Zero, delays, and values based on
tokens are left alone. Lengths and widths remain covered by the separate
`consistent-token-usage` rule; valid custom units such as `x` and `bw` are fine.

### Animation and transition shorthands

Use Tasty's semantic `transition` value when defining a complete transition,
and the native CSS `animation` shorthand when defining a complete animation.
Tasty already supports both: `transition` uses semantic names and duration
tokens, while `animation` accepts tokens and tracks local keyframes. No
additional animation style handler is needed. Keep longhands such as
`transitionDuration`, `animationDuration`, and `animationTimeline` when changing
one part of an existing effect in a state or component extension.

`prefer-shorthand-property` deliberately leaves these motion longhands alone.
Replacing one with a shorthand can reset the other parts of the effect, including
an animation's timeline and range. The duration rules above still encourage
tokens wherever a duration is written.

## Intentional exceptions

The advisory rules describe preferred Tasty patterns. Third-party integrations
may require `style` or `className`, and edge cases may require instance `styles`.
One-off colors, exact pixel alignment, custom motion timing, generated runtime
styles, longhand overrides, and conditional selectors can also be intentional.
Their warnings explain both the preferred alternative and the local ignore path.

For an exception, use an explicit, rule-specific ESLint disable comment with a
reason immediately before the reported line:

```tsx
const floating = (
  // eslint-disable-next-line tasty/no-style-prop -- positioning library supplies these inline styles
  <Box style={positioningStyles} />
);
```

The comment acknowledges that usage; other rules on the same line and later
usages still report. In multiline JSX, target the line containing the reported
attribute or spread property. JSX child comments can use
`{/* eslint-disable-next-line tasty/no-classname-prop -- library requires this class */}`
immediately above the affected element when the attribute is on that next line.
Oxlint reads these comments too, and its own `oxlint-disable-next-line` form.

If `react/forbid-component-props` or `react/forbid-dom-props` also forbids
`style`, a `style` exception has to name both rules, and the React part hides
every other prop that rule forbids on the line. Set `tasty/no-style-prop`'s
`elements` option and remove `style` from the React rules, so one precise rule
handles it; see [replacing React's `style` restriction](docs/rules/no-style-prop.md#replacing-reacts-style-restriction).

Suppression uses ESLint's normal directives. The plugin does not enforce comment
reasons or infer exceptions automatically. A warning severity alone does not mean
the value is valid: checks for unknown names, malformed syntax, state order, and
static-extraction constraints still describe correctness issues. Verify those
against the runtime, configuration, or extractor before suppressing them.

## Component prop guidance

Both presets warn about three escape-hatch props on recognized Tasty components:

- `style`: define token references in the component's styles and provide dynamic values through `tokens`.
- `className`: keep styling in Tasty. For sub-element targeting, use `data-element="Name"` and the matching capitalized key in the parent's styles.
- `styles`: use `tokens` for dynamic values, `mods` for state changes, exposed style props or variants for supported customization, or a reusable `tasty(Component, { styles })` wrapper for structural overrides.

Warnings cover every explicit value shape, including variables, calls, conditional
expressions and null, plus visible keys in inline JSX object spreads. Replacing
these props requires choosing the component's token/state/extension contract, so
these rules provide guidance without automatic fixes.

Recognition uses local `const` Tasty/configured-options factory results, their
`const` aliases/sub-elements, and components imported from `importSources`.
Exports of relative modules (`import { Panel } from './styled'`) count when they
resolve to one of these, through re-exports too; following them needs the
`typescript` package. Add your design-system package to `importSources` to enable checks
on components imported from it. Native elements, unrelated components, shadowed bindings, and mutable
aliases are excluded. Opaque spread bindings are not evaluated. Third-party
styling integrations and edge-case instance overrides need an explicit local
ignore with a reason, as described above.

A design system can go further and protect its components from restyling: see
[`tasty/no-protected-restyle`](docs/rules/no-protected-restyle.md), which reads
`protectedComponents` from `tasty.config.*`.

## Value validation in JSX

Value rules also check consumer style props such as `<Box fill="red" gap="17px" />`.
This covers color and custom-property tokens, units, value syntax, booleans,
directional modifiers, radius shapes, presets, recipes, and motion durations.
Checks read string attributes, expression literals, static templates, state maps,
and visible branches of conditionals and logical expressions. They also traverse
nested sub-elements in shared styles and JSX `styles` / `*Styles` props, including
TypeScript `as`, `satisfies`, and non-null wrappers.

Individual props are detected by name: a known Tasty or CSS property, or an entry
in `config.styles`, on an uppercase component or member tag (`<UI.Box>`). This is
a heuristic, so an unrelated component with a matching non-style prop can need a
rule suppression. Native HTML/SVG attributes and React's singular `style` prop
are excluded. Bindings, calls, spreads, and interpolated templates are not evaluated.
By default, these checks do not require TypeScript type services.

A `tasty({ ... })` element declared in the same file is read more closely. It
takes only its own `styleProps`, Tasty's base style props (`display`, `font`,
`preset`, `hide`, `whiteSpace`, `opacity`, `transition`), the config's
`baseStyleProps` and `styles`, and passes every other prop on untouched. So when it
renders a DOM element (no `as`, or a tag name) or a component from another package,
only those props are checked:

```tsx
import { Popover } from 'react-aria-components';

const PopoverElement = tasty({ as: Popover, styles: { fill: '#popover' } });

<PopoverElement maxHeight={280} />; // ✅ React Aria's own prop, in pixels
```

When the plugin cannot tell (an `as` from your own code or an import source, which
may take style props itself, an `as` or a spread on the JSX element,
`tasty(Component, { ... })`, options with a spread, or a `styleProps` that is not a
literal list), every matching prop is still checked.

A component imported from another package is skipped: a bare specifier that is
not listed in `importSources` or `ownedSources`, where an entry also covers the
paths below it (`@my/ds` covers `@my/ds/button`). Its props are its own, so
`<FocusScope contain />` from `react-aria` is not read as a style. Components
declared in the file, `tasty()` wrappers, and relative or in-repo imports (`./`,
`~/`, `#`, `@/`) are still checked, since they may be Tasty components. With
`typeAwareJSX` on, prop types decide, and the package rule applies only where
they cannot (`any`, unresolved types).

<a id="experimental-type-aware-jsx-props"></a>

### Type-aware JSX props

Opt into type analysis to distinguish semantic component props from style props.
Install TypeScript 5.6–6.x, or 7.1 or later, as a dev dependency, then add the
same setting to either ESLint or Oxlint:

```js
settings: {
  tasty: {
    typeAwareJSX: true,
    // Or: typeAwareJSX: { project: './tsconfig.json' },
  },
},
```

`true` finds the nearest `tsconfig.json` above the linted file. An explicit
`project` path resolves relative to the linter's working directory. Use the
project that includes your source files, rather than a solution config that
only references other projects. The setting belongs in the **linter config**,
not `tasty.config.*`. Set it to `false` or omit it to keep the existing behavior.

TypeScript 7 runs its compiler in a separate process, which keeps the program
out of the linter's memory. It reads a referenced project from its sources, as
editors do, rather than from its emitted declarations. typescript-eslint needs
TypeScript 6.0 or earlier as `typescript`, so with ESLint, install TypeScript 7
under another name and point `typescript` at it. The name resolves from the
linter's working directory:

```js
// package.json: "typescript-7": "npm:typescript@^7.1.0"
typeAwareJSX: { typescript: 'typescript-7' },
```

Under Oxlint on Linux, TypeScript 7 needs Oxlint 1.98 or later. Earlier versions
reserve about 6 GB of memory per thread while linting, and Linux refuses to start
the compiler process from them.

The resolver uses JSX's contextual prop type and follows property declarations:

- Props inherited or picked from Tasty's `Styles` remain validated, including
  indexed aliases such as `Styles['gap']` and explicit `StyleValue` types.
- Declared component props such as `position: 'before' | 'after'` or
  `marker: ReactNode` are excluded from JSX value checks.
- Missing components, unresolved types, `any`, generics, index signatures,
  excluded files, and broad primitive types retain the existing name heuristic.
  If a union combines a style declaration and a semantic declaration, the style
  check takes precedence.

For example, `<TabDropIndicator position="after" />` no longer needs an ignore
when its prop is declared as `'before' | 'after'`. `<Box position="after" />`
still reports an error when `Box` inherits Tasty's positioning props. Style
objects continue to be checked regardless of this setting.

This is declaration-based classification, not a proof of what a component does
at runtime. A manually narrowed style prop must retain its Tasty type origin,
for example `position?: Styles['position']`, to avoid being treated as semantic.
Custom style wrappers that erase that origin need further work. Unresolved Tasty
types leave all checks on; the project must load Tasty's declarations through
its imports. Invalid project configuration or missing TypeScript produces an
error the first time a JSX prop value would be reported, since only then are
types needed.

The resolver creates its **own TypeScript program** inside the JS plugin. It
works with Oxlint without `--type-aware` and does not access Oxlint's Go checker
or ESLint parser services. TypeScript loads only when enabled, and only for a
JSX prop value that would be reported: types decide whether to keep the report,
so a file whose values are valid never builds the program. Value rules share
the program and per-file classification; at most three projects are retained
per process. Current lint-buffer text is used, and changes to loaded source
files or compiler configs invalidate the cache: the linted file's at once, other
files' within a second. Newly linted files are discovered;
restart the linter after dependency installation or changes to otherwise
unreferenced files. Other unsaved editor buffers are read from disk.

Expect compiler startup time and memory costs, especially on a large project,
the first time a value needs types. The implementation compares loaded files'
timestamps at most once a second, and the linted file's on every lint.
Changing the active unsaved buffer rebuilds the program while reusing unchanged
parsed files. Opaque values such as bindings and calls do not trigger analysis.
Both presets leave it off, so turn it on in your own config.

Local validation against UI Kit's `TabButton.tsx` and `Item.stories.tsx` removed
the two ordering-prop and eight content-prop collisions. Oxlint reported their
ten ignore directives as unused while retaining the same eighteen other style
diagnostics. A fresh process checking these two files with three value rules
took about 0.82 seconds without analysis and 6.55 seconds with it on the test
machine (TypeScript 5.9.3, Oxlint 1.83.0). Reusing parsed files reduced switching
changed lint buffers from about 4.0 seconds to 0.35 seconds in a separate local
test retaining the full 1,386-file compiler graph. Cold CLI startup still creates
and binds that graph. These are local measurements, not a whole-project benchmark
or a performance guarantee.

Automatic `var()` / `calc()` rewrites and Tasty semantic transition advice need
additional component evidence: a local `const` created by an imported `tasty()` or
configured options factory, or a component imported from a Tasty `importSources`
module. Shadowed bindings do not carry that evidence.

`consistent-token-usage` reports every nonzero pixel length, including `17px`,
`padding="8px 17px"`, `width="calc(100% - 17px)"`, and `gap={17}`. Numeric values
are checked only for enhanced handlers that convert them to pixels; unitless
properties such as `opacity` and `zIndex` are unaffected. Known equivalents still
have suggestions (`8px` → `1x`, radius `6px` → `1r`, border `1px` → `1bw`). These
assume the conventional scale defaults; review them against your design system.
Font size, line height and letter spacing are on the type scale, so they get no
`x` suggestion.
Other pixels are report-only. With the `pixels: 'replaceable'` option, they are
not reported, and only lengths with an exact unit are. Zero, token definitions,
quoted CSS text, and URLs are allowed. Quotes and URLs are also excluded from token and raw-color checks.
Range-based fixes are withheld when JavaScript escapes or JSX entities make
source offsets differ from the decoded value.

## Logical styles

Tasty 3.8 added one enhanced handler per logical axis/category pair, which the plugin
validates alongside the physical properties:

| Category | Block axis | Inline axis |
|---|---|---|
| Size | `blockSize` | `inlineSize` |
| Padding | `blockPadding` | `inlinePadding` |
| Margin | `blockMargin` | `inlineMargin` |
| Inset | `blockInset` | `inlineInset` |
| Scroll margin | `blockScrollMargin` | `inlineScrollMargin` |
| Scroll padding | `blockScrollPadding` | `inlineScrollPadding` |
| Border | `blockBorder` | `inlineBorder` |

```js
tasty({
  styles: {
    direction: 'rtl',
    inlinePadding: '1x start, 2x end',
    inlineBorder: '1bw solid #accent start',
    blockInset: '0 end',
  },
});
```

These take `start`/`end` modifiers (never physical sides), accept `true` for their
category default, and follow the same one-value-per-directional-group rule as their
physical counterparts.

### Migrating off the native CSS spellings

Tasty 3.8 stopped reading `paddingBlock`, `paddingInline`, `insetBlock`, `insetInline`,
`marginBlock`, `marginInline` and the scroll variants in its physical handlers. They stay
valid keys as ordinary CSS, so nothing breaks — but `prefer-shorthand-property` reports
each one with an **auto-fix** onto the enhanced style, so `eslint --fix` migrates a
codebase in one pass:

```diff
- paddingBlock: '1x 2x'
+ blockPadding: '1x 2x'
- insetInline: '0'
+ inlineInset: '0'
```

These are pure key renames: both keys emit the same declaration, which the test suite
asserts against the installed tasty rather than by hand.

Three groups are reported **without** a fix, because the rewrite is not equivalent — apply
them by hand:

| Native CSS | Suggested | Why no auto-fix |
|---|---|---|
| `paddingBlockStart`, `insetInlineEnd`, … | `blockPadding: '... start'` | The axis handler resets the edge you do not name, so the rewrite zeroes the opposite edge |
| `borderBlock`, `borderInlineColor`, … | `blockBorder` | Fills in the style and colour defaults `border-block` never had (`border-block: 1bw` renders nothing) |
| `minBlockSize`, `maxInlineSize`, … | `blockSize: 'min ...'` | Also emits `block-size` and `max-block-size` |

**Requires `@tenphi/tasty` >= 3.8.** The plugin never imports tasty, so it cannot adapt to
your installed version — and on 3.7 and below `blockPadding` is not a style tasty knows
(an unhandled camelCase key renders through to `block-padding`, which the browser drops).
The peer range floor is 3.8.0 for that reason.

## AI agents

The package ships an agent harness for [harnesspm](https://www.npmjs.com/package/@harnesspm/cli), as plugin `tasty-lint`. In a project that uses harnesspm, agents get:

- a short always-on rule: lint the files you change and fix every `tasty/*` problem;
- the rule pages of the installed version, in the docs index;
- `npx -y @harnesspm/cli run tasty-lint:check <files> [--strict] [--json]`, which runs only the `tasty/*` rules and prints each problem with its rule's page. It also notes a file named on the command line that imports nothing from `@tenphi/tasty` or a configured `importSources` module, since the rules may have found no styles in it;
- a Claude Code hook that lints each file the agent edits, when it imports Tasty or a configured `importSources` module, and hands the new problems back to the agent.

The tool and the hook run only in projects that trust the package, in `harnesspm.json`:

```json
{ "trust": { "@tenphi/eslint-plugin-tasty": true } }
```

Both run the `tasty/*` rules as the project's own lint does, so they report the same problems:

- **Config.** Each file gets the levels and options of the `tasty/*` rules, and `settings.tasty`, from the nearest config above it that loads the plugin: `.oxlintrc.json`, `.oxlintrc.jsonc`, `oxlint.config.ts`, `oxlint.config.mts`, an `oxlint.config.js`, `.mjs` or `.cjs` (which Oxlint reads through `--config`), or an ESLint flat config. A config loads the plugin when it names `@tenphi/eslint-plugin-tasty`, or a package in the `importSources` of `tasty.config.*` that re-exports the plugin, as a design system does when its site cannot import the plugin by name (`import tasty from '@acme/kit/eslint-plugin'`, or `jsPlugins: [{ name: 'tasty', specifier: '@acme/kit/eslint-plugin' }]`). Overrides and ignored files apply. Without such a config, they run the recommended preset (`--strict`: the strict one), and `tasty-lint:check` names any lint config it found that it could not tell loads the plugin. With a config, `--strict` adds the strict preset's rules that the config does not set.
- **Comments.** `eslint-disable` comments apply, and Oxlint's `oxlint-disable` ones unless the config is ESLint's.
- **`typeAwareJSX`.** `tasty-lint:check` uses it with TypeScript 5.6–6.x, or 7.1 or later. The hook skips it, since building the TypeScript program takes seconds on every edit, and reads JSX props by their names.
- **Not covered.** Other plugins' rules do not run. A config the project's lint script names with `--config` is found only under one of the names above. A package that re-exports the plugin is recognized only when `importSources` lists a module of it; list one if it is not there.

They need `eslint`, even in a project that lints with Oxlint. It is a peer dependency, which npm and pnpm install and Yarn does not. Without it, `tasty-lint:check` says what to install, and the hook tells the agent, once per session, that it did not lint the edit and why.

For TypeScript files, the tools use `@typescript-eslint/parser` (including the copy installed by `typescript-eslint`) if it loads, and otherwise use the plugin's optional Oxc parser. Oxc parses TypeScript syntax without the compiler, including in TypeScript 7 projects. If the Oxc dependency is unavailable on your Node version or platform, use a compatible project parser or lint JavaScript style modules such as `.js` and `.mjs`.

## License

MIT
