# Methodology

This page says how to structure a set of Tasty components: which element owns a state, what a component lets others change, and how to extend one. The patterns are recommendations, and Tasty works without them. The API and its syntax are in [React API](react-api.md).

---

## Component architecture: root + sub-elements

### The model

A Tasty component has a **root element** and any number of **sub-elements**. The root owns the states, and the sub-elements follow them.

```tsx
const Alert = tasty({
  styles: {
    padding: '3x',
    fill: { _: '#surface', 'type=danger': '#danger.10' },
    border: { _: '1bw solid #border', 'type=danger': '1bw solid #danger' },
    radius: '1r',

    Icon: {
      color: { _: '#text-secondary', 'type=danger': '#danger' },
      width: '3x',
      height: '3x',
    },
    Message: {
      preset: 't2',
      color: '#text',
    },
  },
  elements: { Icon: 'span', Message: 'div' },
});
```

`<Alert mods={{ type: 'danger' }}>` puts `data-type="danger"` on the root. The state maps of the root and of all sub-elements read it, so the border and the `Icon` both turn `#danger`.

### How this differs from BEM

In BEM, each element has its own modifier classes:

```html
<!-- BEM: each element carries its own modifier -->
<div class="alert alert--danger">
  <span class="alert__icon alert__icon--danger">!</span>
  <div class="alert__message">Something went wrong</div>
</div>
```

In Tasty, one modifier on the root is enough:

```tsx
<Alert mods={{ type: 'danger' }}>
  <Alert.Icon>!</Alert.Icon>
  <Alert.Message>Something went wrong</Alert.Message>
</Alert>
```

**State flows from the root to the sub-elements.**

### When sub-elements need their own state

