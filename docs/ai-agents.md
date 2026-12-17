# Tasty Style Rules for AI Agents

The rules for correct `@tenphi/tasty` styles, one line each, linked to details. [The lint plugin](getting-started.md#eslint-plugin) checks most of them; this page is the source of truth.

For a whole job, read its task page too: [Components with parts](component-parts.md), [Interactive states](interactive-states.md), [Motion](motion.md), [Typography](typography.md). Read a lint rule's page only when it reports: its message says what to change.

Notation: ❌ wrong → ✅ right.

## 0. Read the project config first

- Color tokens (`#name`), custom properties (`$name`), `preset` and `recipe` names, state aliases (`@mobile`) and extra units are the project's, from its config. `tasty:config` lists them, and `tasty:config tokens` gives their values. Never invent a name: reuse one, or add it to the config.
- Built in without config: `#white`, `#black`, `#border`, `#outline`, `#current`, `#clear`, `$gap`, `$radius`, `$border-width`, `$outline-width`, `$transition`, `$sharp-radius`, `$bold-font-weight`, `$font-sans-fallback`, `$font-mono-fallback`, and `$icon-size` where a `preset` applies.

## 1. Where styles go

- A new component: `tasty({ as: 'div', styles })`. An ad-hoc class: `useStyles(styles)`. At build time: `tastyStatic('.card', styles)`.
- `tasty(X, { styles })` passes the merged `styles` prop to `X`, so `X` must take one: a `tasty()` component, or yours that passes `styles` to its root. Else: ❌ `tasty(AriaGroup, { styles })` drops them → ✅ `tasty({ as: AriaGroup, styles })`. [Make your component extendable](methodology.md#make-your-component-extendable)
- Wrap, don't style each instance: ❌ `<Box styles={{ padding: '2x' }} />` → ✅ `const Box = tasty({ styles: { padding: '2x' } })`.
- Style values are static. A condition is a state map plus `mods`: ❌ `fill: isOpen ? '#primary' : '#surface'` → ✅ `fill: { '': '#surface', open: '#primary' }` with `mods={{ open: isOpen }}`. A runtime value is a token in the `tokens` prop.
- No identifiers, calls, computed keys or templates in style values; spell out properties instead of spreading objects. An unavoidable spread gets `// eslint-disable-next-line tasty/no-style-spread -- reason`.

## 2. Property names

Keys are camelCase Tasty or CSS properties, never kebab-case. Prefer the Tasty property ([Style Properties](styles.md)):

- `fill`, not `backgroundColor`; `image`, not `backgroundImage`; `radius`, not `borderRadius`; `shadow`, not `boxShadow`; `font`, not `fontFamily`.
- `border`, `outline`, `padding`, `margin`, `inset`, `width`, `height` and `scrollbar`, not their longhands (`borderTop`, `outlineOffset`, `minWidth`, `top`, …).
- `flow`, not `flexDirection`, `flexWrap` or `gridAutoFlow`; `gridColumns` / `gridRows` / `gridAreas`, not `gridTemplate*`.
- `preset`, not `fontSize`, `lineHeight`, `fontWeight`, `letterSpacing`, `fontStyle` or `textTransform` ([Typography](typography.md)).
- `hide: true`, not `display: 'none'`; `textOverflow: 'ellipsis / 3'`, not `lineClamp`.
- The other way: `flexGrow` / `flexShrink` / `flexBasis`, not `flex`, which resets what you leave out.
- For layout that follows the writing direction, `blockSize`, `inlinePadding` and the other logical styles, with `start` / `end`. [Logical properties](styles.md#logical-properties)

## 3. Values

- Colors are tokens: ❌ `#f5f5f5`, `rgb(…)`, `oklch(…)`, `red`, `transparent`, `currentColor` → ✅ `#surface`, `#clear`, `#current`. CSS system colors (`CanvasText`) only for forced colors. [Color tokens](dsl.md#color-tokens--opacity)
- `#name` is `var(--name-color)`. The suffix is a decimal fraction of opacity: `#name.5` and `#name.50` are 50%, `#name.05` 5%. `#surface+#dark.04` is `#dark` at 4% over `#surface`, as one color, written without spaces. [Compound colors](dsl.md#compound-colors)
- `$name` is `var(--name)`: ❌ `var(--gap)` → ✅ `$gap`. Declare it as a `'$name'` key in the styles object, in the `tokens` prop or in the config. It is untyped: write a color as `#name`, and `$name-color` only for a raw custom property. [Custom properties](dsl.md#custom-property)
- Units: `x` (8px), `r` (6px radius), `cr` (10px card radius), `bw` (1px border), `ow` (3px outline), and the CSS units; no other. ❌ `padding: '16px'` → ✅ `'2x'`; ❌ `radius: '6px'` → ✅ `'1r'`. [Units](dsl.md#built-in-units)
- Math: ❌ `calc(100% - 2x)` → ✅ `(100% - 2x)`, with balanced parentheses.
- `true` is the design system's default, and only `border`, `radius`, `outline`, `shadow`, `padding`, `margin`, `gap`, `inset`, `width`, `height`, `color`, `fade`, `preset`, `font`, `scrollbar`, `scrollMargin`, `scrollPadding`, the logical styles and `hide` take it.
- Never `!important`. Write the exception as a state.
- Directions, not placeholder zeros: ❌ `padding: '0 0 2x 0'` → ✅ `'2x bottom'`; ❌ `border: '0 0 1bw 0'` renders no border → ✅ `'1bw bottom'`. A group that names directions takes one value: ❌ `'2x 4x top right'` → ✅ `'2x top, 4x right'`. [Directions](styles.md#padding)
- Value-only properties (`gap`, `opacity`, `zIndex`, `flexGrow`, …) take no color and no modifier; `fill`, `color`, `caretColor` and `accentColor` take one color. [Lists](styles.md#recommended-props)
- `transition` takes semantic names, and a duration only as a token or `0`: ❌ `'background-color 0.2s'` → ✅ `'fill'`. It and `preset` take names, never a `$name`. [Motion](motion.md)

## 4. State maps

A property's value can be `{ '': default, state: value, … }`. The last key that matches wins. [State keys](dsl.md#state-key-types)

- `hovered` is `[data-hovered]` (set by `mods` or React Aria), `size=small` is `[data-size="small"]`; `:hover`, `.active` and `[aria-expanded="true"]` are selectors. Join states with `&`, `|` (or `,`), `!` and `^` (XOR, 4 operands at most).
- `''` comes first (after `_`), and every map has `''` or `_`, except one that extends a parent's map (below). `_` is a floor that is never negated, for `@supports` and container queries.
- Maps are flat: ❌ `{ hovered: { pressed: x } }` → ✅ `{ 'hovered & pressed': x }`. A state key never sits at the top level of a styles object.
- Write `disabled`, `checked` and `hidden`, not `[disabled]`: Tasty sets them from the props.
- `@media(w < 768px)`, `@(layout, w >= 600px)`, `@supports(display: grid)`, `@root(schema=dark)`, `@parent(Group, >)`, `@starting` and aliases. No space before `(`. [Advanced states](dsl.md#advanced-states--prefix)
- A repeated condition gets a local alias: `'@wide': '@(w >= 640px)'` in `styles`. [Aliases](dsl.md#style-mapping)
- `:has()` and `:is()` nest at most two levels; prefer `@parent()`, `@own()` and modifiers.
- In `tasty(Parent, …)`, a map without `''` merges into the parent's states; one with `''` replaces them. `'@inherit'` keeps the parent's value, `null` removes a state, `false` blocks it. [Extending](dsl.md#extending-vs-replacing-state-maps)

## 5. Sub-elements and parts

- A capitalized key styles `[data-element="Name"]` and holds a style object: ❌ `'& .title'`, `'&:hover'` → ✅ a sub-element and a state map.
- `@own(…)` is a sub-element's own state, and only valid inside one. At the root, write the state itself (`:hover`).
- `$` sets how a sub-element's selector attaches: `'>'` for a direct child; `'&::before'` is the root's pseudo-element, `'@::before'` the sub-element's. [Selector affix](dsl.md#selector-affix-)
- A simple part (a label, an icon, a description) is a sub-element. A part with its own states and many styles (an input box, a button, an option), or one in a portal (a popover), is its own `tasty()` component, with a `<part>Styles` prop. [Components with parts](component-parts.md)

## 6. Special keys

`@keyframes`, `@property`, `@font-face`, `@counter-style` and `@function` are kebab-case, as in CSS. `recipe` is a string of configured recipe names: `recipe: 'card elevated'`. [Keyframes](dsl.md#keyframes), [Recipes](dsl.md#recipes)

## 7. `tastyStatic()`

The selector is a string literal and valid CSS. Values are strings, numbers, booleans, `null`, and objects and arrays of those: no variables, calls, spreads or `${}` templates. [Build-time extraction](tasty-static.md)
