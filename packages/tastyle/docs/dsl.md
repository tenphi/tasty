# Style DSL Reference

This page describes the language that styles are written in. Each property can have a state map, and the last state that matches wins: Tasty compiles the map to selectors that never overlap.

The language is the same in the browser, on the server, and at build time with `tastyStatic()`. In the generated CSS below, `.t0` stands for the generated class.

For the React API (`tasty()`, style functions, component props), see [React API](react-api.md). For all enhanced style properties, see [Style Properties](styles.md). For global configuration, see [Configuration](configuration.md).

To autocomplete your own token and preset names, see [TypeScript autocomplete](getting-started.md#typescript-autocomplete); to check state keys, tokens, units, and values at lint time, see [ESLint plugin](getting-started.md#eslint-plugin).

---

## Warnings and Reserved Names

In development, Tasty warns about what is not part of this language. A key or value that Tasty warns about has no defined result, and a 4.x release may change it.

The form `@name(…)` belongs to Tasty, and a 4.x release can add a new one. Your own [aliases](#style-mapping) are written without parentheses. They can have any name except those of Tasty, such as `@own` and `@ancestor`, and those of CSS at-rules, such as `@layer` and `@container`.

---

## Dictionary

### Style Mapping

Object where keys represent states and values are the styles to apply:

```jsx
fill: { _: '#white', hovered: '#gray.05', 'theme=danger': '#red' }
```

Define an alias for one component by adding an `'@name': '<state expression>'` key to its styles. It works like a global alias from [`configure({ states })`](configuration.md#options), scoped to that component:

```jsx
styles: {
  '@narrow': '@media(w < 600px)',
  fill: { _: '#surface', '@narrow': '#surface-mobile' },
}
```

An alias can use other aliases, anywhere in its expression:

```jsx
configure({
  states: {
    '@mobile': '@media(w < 768px)',
    '@collapsed': '@mobile & !expanded',
  },
});

styles: {
  '@compact': '@collapsed | @media(print)', // local, built on a global alias
  padding: { _: '4x', '@compact': '2x' },
}
```

- A local alias sees the component's aliases first, then the global ones. Aliases declared inside a sub-element also see the root-level ones.
- A global alias sees only global aliases. It means the same thing in every component: if a component redefines `@mobile` locally, the global `@collapsed` keeps using the global `@mobile`.
- Tasty ignores a key with an alias that is not defined, or that is circular, such as `'@a': '@b'` with `'@b': '@a'`. A warning in development names it.
- Some names are [reserved](#warnings-and-reserved-names).

#### State Key Types

| Syntax             | Example                  | Generated CSS                                                            |
| ------------------ | ------------------------ | ------------------------------------------------------------------------ |
| Default state      | `_`                      | The negation of every other state                                        |
| Boolean modifier   | `hovered`                | `[data-hovered]`                                                         |
| Value modifier     | `theme=danger`           | `[data-theme="danger"]`                                                  |
| Part of a value    | `size^=x`                | `[data-size^="x"]`, and `$=` or `*=` in the same way                     |
| Pseudo-class       | `:hover`                 | `:hover`                                                                 |
| Class selector     | `.active`                | `.active`                                                                |
| Attribute selector | `[aria-expanded="true"]` | `[aria-expanded="true"]`                                                 |
| Combined (AND)     | `hovered & .active`      | `[data-hovered].active`                                                  |
| Combined (OR)      | `hovered \| focused`     | `[data-hovered], [data-focused]`                                         |
| Negated (NOT)      | `!disabled`              | `:not([data-disabled])`                                                  |
| Exclusive (XOR)    | `hovered ^ focused`      | `[data-hovered]:not([data-focused]), :not([data-hovered])[data-focused]` |

A name without brackets is a `data-*` attribute, so write `state=open` for `data-state`. Any other attribute, such as `aria-expanded`, needs the brackets.

#### Automatic Native States

`disabled`, `checked`, and `hidden` are built-in automatic states. A Tasty component sets `data-disabled`, `data-checked`, and `data-hidden` from the native `disabled`, `checked`, and `hidden` props (or `isDisabled`, `isChecked`, `isHidden`), so in its styles each pair below means the same:

| Concise Tasty state | Compiles to       | Explicit attribute selector |
| ------------------- | ----------------- | --------------------------- |
| `disabled`          | `[data-disabled]` | `[disabled]`                |
| `checked`           | `[data-checked]`  | `[checked]`                 |
| `hidden`            | `[data-hidden]`   | `[hidden]`                  |

Write the short form in the styles of a component. An element that you render yourself, with `useStyles()` or `tastyStatic()`, has no `data-disabled`: write `[disabled]` there.

#### Combining States

The operators bind as in JavaScript. From the tightest: `!` (NOT), `&` (AND), `^` (XOR), `|` (OR). So `hovered | focused & !disabled` is `hovered | (focused & !disabled)`. Use parentheses for another order: `(hovered | focused) & !disabled`.

A comma between states means OR (`hovered, focused` = `hovered | focused`). Quoted values stay literal.

With two operands, `^` (XOR) means exactly one of them: `A ^ B` expands to `(A & !B) | (!A & B)`. With more, it holds when an odd number of them does.

```jsx
fill: {
  _: '#surface',
  'hovered ^ focused': '#accent',  // active when hovered OR focused, but not both
}
```

Keep an XOR chain to 4 operands or fewer. A chain of _n_ operands expands to 2<sup>_n_-1</sup> branches, and Tasty warns above 4.

The name of a modifier starts with a letter. Tasty ignores a key that it can't read, as if the key was not written, and warns in development. Examples are `1st`, `@media (w < 600px)` with a space before the parenthesis, `hovered &` with a missing state, and `hovered focused` with no operator.

#### Default State Ordering

Key order sets priority: later keys win and turn off earlier ones via negation. `_` is the **default state**. It applies when no other state does, so write it as the **first key**. Tasty moves a misplaced one to the front, with a warning in development.

```jsx
// Correct — default state first
color: { _: '#text', hovered: '#accent' }

// Auto-corrected with a warning — '_' moved to the front
color: { hovered: '#accent', _: '#text' }
```

`__` is the **fallback floor**. It always applies, under the other states. Use it only for a value that must survive an unknown query or selector, such as a container query without a container: see [Fallback Floor](#__--fallback-floor).

A map with a `''` key is Tasty 3 code, where the keys mean something else. Tasty still reads it, with a warning in development: see [State keys](migration-v4.md#state-keys).

A map with neither `_` nor `__` sets nothing outside its states, and leaves every other style as it is there:

```jsx
// `display: grid` without `compact`, `display: none` with it
{ display: 'grid', hide: { compact: true } }
```

### Sub-element

Element styled using a capitalized key. Identified by `data-element` attribute:

```jsx
styles: {
  Title: { preset: 'h3' },
}
// Targets: <div data-element="Title">
```

A sub-element can hold others: in `Title: { Icon: { color: '#accent' } }`, the styles are for an `Icon` inside a `Title`. There too, a plain state such as `hovered` is the root's, and `@own(hovered)` is the `Icon`'s own.

To render sub-elements as typed components (`Card.Title`), declare them with `elements` — see [React API — Sub-element Styling](react-api.md#sub-element-styling).

#### Selector Affix (`$`)

Control how a sub-element selector attaches to the root selector using the `$` property inside the sub-element's styles.

Examples below assume the sub-element key is **Cell** (i.e. `[data-element="Cell"]` in CSS):

| Pattern      | Result                                            | Description                                                                                                                                      |
| ------------ | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| _(none)_     | `[data-element="Cell"]`                           | Descendant (default)                                                                                                                             |
| `>`          | `> [data-element="Cell"]`                         | Direct child                                                                                                                                     |
| `>Body>`     | `> [data-element="Body"] > [data-element="Cell"]` | Chained elements                                                                                                                                 |
| `> Cell`     | `> [data-element="Cell"]`                         | Self-name shorthand — when the trailing element name matches the sub-element's own key, it acts as the placeholder (same as `@`); no duplication |
| `h1`         | `h1`                                              | Tag selector (no key injection)                                                                                                                  |
| `h1 >`       | `h1 > [data-element="Cell"]`                      | Key is direct child of tag                                                                                                                       |
| `h1 *`       | `h1 *`                                            | Any descendant of tag                                                                                                                            |
| `*`          | `*`                                               | All descendants                                                                                                                                  |
| `h1, h2`     | `h1`, `h2`                                        | A list: one rule for each selector                                                                                                               |
| `h1.active`  | `h1.active`                                       | The tag with a class. `h1#title` has an id                                                                                                       |
| `h1 .active` | `h1 .active`                                      | A class inside the tag                                                                                                                           |
| `&::before`  | `::before`                                        | [Pseudo-element](#pseudo-elements) of the element itself, which is `&`                                                                           |
| `@::before`  | `[data-element="Cell"]::before`                   | Pseudo-element of the sub-element                                                                                                                |
| `>@.active`  | `> [data-element="Cell"].active`                  | Class on the sub-element                                                                                                                         |

Tasty reads `$` as CSS reads a selector. A space means "inside", and a name, a tag, `*` or `@` needs a space or a combinator before it. `&` can only come first. A pseudo-class or pseudo-element needs what it belongs to: `&::before`, `@::before` or `h1::before`, not `::before`.

Don't set one style in two sub-elements that select the same element, such as `Row: { $: '> div' }` and `Active: { $: '> div' }`. The one that you write last doesn't always win: in a component, it is the last name in the alphabet. Write a state map instead.

Rules for key injection (`[data-element="..."]`):

- **Trailing combinator** (`>`, `+`, `~`) — key is injected after it
- **Uppercase element name** (`Body`, `Row`) — key is injected as descendant
- **HTML tag** (`h1`, `a`, `span`) — no key injection; the tag IS the selector
- **Universal selector** (`*`) — no key injection
- **Pseudo / class / attribute** — no key injection

The `@` placeholder marks exactly where `[data-element="..."]` is injected, allowing you to attach pseudo-classes, pseudo-elements, or class selectors directly to the sub-element instead of the root:

```jsx
const List = tasty({
  styles: {
    Item: {
      $: '>@::after',
      content: '""',
    },
  },
});
// → .t0.t0 > [data-element="Item"]::after { content: ""; }
```

#### Pseudo-elements

A pseudo-element is a sub-element, with a name of your choice:

```jsx
const Quote = tasty({
  styles: {
    Before: { $: '&::before', content: '"“"', color: '#accent' },
    Author: {
      Before: { $: '&::before', content: '"— "' },
    },
  },
});
// → .t0.t0::before { … }
// → .t0.t0 [data-element="Author"]::before { … }
```

`&` is the element around it: the root in the first one, and the `Author` in the second.

Don't write a selector as a key of a styles object: TypeScript rejects the common ones, and Tasty and the linter warn about all of them, even a tag name such as `h1`. A state goes into the value, `fill: { _: '#clear', ':hover': '#gray.05' }`, and another element is a sub-element with a `$`.

#### Conditions in `$`

Keep conditions such as `:last-child` out of `$` and write them as `@own(:last-child)` in a state map; `tasty/no-state-in-selector` warns otherwise. When `$` ends in a pseudo-element, `@own()` describes the pseudo-element instead (see [`@own(...)`](#own--sub-elements-own-state)), so a condition on the element it belongs to stays in `$`, before the pseudo-element: `$: 'a[rel="next"]::before'`.

### Color Token

Named color prefixed with `#` that maps to CSS custom properties. Supports opacity with `.N` suffix:

```jsx
fill: '#purple.5'; // → color-mix(in oklab, var(--purple-color) 50%, transparent)
```

`#name` reads `var(--name-color)`. See [Color Tokens & Opacity](#color-tokens--opacity).

### Custom Property

`$name` is `var(--name)`. Declare it as a `'$name'` key in the same styles object, in the `tokens` prop, or in the config's [`tokens`](configuration.md#design-tokens).

```jsx
padding: '$card-padding'; // → var(--card-padding)
border: '1bw $my-style'; // → 1px var(--my-style) var(--border-color)
```

- Names keep their case, since CSS custom properties are case-sensitive: `$myVar` is `--myVar` and is referenced as `$myVar`. A leading capital is not supported and folds — `$Foo` and `#Purple` become `--foo` and `--purple-color` — so start names lowercase. A name that starts with a digit folds up to its first hyphen: `#2XL` is `--2xl-color`. Kebab-case (`$my-var`) remains the convention.
- A `$name` reference is untyped: it fills the first free slot in a shorthand. Above, `$my-style` lands in the line style's slot, before the default color.
- Write a color as `#name`. `$name-color` is only for pointing at a raw CSS custom property, one with no token behind it, that holds a color. A token can take its color from one: `'#brand': '$app-brand'`.
- Nothing can join a `$name`. Write math in one pair of parentheses, with spaces: `($gap / 2)`, `(-1 * $gap)`, `((1x + $gap) / 2)`.
- A value can have `;`, `{` and `}` only inside a string or `url()`, and `;` also in `if()`.
- `preset` and `transition` take token _names_, not values, so a `$name` cannot stand in for one: Tasty warns in development. `transition` ignores it, and `preset` takes `inherit`.
- Inside `transition`, `$$name` and `##name` name the custom property itself, not its value: `$$angle` is `--angle`, and `##theme` is `--theme-color`.

### Modifier

State value via `mods` prop that generates `data-*` attributes:

```jsx
mods={{ hovered: true, theme: 'danger' }}
// → data-hovered="" data-theme="danger"
```

Modifiers can also be exposed as top-level component props via `modProps` — see [React API — Mod Props](react-api.md#mod-props).

### Case

URLs, strings and names keep the case you write. CSS compares most names with their case, so write a name the same way in every place:

```jsx
gridAreas: '"Header Main"'; // → "Header Main"
gridArea: 'Header'; // → Header, not header
image: 'url(/img/Hero.PNG)'; // → url(/img/Hero.PNG)
```

This covers container names, grid areas and lines, counters, keyframes and view transitions. Font names keep their case too, but match in any case. A preset name follows the rule for [`$name`](#custom-property).

Keywords, units and functions work in any case. A number with letters reads as a number with a unit, and becomes lower case: `$size: '2XL'` holds `2xl`. A [style query](#--container-queries) reads its value in the same way, so `@($size=2XL)` finds it.

---

## Color Tokens & Opacity

```jsx
color: '#purple',           // Full opacity
color: '#purple.5',         // 50% opacity
color: '#purple.05',        // 5% opacity
color: '#purple.$fade',     // Opacity from a custom property
fill: '#current',           // → currentcolor
fill: '#surface+#dark.04',  // #dark at 4% opacity over #surface, as one color
color: '(#primary, #secondary)',  // Fallback syntax
```

The suffix digits are a decimal fraction: `.5` and `.50` are 50%, `.05` is 5%, and `.100` is 10%.

`#white`, `#black`, `#border`, and `#outline` are registered by default (see [Default properties](#default-properties)), and `#clear` is a built-in alias for `transparent` (see [below](#clear-is-transparent)), so they work before you define any tokens.

A name that is also a hex color is read as a token with the literal as its fallback, in every color style: `color: '#ddd'` emits `var(--ddd-color, #ddd)`, and `#ddd.5` emits `color-mix(in oklab, var(--ddd-color, #ddd) 50%, transparent)`. A `#ddd` token, if you define one, wins over the literal. The whole value of another token, in `styles` and in `configure()`, is always the literal: to refer to the token there, write `'#line': 'var(--ddd-color)'`.

The suffix mixes the token's color with `transparent`, so it works on every color:

- a token that holds a `color-mix()`, a `light-dark()`, or a `color()`
- `#current`, the color the element inherits
- a `--name-color` variable from your own CSS, with no Tasty token behind it

`color-mix()` needs Chrome 111, Firefox 113, or Safari 16.2. Two things to know:

- **Alpha composes.** The mix is premultiplied, so a color that is already
  translucent is faded further: a token holding `rgb(255 0 0 / .8)` faded to
  `.5` is alpha `.4`. An opaque token — the usual case — ends at exactly the
  suffix. System colors are whatever the platform draws, and some are
  translucent: Chrome and Safari on macOS give `Highlight` an alpha of `.6`, so
  a token holding it faded to `.5` ends at `.3` there.
- **A `$prop` alpha must be a number.** `#purple.$fade` emits
  `calc(var(--fade) * 100%)`, because a mix percentage cannot be a `<number>`,
  so `$fade` has to hold `.5`, not `50%`.

Tasty writes a color into the CSS the way you wrote it: the token `'#brand': '#ff8800'` declares `--brand-color: #ff8800`. To change one channel of a token, use relative color syntax, which works on any color:

```jsx
fill: 'oklch(from #brand calc(l * 1.2) c h)';
// → oklch(from var(--brand-color) calc(l * 1.2) c h)
```

### `#clear` is transparent

`#clear` is a built-in [replace token](#replace-tokens) for `transparent`.
Opacity suffixes are ignored: `#clear.5` and `#clear.$fade` both emit
`transparent`. The same rule applies to user-defined replace tokens resolving
to `transparent`, including aliases of `#clear`.

It does not read `--clear-color`, and Tasty does not register that property, so
defining `#clear` in `tokens`, as a local token, or in CSS changes nothing: use a
different color token instead. An explicit
`configure({ replaceTokens: { '#clear': ... } })` overrides the default alias and
uses the replacement's usual opacity behavior.

### `#current` is the keyword

`#current` emits the `currentcolor` keyword, so it resolves against the element
that reads it. That is what lets it follow a color an ancestor faded — a ramp
that expresses its disabled state once, in `color`, fades everything painted from
`#current` below it with no further declarations.

The [`color`](styles.md#color) style also publishes `--current-color` beside
the colors it sets, for anything that needs the inherited color _as a color_
rather than as the keyword — hand-authored CSS, or a place the keyword will not
do. Read it as `$current-color`. It is registered with
`initial-value: currentcolor`, so where nothing published it, it still resolves
against each element's own color:

```jsx
fill: '$current-color'; // → var(--current-color)
```

### `#current` fades compose

`currentcolor` is the color an element **inherits**, which an ancestor may
already have faded, so `#current.4` means "40% of what reaches me":

```jsx
fill: '#current.4';
// → color-mix(in oklab, currentcolor 40%, transparent)
```

A `#current` fade nested inside another one composes: a label at `#current.4`
with a fill of `#current.18` under it lands at `.072`. Color ramps built on
`#current` depend on that.

Fades always mix `in oklab`: it is unbounded, so a wide-gamut color is not
clamped, and rectangular, so there is no hue to interpolate against
`transparent`.

### Compound colors

Join color tokens with `+` to paint each one, at its own opacity, over the
colors before it. The result is one color, so it works anywhere a token does:

```jsx
fill: '#surface+#dark.04',
// → color-mix(in srgb, var(--dark-color) 4%, var(--surface-color))

border: '1bw #border+#dark.1',
color: 'light-dark(#primary+#black.2, #primary+#white.2)',
'#hover-surface': '#surface-2+#surface-text.03',
```

Read it left to right, bottom layer first: `#surface+#accent.1+#dark.04` paints
`#accent` at 10% over `#surface`, then `#dark` at 4% over that. Every operand is
an ordinary token — `#current`, `#clear`, a hex color, a replace token — and
takes its opacity suffix as it does anywhere: `#surface+#dark.$hover` reads the
opacity from `$hover`, a number such as `.04`.

The layers mix in sRGB, the space browsers composite in, so the color is what
stacking them as layers would show — but it is one color, which contrast
checkers can read and transitions interpolate. Only a color outside sRGB, such as
`color(display-p3 1 0 0)`, can come out stronger than the layers would. The base
can be faded: `#surface.5+#dark.04` is as translucent as the two layers would be.

Every layer's token has to be opaque. If it holds a translucent color, or turns
transparent in some state, the page shows through the result, as in
`'#surface+#overlay.04'` with `'#overlay': { _: '#clear', hovered: '#dark' }`.
Vary the opacity instead (`'#surface+#dark.$hover'`), or give each state its own
color (`fill: { _: '#surface', hovered: '#surface+#dark.04' }`).

To paint a translucent token over a color, put it in `image`, next to
`fill: '#surface'`: `image: 'linear-gradient(#overlay, #overlay)'`. The color
that a compound gives for a translucent layer is not part of the language. A
later version can change it.

- Write it as one word: `#surface + #dark.04` is three separate values, and
  Tasty warns in development.
- A layer without an opacity covers everything before it: `#surface+#dark` is
  `#dark`, with a development warning.
- A layer Tasty can see is transparent — `#clear`, a fade to `.0`, a color with
  a zero alpha — is left out: `#surface+#clear` is `#surface`.
- Over a transparent base, a layer is just its fade: `#clear+#dark.04` compiles
  to `#dark.04`.
- A `+` joining anything but color tokens (`#surface+1x`, `white+#dark.04`) is
  not a compound: the token is dropped, with a development warning, and the
  style renders as if that color were not there. A function that contains it is
  dropped too.
- A compound can be the fallback of a token, `(#brand, #surface+#dark.04)`, but
  not the first color in the parentheses.

A `+` joins tokens only. To fade a whole compound, give it a token
(`'#hover-surface': '#surface+#dark.04'`) and fade that (`#hover-surface.5`). For
any other mix, such as an even blend in OKLCH, write `color-mix()` itself. It
also takes a property that holds a percentage:
`color-mix(in srgb, #dark $weight, #surface)`.

---

## CSS Color Functions

Every CSS color function is recognized as a color, so it lands in the color slot
of whichever style property you use it in — and tokens inside it are expanded:

```jsx
fill: 'color-mix(in oklab, #primary 50%, #surface)',
color: 'light-dark(#dark, #light)',
color: 'contrast-color(#primary)',
fill: 'color(display-p3 1 .5 0)',
border: '1bw solid oklch(from #primary l c h / 50%)',  // relative color syntax
shadow: '0 0 1x color-mix(in oklab, #dark 20%, #clear)',
```

Tasty also ships `okhsl()` and `okhst()`, which compile to `rgb()` at parse
time: `fill: 'okhsl(280 80% 50%)'` → `rgb(40% 38.5% 88.2%)`. So write their
channels as numbers. Only the alpha can be a token: `okhsl(280 80% 50% / $fade)`.

`light-dark()` is the one exception to "always a color": CSS lets it pick between
values of any type, so it is treated as a color only when its arguments are
colors. `padding: 'light-dark(1x, 2x)'` still reaches the padding slot.

A color token defined as one of these functions takes the
[opacity suffix](#color-tokens--opacity) like any other:

```jsx
const Card = tasty({
  styles: {
    '#brand': 'color-mix(in oklab, #primary 50%, #surface)',
    fill: '#brand.5',
  },
});
```

A [replace token](configuration.md#replace-tokens-parse-time-substitution) is
substituted while parsing, so its color is right there to fade in place. A
channel function takes the alpha after a slash; a derived function has no alpha
channel, so it gets wrapped:

```jsx
configure({
  replaceTokens: {
    '#solid': 'hsl(220 90% 50%)',
    '#adaptive': 'light-dark(#dark, #light)',
  },
});

fill: '#solid.5'; // → hsl(220 90% 50% / .5)
fill: '#adaptive.5'; // → color-mix(in oklab, light-dark(…) 50%, transparent)
```

If the function in a replace token has an alpha already, the suffix replaces it:
with `replaceTokens: { '#glass': 'rgb(0 0 0 / .5)' }`, `#glass.2` is
`rgb(0 0 0 / .2)`. With the same value in `tokens`, the two multiply, to `.1`.

### Color keywords

CSS named colors (`rebeccapurple`) and system colors (`Canvas`, `CanvasText`,
`Highlight`, `ButtonText`, `GrayText`, `LinkText`, …) are colors too: they land
in the color slot of any style and can be a color token's value. System colors
are what `forced-colors` styles are written in:

```jsx
const Checkbox = tasty({
  styles: {
    '#forced-border': 'CanvasText',
    border: {
      _: '1bw #border',
      '@media(forced-colors: active)': '1bw #forced-border',
    },
    outline: { _: false, focused: '2px Highlight' },
  },
});
```

A custom property whose fallback is a single color is read as a color, so it
also fills the color slot: `border: '1bw var(--accent, Highlight)'`, as does
`($accent, Highlight)`. CSS reads color keywords in any [case](#case).

The deprecated system colors (`Menu`, `Window`, `ButtonHighlight`, …) are not
recognized.

---

## Built-in Units

| Unit | Description        | Default          | Example | CSS output       |
| ---- | ------------------ | ---------------- | ------- | ---------------- |
| `x`  | Spacing step       | `8px`            | `2x`    | `16px`           |
| `r`  | Border radius      | `6px`            | `1r`    | `6px`            |
| `cr` | Card border radius | `10px`           | `1cr`   | `10px`           |
| `bw` | Border width       | `1px`            | `2bw`   | `2px`            |
| `ow` | Outline width      | `3px`            | `1ow`   | `3px`            |
| `sf` | Stable fraction    | `minmax(0, Nfr)` | `1sf`   | `minmax(0, 1fr)` |

Units compile to plain values. Change the scale with `configure({ units: { x: '4px' } })`, or point a unit at a custom property when it must change at runtime: with `units: { x: 'var(--gap)' }`, `2x` compiles to `calc(2 * var(--gap))`. Setting a `$gap` or `$radius` token does not change the units. Register additional units the same way via [`configure()`](configuration.md#options). A unit can use tokens and other units: `m: '(1x + 2px)'`. You can change a unit of CSS too: `` vh: (n) => `${n}dvh` ``. In its own definition, such a name still means the unit of CSS. Leave `fr` as it is, because `gridColumns: 3` and `minmax(200px, 1fr)` need it. For a whole track, write `sf`. It is a `minmax()`, so in another `minmax()` write `fr`.

These units, the units from `configure({ units })` and the CSS units are the only ones. In `image-set()`, `2x` is a resolution, as in CSS. Tasty passes any other unit (`2foo`) to CSS as written, where the browser drops the declaration; the linter's `valid-custom-unit` reports it.

Write math in parentheses, with a space on both sides of each operator: `(100% - 2x)`, not `(100%-2x)`.

---

## Replace Tokens

Replace tokens, defined with [`configure({ replaceTokens })`](configuration.md#replace-tokens-parse-time-substitution), are **substituted inline at parse time**: they are baked into the generated CSS, not resolved through CSS custom properties at runtime. Use them for value aliases and shorthand references: `$name` for values, `#name` for color aliases.

```jsx
configure({
  replaceTokens: {
    $spacing: '2x',
    '$card-padding': '4x',
    '#accent': '#purple',
    '#surface-hover': '#gray.05',
  },
});

const Card = tasty({
  styles: {
    padding: '$card-padding',
    fill: '#accent',
  },
});
```

When a component uses `padding: '$card-padding'`, the parser replaces it with `'4x'` before generating CSS. When a component uses `fill: '#accent'`, it is replaced with `'#purple'`, which in turn resolves to `var(--purple-color)`. A value with several parts works like the same text in the style: `$ring: '0 0 0 1bw #focus'`. For how an opacity suffix applies to a replace token, see [CSS Color Functions](#css-color-functions) and [`#clear` is transparent](#clear-is-transparent).

---

## Recipes

Apply predefined style bundles (defined via [`configure({ recipes })`](configuration.md#recipes)) using the `recipe` style property:

```jsx
const Card = tasty({
  styles: {
    recipe: 'card',
    color: '#text',
  },
});

// Compose multiple recipes
const ElevatedCard = tasty({
  styles: {
    recipe: 'card elevated',
    color: '#text',
  },
});
```

**Where recipes resolve:**

The `recipe` property works on the component root and in the styles of each sub-element, at any depth:

```jsx
const CardWithPanel = tasty({
  styles: {
    recipe: 'card',
    Panel: {
      recipe: 'card elevated',
      padding: '2x', // Overrides the panel's base recipe padding
    },
  },
});
```

Styles merge in this order: the recipes as listed, the local styles, then the recipes after `/`. Each one merges into those before it by the [rules for extending and replacing](#extending-vs-replacing-state-maps). So in `recipe: 'card elevated'`, a state map without `_` in `elevated` extends the one of `card`.

A recipe definition can't apply other recipes ([Configuration — Recipes](configuration.md#recipes)), so compose names in the root or sub-element `recipe` property instead.

**Post-merge recipes (`/` separator):**

Recipes listed after `/` are applied _after_ component styles using `mergeStyles`:

```jsx
const Input = tasty({
  styles: {
    recipe: 'reset input / input-autofill',
    preset: 't3',
  },
});
```

Use `none` to skip base recipes and apply only post recipes:

```jsx
const Custom = tasty({
  styles: {
    recipe: 'none / disabled',
    padding: '2x',
  },
});
```

---

## Extending vs. Replacing State Maps

When a style property uses a state map, the merge behavior depends on whether the child has the default state, `_`. The rules are the same in an extension, a variant, a recipe and the `styles` prop, and for sub-elements at any depth:

- **Without `_`** — extend mode: parent states are preserved, child adds/overrides
- **With `_`** — replace mode: child defines everything from scratch

```jsx
// Parent has: fill: { _: '#white', hovered: '#blue', disabled: '#gray' }

// Extend — no '_' key, parent states preserved
const MyButton = tasty(Button, {
  styles: {
    fill: {
      loading: '#yellow', // append new state
      disabled: '#gray.20', // override existing state in place
    },
  },
});

// Replace — has '_' key, parent states dropped
const MyButton = tasty(Button, {
  styles: {
    fill: {
      _: '#red',
      hovered: '#blue',
    },
  },
});
```

Use `'@inherit'` to pull the value of a state that the parent has. In extend mode it repositions the state; in replace mode it cherry-picks it:

```jsx
// Extend mode: reposition disabled to end (highest CSS priority)
fill: {
  loading: '#yellow',
  disabled: '@inherit',
}

// Replace mode: cherry-pick disabled from parent
fill: {
  _: '#red',
  disabled: '@inherit',
}
```

To change only the default state, name every state you keep, as in the second map. A `__` doesn't do it: it extends the map, and the inherited `_` still covers it.

### Resetting Properties with `null` and `false`

`null` takes away what the parent has, and `false` says that there is no value:

```jsx
// Parent has: fill: { _: '#white', hovered: '#blue' }, border: true

const SimpleButton = tasty(Button, {
  styles: {
    fill: { hovered: null }, // '#white' in every state
    border: false, // no border
  },
});
```

The values with a meaning of their own:

| Value           | As the value of a style                                                             | As the value of a state                                                                    |
| --------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `true`          | The default of the style, such as `1x` for `padding`. Without a default, no CSS     | The same, in this state                                                                    |
| `false` or `''` | No value: no CSS                                                                    | The state has no value: no CSS in this state, only the floor `__` if there is one          |
| `null`          | Removes the parent's value. A recipe can still give one: `false` keeps that out too | Removes the parent's state, or that of a recipe, so the map works as if it was never there |
| `undefined`     | As if the style was not written: the parent's value stays                           | As if the state was not written: the parent's state stays                                  |
| `'@inherit'`    | Not valid: it is for states                                                         | The parent's value for this state, at this place in the map                                |

- **The default state** — `_: null` removes all states of the parent, so `fill: { _: null, hovered: '#blue' }` has a fill only on hover. `_: undefined` doesn't make a map replace the parent's.
- **An empty box** — `content: ''` is no value either. Write `content: '""'`.

---

## Advanced States (`@` prefix)

| Prefix      | Purpose                                   | Example                    |
| ----------- | ----------------------------------------- | -------------------------- |
| `@media`    | Media queries                             | `@media(w < 768px)`        |
| `@(...)`    | Container queries                         | `@(panel, w >= 300px)`     |
| `@supports` | Feature/selector support                  | `@supports(display: grid)` |
| `@root`     | Root element states                       | `@root(schema=dark)`       |
| `@parent`   | Parent/ancestor element states            | `@parent(hovered)`         |
| `@own`      | Sub-element's own state                   | `@own(hovered)`            |
| `@starting` | Entry animation                           | `@starting`                |
| `__`        | Fallback floor, under every other state   | `__`                       |
| `:is()`     | CSS `:is()` structural pseudo-class       | `:is(fieldset > label)`    |
| `:has()`    | CSS `:has()` relational pseudo-class      | `:has(> Icon)`             |
| `:not()`    | CSS `:not()` negation (prefer `!:is()`)   | `:not(:first-child)`       |
| `:where()`  | CSS `:where()` (zero specificity)         | `:where(Section)`          |

> **Specificity.** All state selectors Tasty generates (modifiers, pseudo-classes,
> `:is()`/`:not()` groups, and `@root` / `@parent` context) are wrapped in
> `:where(...)` so they carry **zero specificity**. The only specificity anchors
> are the doubled component class (`.t0.t0`) and sub-element `[data-element]`
> attributes. This means overlapping rules (e.g. a `__` fallback floor and the
> states layered over it) resolve purely by **source order** — Tasty emits
> lower-priority states first and higher-priority states last so the cascade
> produces the intended winner.

`@root()`, `@parent()` and `@own()` hold states of an element: modifiers, attributes, classes and pseudo-classes. Combine everything else outside of the parentheses: `@root(schema=dark) & @media(w < 600px)`, `@media(w < 600px) | @media(h < 400px)`, `!@media(print)`.

### `@media(...)` — Media Queries

Media queries support dimension shorthands:

| Shorthand | Expands to |
| --------- | ---------- |
| `w`       | `width`    |
| `h`       | `height`   |

```jsx
fill: {
  _: '#surface',
  '@media(w < 768px)': '#surface-mobile',
  '@media(600px <= w < 1200px)': '#surface-tablet',
  '@media(prefers-color-scheme: dark)': '#surface-dark',
}
```

| Tasty syntax                         | CSS output                            |
| ------------------------------------ | ------------------------------------- |
| `@media(w < 768px)`                  | `@media (width < 768px)`              |
| `@media(600px <= w < 1200px)`        | `@media (600px <= width < 1200px)`    |
| `@media(print)`                      | `@media print`                        |
| `@media(screen)`                     | `@media screen`                       |
| `@media(all)`                        | `@media all`                          |
| `@media(speech)`                     | `@media speech`                       |
| `@media(prefers-color-scheme: dark)` | `@media (prefers-color-scheme: dark)` |
| `@media(prefers-reduced-motion)`     | `@media (prefers-reduced-motion)`     |
| `@media(aspect-ratio > 16/9)`        | `@media (aspect-ratio > 16/9)`        |

Tasty units resolve to their literal length inside query conditions, built-in and configured units alike: `@media(w < 40x)` emits `@media (width < 320px)`. A length needs its unit: `w < 600px`, not `w < 600`. A query condition cannot read a custom property, so a `$token`, or a unit configured as one (`units: { x: 'var(--gap)' }`), cannot be used there; write that length in `px`, `em`, or `rem`.

Units are only converted in features that take a length: `width` and `height`, with or without `min-`/`max-` (`@media(min-width: 40x)` converts too). Every other feature keeps its value as written, so `@media(min-resolution: 2x)` and `@media(resolution >= 2x)` reach the browser unchanged: there `x` is CSS's own resolution unit, an alias of `dppx`.

When it combines or orders conditions, Tasty compares bounds only within one unit. `@media(w >= 600px) & @media(w < 40em)` keeps both bounds, because a query `em` follows the user's font size, so `600px` and `40em` cannot be ordered at build time.

In practice, define state aliases via `configure({ states })` and use `@mobile` instead of writing the full query in every component.

### `@(...)` — Container Queries

Container queries use the syntax `@(name, condition)` for named containers or `@(condition)` for the nearest ancestor container. Shorthands and units work as in `@media`. The logical sizes exist only here, because CSS has no such media features.

| Shorthand | Expands to    |
| --------- | ------------- |
| `w`       | `width`       |
| `h`       | `height`      |
| `is`      | `inline-size` |
| `bs`      | `block-size`  |

```jsx
const Panel = tasty({
  styles: {
    display: 'flex',
    flow: {
      _: 'column',
      '@(layout, w >= 600px)': 'row',
    },
  },
});
```

| Tasty syntax                       | CSS output                                   |
| ---------------------------------- | -------------------------------------------- |
| `@(layout, w < 600px)`             | `@container layout (width < 600px)`          |
| `@(w < 600px)`                     | `@container (width < 600px)`                 |
| `@(layout, $variant=danger)`       | `@container layout style(--variant: danger)` |
| `@(layout, $compact)`              | `@container layout style(--compact)`         |
| `@(scroll-state(stuck: top))`      | `@container scroll-state(stuck: top)`        |
| `@(nav, scroll-state(stuck: top))` | `@container nav scroll-state(stuck: top)`    |

Container style queries use `$prop` (boolean) or `$prop=value` syntax, which maps to CSS `style(--prop)` or `style(--prop: value)`. Tasty reads the value as the value of a style, so `@($size=2x)` is `style(--size: 16px)`, which `$size: '2x'` sets. A word is emitted unquoted, so it matches a custom property set to the identifier `danger`, not the string `"danger"`. In CSS, `style(--prop)` does not match a property that has its initial value, such as `$gap: '0px'`: Tasty registers it with the initial value `0px`. To match that value, name it: `@($gap=0px)`.

Without a name, each `@(…)` looks for the nearest container that can answer it, also when you combine several: in `@($compact) & @(w < 600px)`, the parent can answer the first, and only a container with a `containerType` the second. Queries with one name ask one container, and so does a single query: `@(($compact) and (w < 600px))`.

Other size features pass through as written: `@(aspect-ratio > 1)` → `@container (aspect-ratio > 1)`, `@(orientation: portrait)` → `@container (orientation: portrait)`. They need a container with `containerType: 'size'`, since an `inline-size` container has no block size to compare against.

### `@supports(...)` — Feature Queries

Feature queries test CSS property support and accept CSS support functions such
as `at-rule()`. What you test is plain CSS, without Tasty units and tokens. Use `$`
as the first argument to test selector support:

| Tasty syntax                  | CSS output                          |
| ----------------------------- | ----------------------------------- |
| `@supports(display: grid)`    | `@supports (display: grid)`         |
| `@supports($, :has(*))`       | `@supports selector(:has(*))`       |
| `@supports(at-rule(@scope))`  | `@supports (at-rule(@scope))`       |
| `!@supports(display: grid)`   | `@supports (not (display: grid))`   |
| `!@supports(at-rule(@scope))` | `@supports (not (at-rule(@scope)))` |

```jsx
display: {
  _: 'flex',
  '@supports(display: grid)': 'grid',
}
```

`at-rule()` tests whether the browser supports the named at-rule. Its surrounding
parentheses in Tasty's CSS output are valid CSS. Negation and combinations with
other states use the same syntax as property queries:

```jsx
color: {
  _: 'red',
  '@supports(at-rule(@scope)) & @supports(display: grid)': 'blue',
}
```

A support query is true or false in every browser, even about a feature the
browser doesn't know, so `_` is enough beside it. It only detects a feature; it
does not add an API for authoring the queried at-rule in a Tasty style object. For
conditional stylesheet imports such as
`@import url("scoped.css") supports(at-rule(@scope));`, use an ordinary CSS
stylesheet or document-level `useRawCSS()`. Put imports before other rules in
that stylesheet. Imports cannot be used in constructable stylesheets, including
Tasty's adopted-sheet mode for Shadow DOM.

### `__` — Fallback Floor

Tasty makes states **mutually exclusive**: a state turns off the ones below it by negation, so exactly one branch applies. This needs every condition to be true or false. In a browser, a condition can also be **unknown**, and then its negation is unknown too. Neither the state nor the default state applies, and the property has no value:

- **A query.** A container query is unknown where there is no such container. A style query, such as `@($compact)`, is also unknown in Safari before 18 and in Firefox before 151. A media query is unknown in a browser that doesn't have the feature: `@media(prefers-reduced-transparency: reduce)` in Safari and Firefox. A browser can also support `container-type: scroll-state` and not know a specific `scroll-state(...)` query.
- **A selector.** A browser ignores a selector it doesn't know, also inside a negation. In Chrome the state `:-moz-focusring` never applies, and neither does the default state next to it, `:not(:-moz-focusring)`.

Styles that share a rule are lost together: without a `card` container, `{ padding: '2x', paddingTop: { _: '1x', '@(card, w < 40x)': '3x' } }` has no padding at all.

The fallback floor `__` is for these cases. Its value **always applies**: no state turns it off, and the states layer over it.

```jsx
inset: {
  __: '0 top',
  '@supports(container-type: scroll-state) & @(scroll-state(scrolled: block-end))':
    '-80x top',
}
```

```css
.t0.t0 {
  inset: 0 auto auto auto;
}
@supports (container-type: scroll-state) {
  @container scroll-state(scrolled: block-end) {
    .t0.t0 {
      inset: -640px auto auto auto;
    }
  }
}
```

The floor is a rule without conditions. A state wins over it because its rule comes later, with the same specificity (see the note on `:where()` above).

- Write `__` first, and `_` right after it if you need both. The floor has the lowest priority wherever you write it.
- With no other states, `_` covers `__` everywhere, so leave `__` out.
- `_` and `__` stand alone. Tasty ignores a key that combines them with other states, such as `__ & hovered`, with a warning in development.

#### `_` or `__`

**Use `_`.** Take `__` only for a value that must survive an unknown query or selector. Where every condition is known, both look the same in most maps. But the floor stays under the other states, so it shows through a state that sets less:

- **A state without a value** can't unset the property:

  ```jsx
  // While loading, no color is set. With `__` in place of `_`, it stays #text.
  color: { _: '#text', loading: false }
  ```

- **A state that sets fewer CSS properties** gets the rest from the floor:

  ```jsx
  // Focused, the outline keeps the offset of 2px. With `_`, it has none.
  outline: { __: '1ow #text / 2px', focused: '1ow #focus' }
  ```

### `@root(...)` — Root Element States

Root states generate selectors on the `:root` element. They are useful for theme modes, feature flags, and other page-level conditions:

These docs use `data-schema` in examples. If your app standardizes on a different root attribute, keep the same pattern and swap the attribute name consistently in your aliases and selectors.

```jsx
color: {
  _: '#text',
  '@root(schema=dark)': '#text-on-dark',
  '@root(.premium-user)': '#gold',
}
```

| Tasty syntax           | CSS selector                      |
| ---------------------- | --------------------------------- |
| `@root(schema=dark)`   | `:root[data-schema="dark"]`       |
| `@root(hovered)`       | `:root[data-hovered]`             |
| `@root(.premium-user)` | `:root.premium-user`              |
| `@root([lang="en"])`   | `:root[lang="en"]`                |
| `!@root(schema=dark)`  | `:root:not([data-schema="dark"])` |

Root conditions are prepended to the component selector inside `:where()`: `:where(:root[data-schema="dark"]) .t0.t0 { ... }`.

So `@root()` works for what is inside of `<html>`. In the styles of `<html>` itself, such as `<html className={className}>`, a map with `@root()` gives no value, not even the default. Write the state without it there: `schema=dark`.

### `@own(...)` — Sub-element's Own State

By default, state keys in sub-element styles refer to the root component's state context. Use `@own(...)` when the sub-element should react to its own state:

```jsx
const Nav = tasty({
  styles: {
    NavItem: {
      color: {
        _: '#text',
        '@own(:hover)': '#primary',
        '@own(:focus-visible)': '#primary',
        selected: '#primary', // root-level modifier
      },
    },
  },
  elements: { NavItem: 'a' },
});
```

| Tasty syntax (inside sub-element) | CSS output                                        |
| --------------------------------- | ------------------------------------------------- |
| `@own(:hover)`                    | `:hover` on the sub-element selector              |
| `@own(hovered)`                   | `[data-hovered]` on the sub-element selector      |
| `@own(theme=dark)`                | `[data-theme="dark"]` on the sub-element selector |

`@own()` is for sub-element styles. On root styles it changes nothing: `@own(:hover)` means `:hover`, and `tasty/no-own-at-root` reports it.

When `$` ends in a pseudo-element, `@own()` is the pseudo-element's own state and goes after it:

```jsx
Label: {
  $: '@::part(label)',
  color: { _: '#text', '@own(:focus)': '#primary' },
},
// → .t0.t0 [data-element="Label"]::part(label):where(:focus) { … }
```

A pseudo-element has no attributes, classes, or place in the DOM tree. So a state that tests a modifier (`@own(hovered)`), an attribute (`@own([open])`), a class, or a tree position (`@own(:first-child)`, `@own(:has(…))`) can never match it. Tasty ignores such a state and warns. A condition on the element that the pseudo-element belongs to [goes in `$`](#conditions-in-), and one on its ancestors in `@parent()`.

This covers every pseudo-element form: `::before`, `::marker`, `::backdrop`, vendor-prefixed ones such as `::-webkit-details-marker`, functional ones such as `::part(label)`, and the legacy `:before`, `:after`, `:first-line`, `:first-letter`. Each item of a `$` list is judged on its own. Tasty emits pseudo-class states regardless of browser support. Only some pseudo-elements, such as `::part()` and `::-webkit-scrollbar-thumb`, match states like `:hover` or `:focus` today.

### `@starting` — Entry Animation

Wraps the rule in `@starting-style`, enabling CSS entry animations for elements as they appear in the DOM:

```jsx
const FadeIn = tasty({
  styles: {
    opacity: { _: '1', '@starting': '0' },
    transform: { _: 'scale(1)', '@starting': 'scale(0.95)' },
    transition: 'opacity, transform',
  },
});
```

| Tasty syntax | CSS output                           |
| ------------ | ------------------------------------ |
| `@starting`  | `.t0.t0 { @starting-style { ... } }` |

### `@parent(...)` — Parent Element States

`@parent(…)` tests any ancestor. Add `, >` for the direct parent. Combine conditions inside one call to test the same ancestor.

A bare capitalized name matches `data-element` exactly (`@parent(Group)` = `@parent(element=Group)`). For `[data-group]`, use `@parent(group)` or `@parent([data-group])`.

```jsx
const Highlight = tasty({
  styles: {
    fill: {
      _: '#white',
      '@parent(hovered)': '#gray.05', // Any ancestor has [data-hovered]
      '@parent(Group, >)': '#dark-02', // Direct parent is Group
    },
  },
});
```

| Syntax                                | CSS Output                                                                 |
| ------------------------------------- | -------------------------------------------------------------------------- |
| `@parent(hovered)`                    | `:where([data-hovered] *)`                                                 |
| `!@parent(hovered)`                   | `:where(:not([data-hovered] *))`                                           |
| `@parent(hovered, >)`                 | `:where([data-hovered] > *)` (direct parent)                               |
| `@parent(.active)`                    | `:where(.active *)`                                                        |
| `@parent(hovered & focused)`          | `:where([data-focused][data-hovered] *)` (same ancestor)                   |
| `@parent(hovered) & @parent(focused)` | `:where([data-focused] *):where([data-hovered] *)` (independent ancestors) |
| `@parent(hovered \| focused)`         | `:where([data-focused] *, [data-hovered] *)` (OR inside single wrapper)    |

For sub-elements, the parent check applies to the root element's ancestors:

```jsx
const Card = tasty({
  styles: {
    Label: {
      color: {
        _: '#text',
        '@parent(hovered)': '#primary',
      },
    },
  },
});
// → .t0.t0:where([data-hovered] *) [data-element="Label"]
```

### `:is()`, `:has()` — CSS Structural Pseudo-classes

Capitalized element names become `[data-element="…"]`. Lowercase tags, classes and attributes stay literal. Nothing inside is a modifier or an alias: write `:has([data-open])`. A trailing combinator (`>`, `+`, `~`) implies `*`. Only `:has()` accepts a leading combinator.

`:where()` and `:not()` are also supported but rarely needed — use `:is()` and `!` negation instead.

> **Performance:** `:has()` can be slow, because the browser has to look at other elements than the matched one. Use a modifier, `@parent()` or `@own()` where one of them can express the condition.

```jsx
const Card = tasty({
  styles: {
    display: {
      _: 'block',
      ':has(> Icon)': 'grid', // has an Icon as a direct child
      ':is(fieldset > label)': 'inline', // is a label in a fieldset
    },
  },
});
```

| Syntax               | CSS Output                            | Meaning                                 |
| -------------------- | ------------------------------------- | --------------------------------------- |
| `:has(> Icon)`       | `:has(> [data-element="Icon"])`       | Has Icon as direct child                |
| `:has(+ Icon)`       | `:has(+ [data-element="Icon"])`       | Immediately followed by an Icon sibling |
| `:has(~ Icon)`       | `:has(~ [data-element="Icon"])`       | Has an Icon sibling somewhere after     |
| `:is(Icon +)`        | `:is([data-element="Icon"] + *)`      | Immediately preceded by an Icon sibling |
| `:is(Icon ~)`        | `:is([data-element="Icon"] ~ *)`      | Has an Icon sibling somewhere before    |
| `:has(>)`            | `:has(> *)`                           | Has any direct child                    |
| `:is(Field + input)` | `:is([data-element="Field"] + input)` | Is an input right after a Field sibling |
| `:has(button)`       | `:has(button)`                        | HTML tag (lowercase, unchanged)         |
| `!:has(> Icon)`      | `:not(:has(> [data-element="Icon"]))` | Negation (use `!`)                      |
| `!:is(Panel)`        | `:not([data-element="Panel"])`        | Negation (use `!:is`)                   |

Combine with other states using boolean logic (`&`, `|`, `!`, `^`):

```jsx
':has(> Icon) & hovered'; // AND: structural + data attribute
'@parent(hovered) & :has(> Icon)'; // AND: parent check + structural
':has(> Icon) | :has(> Button)'; // OR: either sub-element present
':has(> Icon) ^ :has(> Button)'; // XOR: exactly one present
```

---

## Keyframes

Define animations inline using the `@keyframes` key in styles:

```jsx
const Pulse = tasty({
  styles: {
    animation: 'pulse 2s infinite',
    '@keyframes': {
      pulse: {
        '0%, 100%': { transform: 'scale(1)' },
        '50%': { transform: 'scale(1.05)' },
      },
    },
  },
});
```

Each step is a styles object, so tokens and units work in it. A step has no states: Tasty ignores a state map in it, and warns in development. It is only for the element itself, so `gap` in it is always the CSS property, for a flex or grid layout. A `width` or `height` in it [sets the limits too](styles.md#width), so repeat a `maxWidth` of the element in that step.

Keyframes names are case-sensitive: `animation: 'fadeIn 1s'` matches `fadeIn`, and not `fadein`, defined here, in `configure({ keyframes })`, or in plain CSS.

Tasty emits each keyframes block under its name plus a hash of its steps (`pulse` becomes `pulse-zx5e87`) and rewrites `animation` and `animationName` to match, so a local name works only in the component that declares it. Keyframes for the whole app go in [`configure({ keyframes })`](configuration.md#options); a local definition with the same name wins over the global one. Only the keyframes an `animation` or `animationName` references are injected. Names that match neither, such as `@keyframes` from plain CSS, pass through unchanged. So does a name inside a function, as in `($enter, pulse 1s)` or `if(…)`, in the value of a custom property, or in what a [style handler](plugins.md#custom-style-handlers) returns: Tasty doesn't look for keyframes there. At-rules can also stand in the styles of a sub-element. A component has one definition for each name, so give two animations two names. To inject keyframes outside a styles object, [`useKeyframes()`](react-api.md#usekeyframes) returns the name it generates.

---

## Properties (`@property`)

CSS cannot transition or animate custom properties unless the browser knows their type. Tasty solves this automatically — when you assign a concrete value to a custom property, the type is inferred and a CSS `@property` rule is registered behind the scenes:

```jsx
const AnimatedGradient = tasty({
  styles: {
    '$gradient-angle': '0deg',
    '#theme': 'okhst(280 80% 50%)',
    image: 'linear-gradient($gradient-angle, #theme, #clear)',
    transition: '$$gradient-angle, ##theme',
  },
});
```

Here `$gradient-angle: '0deg'` is detected as `<angle>` and `#theme` as `<color>` (via the `#name` naming convention), so both transitions work without any manual `@property` declarations.

| Value                                          | Inferred syntax       |
| ---------------------------------------------- | --------------------- |
| `1`, `0.5`, `-3` (numbers without a unit)      | `<number>`            |
| `10px`, `2rem`, `50%` (lengths, percentages)   | `<length-percentage>` |
| `45deg`, `0.5turn` (angles)                    | `<angle>`             |
| `300ms`, `1s` (times)                          | `<time>`              |
| Any value of a `#name`, except in the last row | `<color>`             |
| `0`, `calc(…)`, words, several values          | none                  |
| `1em`, `10cqw`, `light-dark(…)`, `Canvas`      | none                  |

A bare `0` could be of any type, so write it with a unit: `'$offset': '0px'`.

All values of a property count, on the whole page. When two have different types, or one is a word or several values, as in `$w: { _: '200px', wide: 'auto' }`, the property has no type: every value works, but none can animate. For an animation, keep to one type, such as `'100%'` in place of `'auto'`. A bare `0`, `calc(…)` and `inherit` go with any type, and so does a reference to another property, unless that one is a word or several values. On `:root`, `inherit` means that no value is set, so the property has no type: with `'#heading': 'inherit'` in the tokens of `configure()`, `color: '#heading'` is the color of the parent.

A value that depends on the element that uses it, as in the last row, leaves its property without a type on the whole page, because the browser computes a property with a type where you set it: `$pad: '1em'` on `:root` would be one length everywhere. A property that refers to it, anywhere in its value and in any component, has no type either: `'#label': '#text'` follows each element when `#text` is a `light-dark(…)`. If such a property has to animate, define its type with `@property` as below: an `em` length is then computed where you set it. Do the same for a property that refers to it.

Tasty doesn't look into a `@function`, so `'#label': '$$pick(#text)'` is a `<color>`, computed where you set it. When the result depends on the element that uses it, as a `light-dark(…)` does, turn the type off: `'@property': { '$label-color': { syntax: '*' } }`. A `#label` there always has the type `<color>`.

A token that refers to another one (`$a: '$b'`) gets the type of `$b` only when `$b` is set in the styles of the same element or in the keyframes that they animate. A sub-element is another element. Otherwise, define `$a` with `@property` if it has to animate. The reason is that a property with a type always has a value: where no style sets it, it has its initial value, such as `0px`, and a fallback as in `($a, 4x)` does not apply.

Inference reads component styles, global styles, the keyframes that they animate, `useKeyframes()`, and the tokens of `configure()`. The browser, the server and the Babel plugin infer the same types. The `tokens` prop writes inline styles, which Tasty doesn't scan: give the token a default in `styles` too. Its values then need the type of that default: `'auto'` over `'200px'` is invalid, and the browser reads `0px`. For a token that takes both, turn the type off as above. An inferred property inherits, as any custom property does. In the browser, all values since the page loaded count, so reload the page after an edit that changes the type. To turn inference off, see [Auto Property Types](configuration.md#auto-property-types).

Use explicit `@property` when you need non-default settings like `inherits: false`:

```jsx
'@property': {
  '$gradient-angle': { syntax: '<angle>', inherits: false, initialValue: '0deg' },
},
```

Keys are tokens: `$name` registers `--name`, and `#name` registers `--name-color`, with the `<color>` syntax and, unless you give one, a `transparent` initial value. A `$name` with a `syntax` other than `'*'` needs an `initialValue`, or the browser drops the rule. The value can be no token and no relative length: write `'#fff'` or `'16px'`, not `'#surface'` or `'1em'`. To register a property for the whole app, use [`configure({ properties })`](configuration.md#auto-property-types), or from a component, [`useProperty()`](react-api.md#useproperty).

A property has one definition for the whole page. The one in `configure({ properties })`, or in the [default properties](#default-properties) of Tasty, always wins. Without one, the first that renders wins.

A definition also wins over an inferred type, wherever the two come from. The reason is that Tasty writes inferred types into a cascade layer, `@layer tastyle.types { @property … }`. Chrome and Edge 85–98 have no layers, so inferred types do nothing there.

Two definitions don't always know each other, and neither do two inferred types. Then the one that comes last on the page applies:

- when one is from a Server Component, and the other from a client component or from a page that you navigate to
- when one is from `tastyStatic()`

So define a property in `configure()` when its type or initial value matters to more than one component.

A reference such as `'#label': '#text'` can miss its token in the same cases, except between `tastyStatic()` calls that share one CSS file. It also misses it when the server rendered one of the two components, and only the browser renders the other. Then `#label` is computed where you set it, and does not follow the elements inside. In the same cases, a property can keep the type of one component when another one sets a value of another type, such as `2` and `'10px'`. Next to `tastyStatic()`, that can also be a word such as `auto`. Every side knows the tokens of `configure()`, so set such a `#text` there.

### Default properties

Tasty registers these properties itself. Style handlers read their defaults from them rather than repeating the values inline, so styles work before you define any tokens, and defining a token replaces the initial value.

| Token                                                | Initial value                            | Read by                                                        |
| ---------------------------------------------------- | ---------------------------------------- | -------------------------------------------------------------- |
| `#current`                                           | `currentcolor`                           | anything reading `$current-color`, which `color` sets          |
| `#white`, `#black`                                   | `rgb(255 255 255)`, `rgb(0 0 0)`         | your styles                                                    |
| `#border`                                            | `currentcolor`                           | `border` with no color                                         |
| `#outline`                                           | `currentcolor`                           | `outline` with no color                                        |
| `$gap`, `$radius`, `$border-width`, `$outline-width` | `8px`, `6px`, `1px`, `3px`               | units you point at them, as in `units: { x: 'var(--gap)' }`    |
| `$transition`                                        | `80ms`                                   | `transition` with no duration                                  |
| `$sharp-radius`                                      | `0px`                                    | the sharp corners of `radius: 'leaf'` and `radius: 'backleaf'` |
| `$bold-font-weight`                                  | `700`                                    | `preset: 'name / strong'`                                      |
| `$font-sans-fallback`, `$font-mono-fallback`         | a `system-ui` and a `ui-monospace` stack | `font` and presets, after `$font-sans` / `$font-mono`          |

Every rendering path emits them: the client injector, the SSR collector (`TastyRegistry`, `tastyIntegration()`, `runWithCollector()`), the `withTastyNext()` shared stylesheet, and the Babel plugin. CSS written with the programmatic API needs [`extractConfigProperties()`](tasty-static-setup.md#programmatic-api), once per stylesheet. Server rendering without a collector, such as Astro without `tastyIntegration()`, emits none of them.

The initial values need `@property` support: Chrome and Edge 85+, Firefox 128+, Safari 16.4+. In older engines a handler that reads one of these tokens resolves to nothing unless your tokens define it: a `border` with no color draws no border, and a `transition` with no duration does not animate. To support those engines, define the tokens your styles rely on in `configure({ tokens })`.

---

## Font Face (`@font-face`)

Register custom fonts directly inside a `styles` object. Keys are font-family names, values are descriptor objects (or arrays of them for multiple weights/styles).

```ts
const Heading = tasty({
  styles: {
    '@font-face': {
      'Brand Sans': {
        src: 'url("/fonts/brand-sans.woff2") format("woff2")',
        fontDisplay: 'swap',
      },
    },
    font: '"Brand Sans"',
  },
});
```

### Multiple weights

Supply an array to register several variants of the same family:

```ts
'@font-face': {
  'Brand Sans': [
    { src: 'url("/fonts/brand-regular.woff2") format("woff2")', fontWeight: 400, fontDisplay: 'swap' },
    { src: 'url("/fonts/brand-bold.woff2") format("woff2")', fontWeight: 700, fontDisplay: 'swap' },
  ],
}
```

### Supported descriptors

| Descriptor              | CSS property              | Type                                                      |
| ----------------------- | ------------------------- | --------------------------------------------------------- |
| `src` (required)        | `src`                     | `string`                                                  |
| `fontWeight`            | `font-weight`             | `string \| number`                                        |
| `fontStyle`             | `font-style`              | `string`                                                  |
| `fontStretch`           | `font-stretch`            | `string`                                                  |
| `fontDisplay`           | `font-display`            | `'auto' \| 'block' \| 'swap' \| 'fallback' \| 'optional'` |
| `unicodeRange`          | `unicode-range`           | `string`                                                  |
| `ascentOverride`        | `ascent-override`         | `string`                                                  |
| `descentOverride`       | `descent-override`        | `string`                                                  |
| `lineGapOverride`       | `line-gap-override`       | `string`                                                  |
| `sizeAdjust`            | `size-adjust`             | `string`                                                  |
| `fontFeatureSettings`   | `font-feature-settings`   | `string`                                                  |
| `fontVariationSettings` | `font-variation-settings` | `string`                                                  |

Register fonts for the whole app with [`configure({ fontFaces })`](configuration.md#font-face), or from a component with [`useFontFace()`](react-api.md#usefontface).

> Font-face rules are permanent — they are injected once and never cleaned up, matching how browsers handle `@font-face`.

---

## Counter Style (`@counter-style`)

Define custom list markers via the CSS `@counter-style` at-rule. Keys are counter-style names, values are descriptor objects.

```ts
const EmojiList = tasty({
  as: 'ol',
  styles: {
    '@counter-style': {
      thumbs: {
        system: 'cyclic',
        symbols: '"👍"',
        suffix: '" "',
      },
    },
    listStyleType: 'thumbs',
  },
});
```

### Supported descriptors

| Descriptor          | CSS property       | Type                                                                                     |
| ------------------- | ------------------ | ---------------------------------------------------------------------------------------- |
| `system` (required) | `system`           | `'cyclic' \| 'numeric' \| 'alphabetic' \| 'symbolic' \| 'additive' \| 'fixed' \| string` |
| `symbols`           | `symbols`          | `string`                                                                                 |
| `additiveSymbols`   | `additive-symbols` | `string`                                                                                 |
| `prefix`            | `prefix`           | `string`                                                                                 |
| `suffix`            | `suffix`           | `string`                                                                                 |
| `negative`          | `negative`         | `string`                                                                                 |
| `range`             | `range`            | `string`                                                                                 |
| `pad`               | `pad`              | `string`                                                                                 |
| `fallback`          | `fallback`         | `string`                                                                                 |
| `speakAs`           | `speak-as`         | `string`                                                                                 |

Define counter styles for the whole app with [`configure({ counterStyles })`](configuration.md#counter-style), or from a component with [`useCounterStyle()`](react-api.md#usecounterstyle).

> Counter-style rules are permanent — they are injected once and never cleaned up, matching how browsers handle `@counter-style`.

---

## Functions (`@function`)

Define reusable, parameterized CSS [custom functions](https://developer.mozilla.org/en-US/docs/Web/CSS/@function) via the CSS `@function` at-rule. A custom function takes parameters and returns a single value — like a dynamic custom property.

The token convention follows Tasty's `$` vs `$$` distinction:

- **`$$name`** — the literal callable name (`--name`). Used for the **definition key** and for **invocation** `$$name(...)`, mirroring the existing `$$gradient-angle` → `--gradient-angle` sugar. The definition key matches the call site.
- **`$name`** — a custom-property declaration/reference (`var(--name)`). Used for **parameters** and **local variables**, exactly like declaring custom props in a styles object.
- **Local variables** are declared directly as `$name` keys on the descriptor — the body reads like a mini styles object.
- `result`, local-variable values, and parameter `default` values flow through the full Tasty DSL, so units (`2x`), color tokens (`#theme`), auto-calc (`(-1 * $value)` → `calc(-1 * var(--value))`), and fallbacks (`($shadow-color, black)` → `var(--shadow-color, black)`) all work.

```ts
const Box = tasty({
  styles: {
    '@function': {
      // simplest: one bare param + result (auto-calc, no explicit calc())
      $$negative: { args: ['$value'], result: '(-1 * $value)' },

      // typed param + default + local variable
      $$shadow: {
        args: { '$shadow-color': { syntax: '<color>', default: '#dark' } },
        $offset: '2px', // local variable
        result: '$offset $offset $shadow-color',
      },
    },
    margin: '$$negative(10px) top', // → margin: --negative(10px) 0 0 0
    shadow: '$$shadow(#accent)', // → box-shadow: --shadow(var(--accent-color))
  },
});
```

Generated CSS:

```css
@function --negative(--value) {
  result: calc(-1 * var(--value));
}
@function --shadow(--shadow-color <color>: var(--dark-color)) {
  --offset: 2px;
  result: var(--offset) var(--offset) var(--shadow-color);
}
.t0.t0 {
  margin: --negative(10px) 0 0 0;
  box-shadow: --shadow(var(--accent-color));
}
```

### Descriptor shape

| Field               | Type                                              | Notes                                                                                    |
| ------------------- | ------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `result` (required) | `string`                                          | The `result:` value, parsed through the Tasty DSL.                                       |
| `args`              | `string[]` \| `Record<string, FunctionParameter>` | Ordered parameters. Array form lists bare names; object form maps names to type/default. |
| `returns`           | `string`                                          | Optional type of the whole result, e.g. `'<length>'`. Another result is invalid.         |
| `$name` keys        | `string \| number`                                | Any `$name` key declares a local variable `--name` (value parsed).                       |

A `FunctionParameter` is one of: `true` (bare param), a string CSS type shorthand (`'<length>'` or `'<length> | auto'`), or `{ syntax?: string; default?: string | number }`. A `default` must have the type of its `syntax`: the browser drops a function with `default: 'inherit'` for a `<color>`.

Functions can also be registered with the [`useFunction`](react-api.md#usefunction) style function or globally via [`configure({ functions })`](configuration.md#functions) (the same map also accepts bare-key parse functions).

> `@function` is permanent — injected once and never cleaned up, like `@counter-style`. It is an experimental CSS feature ([Chrome 139+](https://developer.mozilla.org/en-US/docs/Web/CSS/@function)); unsupported browsers safely ignore the native rule, so use it as progressive enhancement — or enable the [`configure({ polyfills: { functions: true } })`](configuration.md#polyfills) inline polyfill to expand `$$name(...)` calls into plain CSS for full cross-browser support.
