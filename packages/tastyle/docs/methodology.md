# Methodology

State maps keep a property’s branches from fighting. This guide applies the same goal to component architecture: keep state ownership explicit, expose intentional public APIs, and make extension predictable as a component system grows.

The patterns are recommended rather than required. Tasty works without them, but they help design-system teams carry its state-resolution guarantees across roots, sub-elements, typed props, tokens, and styled wrappers. This page is the why and the when; the API and its syntax are in [React API](react-api.md).

---

## Component architecture: root + sub-elements

This model matters most for design-system authors and platform teams building reusable, stateful components. It turns Tasty's selector guarantees into a component architecture that stays predictable as states, variants, and compound parts accumulate.

### The model

Every Tasty component has a **root element** and zero or more **sub-elements**. The root owns the state context. Sub-elements participate in the same context by default.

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

When `<Alert mods={{ type: 'danger' }}>` is rendered, the root gets `data-type="danger"` and **all** sub-elements react to it through their state maps. The `Icon` turns `#danger`, the border changes — from a single modifier on the root.

### How this differs from BEM

BEM organizes CSS around blocks, elements, and modifiers. Each element applies its own modifier classes independently:

```html
<!-- BEM: each element carries its own modifier -->
<div class="alert alert--danger">
  <span class="alert__icon alert__icon--danger">!</span>
  <div class="alert__message">Something went wrong</div>
</div>
```

In BEM, `alert__icon--danger` is a separate class that must be applied to the icon element explicitly. The block modifier `alert--danger` does not automatically propagate to elements — each element needs its own modifier class, and the CSS for each element+modifier combination is written separately.

In Tasty, sub-elements inherit the root's state context automatically:

```tsx
<Alert mods={{ type: 'danger' }}>
  <Alert.Icon>!</Alert.Icon>
  <Alert.Message>Something went wrong</Alert.Message>
</Alert>
```

One `mods` prop on the root. No modifier classes on sub-elements. The CSS for `type=danger` is declared once per property, and every sub-element that references that state key reacts to it.

This is the fundamental design choice: **state flows from root to sub-elements**, not from each element independently.

### When sub-elements need their own state