Use [`@own(...)`](dsl.md#own--sub-elements-own-state) only when a sub-element has a state that is independent of the root. In a nav, `'@own(:hover)'` matches the one `NavItem` under the pointer, and `'@own(selected)'` the one with `mods={{ selected: true }}`. A plain `selected` reads the root, so it would match all items at once.

### Sub-element or its own component

A sub-element is for a simple part that follows the root's states: a label, an icon, a description, a nav item whose hover only changes its color. Give a part its own `tasty()` component when it is complex on its own:

- it has its own interactive states (hover, press, focus) and many styles, such as a text field's input box, a button, or a list option;
- it renders outside the root, such as a popover in a portal, where the root's sub-element selectors can't reach it.

This keeps customization cheap. All sub-elements of a component share one style chunk, so an extension that changes one sub-element emits the rules of every sub-element again, under a new class. A component's own styles are split into chunks by property group, so an extension emits only the chunks it changes.

Tasty doesn't give each sub-element a chunk of its own, because each chunk is one more class on the root and one more lookup in every render. In a prototype, that made the render of cached styles 18–30% slower with 4 to 8 sub-elements. So you choose the split: make a part that gets customized on its own a component.

How to build one, with a `<part>Styles` prop, `mods` for the root's states, and portals: [Components with Parts](component-parts.md).

---

## styleProps as the public API

`styleProps` lists the styles that a component takes as typed props. They take state maps too, so responsive values need no other API ([Style Props](react-api.md#style-props)).

```tsx
const Space = tasty({
  as: 'div',
  styles: { display: 'flex', flow: 'column', gap: '1x' },
  styleProps: ['flow', 'gap', 'padding', 'fill', 'placeItems', 'placeContent'],
});

// In the app:
<Space flow="row" gap="2x" placeItems="center" />;
```

### Choosing what to expose

Match the props to the component's role, using the [predefined style prop lists](react-api.md#predefined-style-prop-lists) rather than hand-picked arrays:

| Component role                              | Expose                                                                                   |
| ------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Layout containers (`Space`, `Box`, `Grid`)  | `FLOW_STYLES`, plus `DIMENSION_STYLES` or single names such as `padding` and `fill`      |
| Positioned elements (`Button`, `Badge`)     | `POSITION_STYLES`                                                                        |
| Text elements                               | `['color', ...TEXT_STYLES]`                                                              |
| An outer shell or an inner layout to adjust | `OUTER_STYLES` or `INNER_STYLES`                                                         |
| Compound components                         | Typically none: styling happens via sub-elements and [wrapping](#wrapping-and-extension) |

`BASE_STYLES` (`display`, `preset`, …) are [props on every component](react-api.md#always-available-style-props) without being listed.

### The governance trade-off

Expose the props that an app needs for layout and composition. Keep the look (colors, borders, typography) in the component, its variants, or styled wrappers: each prop you expose is one more way to leave the design.

---

## modProps and mods

`modProps` turns modifiers into typed props of the component. Syntax: [React API — Mod Props](react-api.md#mod-props).

### When to use which

| Pattern      | Use when                                                                                                                                |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| `modProps`   | The component has a fixed set of known boolean/string states that drive styles. Provides TypeScript autocomplete and a cleaner JSX API. |
| `mods` prop  | The component needs arbitrary or dynamic modifiers that aren't known at definition time.                                                |
| Both         | Combine `modProps` for the known states and `mods` for ad-hoc overrides.                                                                |
| `styleProps` | Exposing CSS properties (layout, sizing) for customization — different from modifiers.                                                  |

### variants vs modProps

Use `variants` for looks that replace each other (primary, danger, ghost) and `modProps` for states that combine (`isLoading`, `size`):

```tsx
const Button = tasty({
  as: 'button',
  modProps: { isLoading: Boolean, size: ['sm', 'md', 'lg'] as const },
  styles: { padding: { _: '1.5x 3x', 'size=sm': '1x 2x' }, radius: '1r' },
  variants: {
    default: { fill: '#primary', color: '#on-primary' },
    danger: { fill: '#danger', color: '#on-danger' },
  },
});

<Button variant="danger" size="sm" isLoading />;
```

Only variants that render emit CSS. How `variant` is typed and falls back: [React API — Variants](react-api.md#variants).

---

## tokens prop for dynamic values

A value that changes per instance at render time, such as a progress percentage or a user's color, goes in the [`tokens` prop](react-api.md#the-tokens-prop), not in `styles`. It renders as an inline custom property that the styles read, so a new value generates no new CSS.

### When to use tokens vs other mechanisms

| Need                                                                          | Use                                                       | Resolved                                     |
| ----------------------------------------------------------------------------- | --------------------------------------------------------- | -------------------------------------------- |
| Value changes per instance at render time (progress, user color, avatar size) | `tokens` prop (on component)                              | At render, as inline custom properties       |
| The same, for a fixed set of known keys                                       | [`tokenProps`](react-api.md#token-props): typed props     | At render, merged over the `tokens` prop     |
| Value is constant across all instances (card padding, border radius)          | `configure({ tokens })` for `:root` CSS custom properties | As custom properties on `:root`              |
| Value should be inlined at parse time (alias for another token)               | `configure({ replaceTokens })`                            | At parse time, baked into the generated CSS  |
| Value changes based on component state (hover, disabled, breakpoint)          | State map in `styles`                                     | In the generated CSS                         |
| Value changes based on a variant (primary, danger, outline)                   | `variants` option                                         | In the generated CSS of variants that render |

---

## styles prop vs style prop

### styles — Tasty extension mechanism

The `styles` prop takes all that a component's own styles take: tokens, units, state maps, and sub-element keys.

```tsx
<Card styles={{ padding: '6x', Title: { color: '#danger' } }} />
```

In a design system, **create a styled wrapper instead**:

```tsx
// Preferred: create a styled wrapper
const LargeCard = tasty(Card, {
  styles: { padding: '6x', Title: { color: '#danger' } },
});

<LargeCard />;
```

Such a wrapper is:

- **Fast** — the styles object is defined once at module level, so Tasty merges and computes it once instead of on every render
- **Extendable** — another wrapper can extend `LargeCard`
- **Inspectable** — give it a `qa` (`tasty(Card, { qa: 'LargeCard', styles })`) and it appears as `data-qa="LargeCard"` in the DOM; React DevTools shows it as `TastyWrappedComponent(…)` around the base's name, and it is searchable in code
- **Lint-friendly** — the ESLint plugin's `no-styles-prop` rule flags direct usage

Keep the `styles` prop for prototypes and for the rare case where a wrapper is impractical.

### style — React inline styles (escape hatch)

The `style` prop is React's inline style, without tokens, units, or state maps:

```tsx
<Card style={{ marginTop: 16 }} />
```

Use it only for a library that gives you inline styles, such as one that positions a popover. `tasty/no-style-prop` flags it on Tasty components.

---

## Wrapping and extension

`tasty(Base, { styles })` creates a component that has the styles of `Base` with yours merged in. The extension can also declare its own `styleProps`, `modProps`, `tokenProps`, `variants`, and `elements`, and it keeps the base's sub-elements — see [React API — Extend an existing component](react-api.md#extend-an-existing-component).

A state map without the default state `_` extends the base's map for that property (its states are kept, the child adds or overrides some); a map with `_` replaces it. See [Style DSL — Extending vs. Replacing State Maps](dsl.md#extending-vs-replacing-state-maps) for `'@inherit'`, and [Resetting Properties](dsl.md#resetting-properties-with-null-and-false) for `null` and `false`.

### Make your component extendable

`tasty(Base, …)` renders `Base` with the merged styles in its `styles` prop. A `tasty()` component takes that prop already. A component you write as a function takes it only if you give it one: accept `styles` and pass it to the root `tasty()` element.

```tsx
import { tasty } from '@tastyle/react';
import type { BaseProps } from '@tastyle/react';

const SearchElement = tasty({
  styles: { display: 'flex', gap: '1x', Input: { flexGrow: 1 } },
  elements: { Input: 'input' },
});

// BaseProps has `styles`, `mods`, `tokens` and `qa`: passing them on to the
// root lets an extension reach it.
interface SearchProps extends BaseProps {
  placeholder?: string;
}

export function Search({ placeholder, ...props }: SearchProps) {
  return (
    <SearchElement {...props}>
      <SearchElement.Input placeholder={placeholder} />
    </SearchElement>
  );
}

// Search takes `styles`, so these reach its root and its Input.
const WideSearch = tasty(Search, {
  styles: { width: '100%', Input: { fill: '#surface' } },
});
```

If `Search` didn't pass `styles` on, `tasty(Search, …)` would still render, but its styles would never reach the DOM.

### Styling non-Tasty components or string tags

A component that doesn't take `styles`, such as Next.js `Link` or React Aria's `Group`, and a plain DOM tag get their styles through the options-only form, `tasty({ as: Component, styles })`, which renders a class name: [React API — Style a third-party component or a tag](react-api.md#style-a-third-party-component-or-a-tag).

#### Why there is no `className` fallback

`tasty(Component, …)` with a component that doesn't take `styles`, such as React Aria's `Group`, renders it without the styles, and nothing warns. That is by design: the wrapper can't fix it by rendering a class name instead.

- **An extension is a merge.** `tasty(Card, { styles })` merges its styles into `Card`'s, with [extend and replace modes](dsl.md#extending-vs-replacing-state-maps), `'@inherit'` and `null`. `Card` then renders the result in one pass, as rules whose states exclude each other. A class name can only add rules on top: it can't replace a state map or remove a style.
- **Two sets of classes on one element conflict.** Every Tasty rule has the same specificity, because states sit inside `:where()`: `.t1.t1:where(:hover)` weighs as much as `.t2.t2`. Between the base's classes and an extension's, the rule that comes later in the stylesheet wins. That depends on which class the page inserted first, not on which one is the extension.
- **The wrapper can't tell the two kinds of component apart.** A component of yours that passes `styles` to its root (see [Make your component extendable](#make-your-component-extendable)) is a plain function, like a third-party one. A fallback to a class name, or a warning, would treat both alike and break or flag the one that works.

A component that renders Tasty's classes, `data-*` attributes and custom properties on a component that has no Tasty styles of its own is `tasty({ as: Component })`, so use that.

### When to use styleProps vs wrapping

If the component has the styles you need as `styleProps`, use them:

```tsx
<Card padding="2x" gap="1x" />
```

Wrap it for anything else, such as other colors, states, or styles of sub-elements:

```tsx
const DangerCard = tasty(Card, {
  styles: {
    border: '1bw solid #danger',
    Title: { color: '#danger' },
  },
});
```

---

## How configuration simplifies components

`configure()` moves what every component would repeat into one definition:

- **State aliases.** Components write `padding: { _: '4x', '@mobile': '2x' }` instead of `'@media(w < 768px)'` in every map, so a breakpoint changes in one place. [Defining state aliases](design-system.md#defining-state-aliases)
- **Recipes.** `recipe: 'card'` replaces the padding, fill, radius and border that every card-like component would repeat. [Creating recipes](design-system.md#creating-recipes)
- **Design tokens.** Components use `$card-padding` instead of `4x`. A token can have a state map, so it can follow the theme. [Designing your token vocabulary](design-system.md#designing-your-token-vocabulary)

---

## Best practices

### Do

- **Create styled wrappers** instead of passing `styles` directly — faster, composable, inspectable ([why](#styles--tasty-extension-mechanism))
- **Use design tokens and custom units** (`#text`, `2x`, `1r`) instead of raw CSS values, and **semantic transition names** (`transition: 'theme'`) instead of CSS properties, without a duration so the motion tokens apply
- **Use the `elements` option** to declare typed sub-components for compound components
- **Use `styleProps`** to define what product engineers can customize, **`modProps`** for known modifier states, and **`tokenProps`** for known token keys
- **Use the `tokens` prop** for ad-hoc or dynamic per-instance token values (progress, user color)
- **Use modifiers** (`mods` or `modProps`) for state-driven style changes instead of runtime `styles` prop changes

### Avoid

- **Raw CSS values when tokens exist**: `fill: 'oklch(55% 0.25 265)'` instead of `fill: '#primary'`. `tasty/no-raw-color-values` and `tasty/consistent-token-usage` flag raw values.
- **CSS property names when Tasty alternatives exist**: `backgroundColor`, `borderRadius`, `flexDirection` instead of `fill`, `radius`, `flow`. Tasty's properties are shorter and simpler to override ([recommended props](styles.md#recommended-props)); `tasty/prefer-shorthand-property` flags the native ones.
- **The `style` prop** for your own styling: it bypasses tokens, units, and state maps. Create a styled wrapper instead.
- **Manual `data-element` attributes** on a compound component's parts, where `elements` would give typed sub-components (`<Card.Title>`) with `mods` support ([Sub-element Styling](react-api.md#sub-element-styling)).
- **Changing the `styles` prop at runtime**, below.

#### Changing styles prop at runtime

```tsx
// Bad: styles object changes every render
<Card styles={{ padding: isCompact ? '2x' : '4x' }} />

// Good: use modifiers via modProps
<Card isCompact={isCompact} />

// Or via mods object
<Card mods={{ isCompact }} />

// In the component definition:
const Card = tasty({
  modProps: ['isCompact'] as const,
  styles: {
    padding: { _: '4x', isCompact: '2x' },
  },
});
```

Modifiers are compiled into exclusive selectors once. A `styles` object that stays the same between renders (a module-level constant or a memoized object) is merged and computed once, but a new object on every render is merged and computed on every render, and each new value generates and injects new CSS. `tasty/no-styles-prop` and `tasty/no-runtime-styles-mutation` flag these patterns.

---

## Learn more

- **[React API](react-api.md)** — `tasty()` factory, component props, variants, sub-elements, style functions
- **[Components with Parts](component-parts.md)** — Sub-elements, part components, portals, restyling
- **[Building a Design System](design-system.md)** — Practical guide to building a DS layer with Tasty
- **[Style DSL](dsl.md)** — State maps, tokens, units, extending semantics