The default (root state context) is the right choice most of the time. Use [`@own(...)`](dsl.md#own--sub-elements-own-state) only when a sub-element has interactive states that are independent of the root: in a nav, `'@own(:hover)'` belongs to the one `NavItem` being hovered, while `selected` stays a root-level modifier, since a parent component controls which item is selected.

### Sub-element or its own component

A sub-element is for a simple part that follows the root's states: a label, an icon, a description, a nav item whose hover only changes its color. Give a part its own `tasty()` component when it is complex on its own:

- it has its own interactive states (hover, press, focus) and many styles, such as a text field's input box, a button, or a list option;
- it renders outside the root, such as a popover in a portal, where the root's sub-element selectors can't reach it.

This keeps customization cheap. All sub-elements of a component share one style chunk, so an extension that changes one sub-element emits the rules of every sub-element again, under a new class. A component's own styles are split into chunks by property group, so an extension emits only the chunks it changes.

Sub-elements share one chunk by design. Each chunk is one more class on the root, with its own cache key, cache lookup and injection on every render. A chunk per sub-element would emit only the sub-element that changed, but the root would carry a class per styled sub-element, and every render would pay for them. In a prototype, rendering styles that were already cached got 18–30% slower with 4 to 8 sub-elements; only the first render of a new variant got faster. Components render the same styles far more often than they meet new ones, so the split is left to you: a part that gets customized on its own becomes its own component, with its own chunks.

How to build one, with a `<part>Styles` prop, `mods` for the root's states, and portals: [Components with Parts](component-parts.md).

---

## styleProps as the public API

`styleProps` define which CSS properties a component exposes as typed React props. They are the primary mechanism for product engineers to customize a component without breaking its design constraints. They take state maps too, so responsive values go through the same API ([Style Props](react-api.md#style-props)).

```tsx
const Space = tasty({
  as: 'div',
  styles: { display: 'flex', flow: 'column', gap: '1x' },
  styleProps: ['flow', 'gap', 'padding', 'fill', 'placeItems', 'placeContent'],
});

// Product engineer uses it:
<Space flow="row" gap="2x" placeItems="center">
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

Exposing every CSS property as a prop defeats the purpose of a design system. The more props a component exposes, the more ways product engineers can deviate from the intended design. A good rule of thumb: expose props that product engineers _need_ to adjust for layout and composition, and keep visual identity (colors, borders, typography) controlled through the component definition, variants, or styled wrappers.

---

## modProps and mods

`modProps` expose modifier keys as top-level component props — the modifier equivalent of `styleProps`. Use them when a component has a fixed set of known state modifiers. Syntax: [React API — Mod Props](react-api.md#mod-props).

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

Tasty components accept both `styles` and `style`, but they serve very different purposes.

### styles — Tasty extension mechanism

The `styles` prop is processed through the full Tasty pipeline. Tokens, custom units, state maps, sub-element keys — everything works:

```tsx
<Card styles={{ padding: '6x', Title: { color: '#danger' } }} />
```

However, **using `styles` directly is discouraged in design-system code.** The recommended pattern is to create a styled wrapper instead:

```tsx
// Preferred: create a styled wrapper
const LargeCard = tasty(Card, {
  styles: { padding: '6x', Title: { color: '#danger' } },
});

<LargeCard />;
```

Why? Styled wrappers are:

- **Stable** — the style object is defined once at module level, so Tasty merges and computes it once instead of on every render
- **Composable** — another engineer can extend `LargeCard` further
- **Inspectable** — give it a `qa` (`tasty(Card, { qa: 'LargeCard', styles })`) and it appears as `data-qa="LargeCard"` in the DOM; React DevTools shows it as `TastyWrappedComponent(…)` around the base's name, and it is searchable in code
- **Lint-friendly** — the ESLint plugin's `no-styles-prop` rule flags direct usage

The `styles` prop exists as an escape hatch — for prototyping, one-off overrides during development, or cases where wrapping is impractical. It should not be the default way product engineers customize components.

### style — React inline styles (escape hatch)

The `style` prop is standard React `CSSProperties`. It bypasses Tasty entirely — no tokens, no units, no state maps:

```tsx
<Card style={{ marginTop: 16 }} />
```

Reserve `style` for third-party library integration where you need to set CSS properties that Tasty does not control (e.g. a library that reads inline `style` for positioning). Never use `style` as a styling mechanism for your own components; `tasty/no-style-prop` flags it on Tasty components.

---

## Wrapping and extension

`tasty(Base, { styles })` is the primary extension mechanism. It creates a new component whose styles are merged with the base component's styles. The extension can also declare its own `styleProps`, `modProps`, `tokenProps`, `variants`, and `elements`, and it keeps the base's sub-elements — see [React API — Extend an existing component](react-api.md#extend-an-existing-component).

A state map without the default state `_` extends the base's map for that property (its states are kept, the child adds or overrides some); a map with `_` replaces it. See [Style DSL — Extending vs. Replacing State Maps](dsl.md#extending-vs-replacing-state-maps) for `@inherit`, `null`, and `false` tombstones.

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

- **An extension is a merge.** `tasty(Card, { styles })` merges its styles into `Card`'s, with [extend and replace modes](dsl.md#extending-vs-replacing-state-maps), `@inherit` and `null` tombstones. `Card` then renders the result in one pass, as rules whose states exclude each other. A class name can only add rules on top: it can't replace a state map or remove a style.
- **Two sets of classes on one element conflict.** Every Tasty rule has the same specificity, because states sit inside `:where()`: `.t1.t1:where(:hover)` weighs as much as `.t2.t2`. Between the base's classes and an extension's, the rule that comes later in the stylesheet wins. That depends on which class the page inserted first, not on which one is the extension.
- **The wrapper can't tell the two kinds of component apart.** A component of yours that passes `styles` to its root (see [Make your component extendable](#make-your-component-extendable)) is a plain function, like a third-party one. A fallback to a class name, or a warning, would treat both alike and break or flag the one that works.

A component that renders Tasty's classes, `data-*` attributes and custom properties on a component that has no Tasty styles of its own is `tasty({ as: Component })`, so use that.

### When to use styleProps vs wrapping

If the component exposes the properties you need as `styleProps`, use them directly — that is what they are for:

```tsx
// Card exposes padding and gap as styleProps — just use them
<Card padding="2x" gap="1x">
```

Wrapping is for changes that go beyond what `styleProps` expose — overriding colors, adding state mappings, restyling sub-elements:

```tsx
const DangerCard = tasty(Card, {
  styles: {
    border: '1bw solid #danger',
    Title: { color: '#danger' },
  },
});
```

This is preferred over `<Card styles={{ border: '1bw solid #danger' }}>` for the reasons in [styles — Tasty extension mechanism](#styles--tasty-extension-mechanism).

---

## How configuration simplifies components

Tasty's `configure()` is not just setup — it directly reduces the complexity of every component in the system, by moving what each one would repeat into one definition:

- **State aliases eliminate repetition.** Components write `padding: { _: '4x', '@mobile': '2x' }` instead of inlining `'@media(w < 768px)'` in every map. If the breakpoint changes from `768px` to `640px`, you update one line in `configure()` and every component adjusts. [Defining state aliases](design-system.md#defining-state-aliases)
- **Recipes extract repeated patterns.** `recipe: 'card'` replaces the padding, fill, radius and border every card-like component would repeat. Change `card`'s radius from `1r` to `2r` and every component using it updates. [Creating recipes](design-system.md#creating-recipes)
- **Design tokens enforce consistency.** Components use `$card-padding` instead of hardcoding `4x`, so the token is the single source of truth, and a token with a state map is theme-aware. [Designing your token vocabulary](design-system.md#designing-your-token-vocabulary)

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

- **Raw CSS values when tokens exist**: `fill: 'oklch(55% 0.25 265)'` instead of `fill: '#primary'`. Tokens make theme changes a one-line update; `tasty/no-raw-color-values` and `tasty/consistent-token-usage` flag raw values.
- **CSS property names when Tasty alternatives exist**: `backgroundColor`, `borderRadius`, `flexDirection` instead of `fill`, `radius`, `flow`. Tasty's properties are more concise and simpler to override ([recommended props](styles.md#recommended-props)); `tasty/prefer-shorthand-property` flags the native spellings.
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
