# Methodology

State maps keep a property’s branches from fighting. This guide applies the same goal to component architecture: keep state ownership explicit, expose intentional public APIs, and make extension predictable as a component system grows.

The patterns are recommended rather than required. Tasty works without them, but they help design-system teams carry its state-resolution guarantees across roots, sub-elements, typed props, tokens, and styled wrappers.

---

## Component architecture: root + sub-elements

This model matters most for design-system authors and platform teams building reusable, stateful components. It turns Tasty's selector guarantees into a component architecture that stays predictable as states, variants, and compound parts accumulate.

### The model

Every Tasty component has a **root element** and zero or more **sub-elements**. The root owns the state context. Sub-elements participate in the same context by default.

```tsx
const Alert = tasty({
  styles: {
    padding: '3x',
    fill: { '': '#surface', 'type=danger': '#danger.10' },
    border: { '': '1bw solid #border', 'type=danger': '1bw solid #danger' },
    radius: '1r',

    Icon: {
      color: { '': '#text-secondary', 'type=danger': '#danger' },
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

Use `@own(...)` when a sub-element should react to its own state rather than the root's:

```tsx
const Nav = tasty({
  styles: {
    NavItem: {
      color: {
        '': '#text',
        '@own(:hover)': '#primary',
        '@own(:focus-visible)': '#primary',
        selected: '#primary',
      },
    },
  },
  elements: { NavItem: 'a' },
});
```

Here, `:hover` and `:focus-visible` belong to the individual `NavItem` being hovered, not the root `Nav`. But `selected` is still a root-level modifier — a parent component controls which item is selected.

The default (root state context) is the right choice most of the time. Use `@own()` only when the sub-element has interactive states that are independent of the root.

### Sub-element or its own component

A sub-element is for a simple part that follows the root's states: a label, an icon, a description, a nav item whose hover only changes its color. Give a part its own `tasty()` component when it is complex on its own:

- it has its own interactive states (hover, press, focus) and many styles, such as a text field's input box, a button, or a list option;
- it renders outside the root, such as a popover in a portal, where the root's sub-element selectors can't reach it.

This keeps customization cheap. All sub-elements of a component share one style chunk, so an extension that changes one sub-element emits the rules of every sub-element again, under a new class. A component's own styles are split into chunks by property group, so an extension emits only the chunks it changes.

Sub-elements share one chunk by design. Each chunk is one more class on the root, with its own cache key, cache lookup and injection on every render. A chunk per sub-element would emit only the sub-element that changed, but the root would carry a class per styled sub-element, and every render would pay for them. In a prototype, rendering styles that were already cached got 18–30% slower with 4 to 8 sub-elements; only the first render of a new variant got faster. Components render the same styles far more often than they meet new ones, so the split is left to you: a part that gets customized on its own becomes its own component, with its own chunks.

Take the part's styles as a `<part>Styles` prop and pass it to the part. `tasty(Component, …)` merges every option whose name ends in `Styles` with the instance's value, as it merges `styles`:

```tsx
import { tasty } from '@tenphi/tasty';
import type { BaseProps, Styles } from '@tenphi/tasty';

// The label and the hint only follow the root: sub-elements.
const TextFieldElement = tasty({
  styles: {
    display: 'flex',
    flow: 'column',
    gap: '.5x',
    Label: { preset: 't3', color: '#text' },
    Hint: { preset: 't3', color: '#text-secondary' },
  },
  elements: { Label: 'label', Hint: 'div' },
});

// The input box has its own hover and focus states: its own component.
const InputBox = tasty({
  styles: {
    display: 'flex',
    padding: '1x 1.5x',
    radius: '1r',
    fill: '#surface',
    border: {
      '': '1bw solid #border',
      ':hover': '1bw solid #text-secondary',
      ':focus-within': '1bw solid #primary',
    },
    Input: { flexGrow: 1, preset: 't3', fill: '#clear', border: 'none' },
  },
  elements: { Input: 'input' },
});

interface TextFieldProps extends BaseProps {
  label: string;
  hint?: string;
  inputBoxStyles?: Styles;
}

export function TextField({
  label,
  hint,
  inputBoxStyles,
  ...props
}: TextFieldProps) {
  return (
    <TextFieldElement {...props}>
      <TextFieldElement.Label>{label}</TextFieldElement.Label>
      <InputBox styles={inputBoxStyles}>
        <InputBox.Input />
      </InputBox>
      {hint ? <TextFieldElement.Hint>{hint}</TextFieldElement.Hint> : null}
    </TextFieldElement>
  );
}

// Only the input box's appearance rules are emitted again.
const PillTextField = tasty(TextField, {
  inputBoxStyles: { radius: 'round' },
});
```

A part that is its own component no longer sees the root's states. When one of its styles depends on a root state, such as `disabled`, pass that state to it as `mods`.

The linter agrees: `tasty/no-styles-prop` (from `@tenphi/eslint-plugin-tasty` 1.23) allows a component to pass on a `styles` or `*Styles` prop it received, as `TextField` passes `inputBoxStyles` to `InputBox`.

---

## styleProps as the public API

`styleProps` define which CSS properties a component exposes as typed React props. They are the primary mechanism for product engineers to customize a component without breaking its design constraints.

```tsx
const Space = tasty({
  as: 'div',
  styles: { display: 'flex', flow: 'column', gap: '1x' },
  styleProps: ['flow', 'gap', 'padding', 'fill', 'placeItems', 'placeContent'],
});

// Product engineer uses it:
<Space flow="row" gap="2x" padding="4x" placeItems="center">
```

Style props accept state maps, so responsive values work through the same API:

```tsx
<Space
  flow={{ '': 'column', '@tablet': 'row' }}
  gap={{ '': '2x', '@tablet': '4x' }}
>
```

### Choosing what to expose

Tasty exports predefined style prop lists that group properties by role. Use them instead of hand-picking arrays:

| Preset             | Properties                                                                                                                                                                            | Typical use                                   |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| `FLOW_STYLES`      | flow, gap, columnGap, rowGap, align, justify, place, placeItems, placeContent, alignItems, alignContent, justifyItems, justifyContent, gridColumns, gridRows, gridTemplate, gridAreas | Layout containers (`Space`, `Grid`)           |
| `POSITION_STYLES`  | gridArea, gridColumn, gridRow, order, placeSelf, alignSelf, justifySelf, zIndex, physical/logical margin, inset, scroll margin/padding, position                                      | Positioned elements (`Button`, `Badge`)       |
| `DIMENSION_STYLES` | width, height, blockSize, inlineSize, flexBasis, flexGrow, flexShrink, flex                                                                                                           | Sized elements                                |
| `COLOR_STYLES`     | color, fill, fade, image                                                                                                                                                              | Color-customizable elements                   |
| `BLOCK_STYLES`     | padding, blockPadding, inlinePadding, overflow, scrollbar, textAlign, border, blockBorder, inlineBorder, radius, shadow, outline                                                      | Block-level containers                        |
| `TEXT_STYLES`      | textTransform, fontWeight, fontStyle                                                                                                                                                  | Text elements                                 |
| `CONTAINER_STYLES` | All of the above combined (+ BASE_STYLES)                                                                                                                                             | Fully flexible containers                     |
| `OUTER_STYLES`     | POSITION_STYLES + DIMENSION_STYLES + block outer (border, radius, shadow, outline)                                                                                                    | Components whose outer shell is customizable  |
| `INNER_STYLES`     | BASE_STYLES + COLOR_STYLES + block inner (padding, overflow, scrollbar) + FLOW_STYLES                                                                                                 | Components whose inner layout is customizable |

```tsx
import { tasty, FLOW_STYLES, POSITION_STYLES } from '@tenphi/tasty';

const Space = tasty({
  as: 'div',
  styles: { display: 'flex', flow: 'column', gap: '1x' },
  styleProps: FLOW_STYLES,
});

const Button = tasty({
  as: 'button',
  styles: { padding: '1.5x 3x', fill: '#primary', radius: true },
  styleProps: POSITION_STYLES,
});
```

You can also combine presets or mix them with individual properties:

```tsx
styleProps: [...FLOW_STYLES, ...DIMENSION_STYLES, 'fill'],
```

Match the preset to the component's role:

- **Layout containers** (`Space`, `Box`, `Grid`) — `FLOW_STYLES`, optionally with `DIMENSION_STYLES`
- **Positioned elements** (`Button`, `Badge`) — `POSITION_STYLES`
- **Text elements** — `['color', ...TEXT_STYLES]`

`BASE_STYLES` (`display`, `font`, `preset`, `hide`, `whiteSpace`, `opacity`, `transition`) are accepted as props on every component without being listed; extend that set app-wide with [`configure({ baseStyleProps })`](configuration.md#base-style-props).

- **Compound components** — typically none; styling happens via sub-elements and extension

### The governance trade-off

Exposing every CSS property as a prop defeats the purpose of a design system. The more props a component exposes, the more ways product engineers can deviate from the intended design. A good rule of thumb: expose props that product engineers _need_ to adjust for layout and composition, and keep visual identity (colors, borders, typography) controlled through the component definition, variants, or styled wrappers.

---

## modProps and mods

`modProps` expose modifier keys as top-level component props — the modifier equivalent of `styleProps`. Use them when a component has a fixed set of known state modifiers.

```tsx
const Card = tasty({
  modProps: {
    isLoading: Boolean,
    isSelected: Boolean,
  },
  styles: {
    fill: { '': '#surface', isLoading: '#surface.5' },
    border: { '': '1bw solid #outline', isSelected: '2bw solid #primary' },
  },
});

// Clean prop API — no mods object needed
<Card isLoading isSelected>
  Content
</Card>;
```

### When to use which

| Pattern      | Use when                                                                                                                                |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| `modProps`   | The component has a fixed set of known boolean/string states that drive styles. Provides TypeScript autocomplete and a cleaner JSX API. |
| `mods` prop  | The component needs arbitrary or dynamic modifiers that aren't known at definition time.                                                |
| Both         | Combine `modProps` for the known states and `mods` for ad-hoc overrides. Mod props take precedence.                                     |
| `styleProps` | Exposing CSS properties (layout, sizing) for customization — different from modifiers.                                                  |

### Typed modProps vs array form

The object form gives precise TypeScript types using JS constructors (`Boolean`, `String`, `Number`) or enum arrays:

```tsx
const Button = tasty({
  modProps: {
    isLoading: Boolean,
    size: ['small', 'medium', 'large'] as const,
  },
  // ...
});

// TypeScript knows: isLoading?: boolean, size?: 'small' | 'medium' | 'large'
```

The array form is simpler but types all values as `ModValue`:

```tsx
modProps: ['isLoading', 'isSelected'] as const,
```

For the full API reference, see [React API — Mod Props](react-api.md#mod-props).

### variants vs modProps

Use `variants` for looks that replace each other (primary, danger, ghost) and `modProps` for states that combine (`isLoading`, `size`):

```tsx
const Button = tasty({
  as: 'button',
  modProps: { isLoading: Boolean, size: ['sm', 'md', 'lg'] as const },
  styles: { padding: { '': '1.5x 3x', 'size=sm': '1x 2x' }, radius: '1r' },
  variants: {
    default: { fill: '#primary', color: '#on-primary' },
    danger: { fill: '#danger', color: '#on-danger' },
  },
});

<Button variant="danger" size="sm" isLoading />;
```

`variant` is typed from the variant keys, the `default` variant applies when no `variant` prop is passed (set the `variant` option, as in `variant: 'danger'`, to fall back to another one), and only variants that render emit CSS. See [React API — Variants](react-api.md#variants).

---

## tokens prop for dynamic values

Every Tasty component accepts a `tokens` prop that renders as inline CSS custom properties on the element. This is the mechanism for per-instance dynamic values.

```tsx
const ProgressBar = tasty({
  styles: {
    width: '100%',
    height: '1x',
    fill: '#surface',
    Bar: {
      width: '$progress',
      height: '100%',
      fill: '#primary',
      transition: 'width',
    },
  },
  elements: { Bar: 'div' },
});

// Usage: the progress value comes from a prop, not from styles
<ProgressBar tokens={{ $progress: `${percent}%` }} />;
```

The `tokens` prop sets `style="--progress: 75%"` on the DOM element. The `$progress` reference in styles maps to `var(--progress)`, so the bar width updates without regenerating any CSS.

### When to use tokens vs other mechanisms

| Need                                                                          | Use                                                       |
| ----------------------------------------------------------------------------- | --------------------------------------------------------- |
| Value changes per instance at render time (progress, user color, avatar size) | `tokens` prop (on component)                              |
| Value is constant across all instances (card padding, border radius)          | `configure({ tokens })` for `:root` CSS custom properties |
| Value should be inlined at parse time (alias for another token)               | `configure({ replaceTokens })`                            |
| Value changes based on component state (hover, disabled, breakpoint)          | State map in `styles`                                     |
| Value changes based on a variant (primary, danger, outline)                   | `variants` option                                         |

Design tokens (via `configure({ tokens })`) are injected as CSS custom properties on `:root`. Replace tokens (via `configure({ replaceTokens })`) are resolved at parse time and baked into the generated CSS. The `tokens` prop on components is resolved at render time via inline CSS custom properties. Use design tokens for design-system constants, replace tokens for value aliases, and the `tokens` prop for truly dynamic per-instance values.

### tokenProps

`tokenProps` expose token keys as top-level component props — the token equivalent of `styleProps` and `modProps`. Use them when a component has a fixed set of known dynamic token values.

#### Array form

Prop names are plain camelCase identifiers. Names ending in `Color` map to `#` color tokens; everything else maps to `$` custom property tokens:

```tsx
const ProgressBar = tasty({
  tokenProps: ['progress', 'accentColor'] as const,
  styles: { width: '$progress', fill: '#accent' },
});

// Clean prop API — no tokens object needed
<ProgressBar progress="75%" accentColor="#purple" />;

// Conversion:
//   'progress'    → $progress    → --progress
//   'accentColor' → #accent      → --accent-color
```

#### Object form

Keys are prop names; values are `$`/`#`-prefixed token keys. No suffix convention needed — the prefix in the value is explicit:

```tsx
const Card = tasty({
  tokenProps: {
    size: '$card-size',
    color: '#card-accent',
  },
  styles: { padding: '$card-size', fill: '#card-accent' },
});

<Card size="4x" color="#purple" />;
```

#### Merge order

When all three token sources are present, values merge with increasing priority:

1. `tokens` option in `tasty({...})` — default tokens (lowest)
2. `tokens` prop on the component instance — runtime overrides
3. `tokenProps`-derived values — highest priority (explicit named props win)

The `tokens` prop remains available for ad-hoc or dynamic tokens alongside `tokenProps`.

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
- **Inspectable** — give it a `qa` (`tasty(Card, { qa: 'LargeCard', styles })`) and it appears as `data-qa="LargeCard"` in the DOM; React DevTools shows it as `TastyWrappedComponent(…)` around the base's name
- **Lint-friendly** — the ESLint plugin's `no-styles-prop` rule flags direct usage

The `styles` prop exists as an escape hatch — for prototyping, one-off overrides during development, or cases where wrapping is impractical. It should not be the default way product engineers customize components.

### style — React inline styles (escape hatch)

The `style` prop is standard React `CSSProperties`. It bypasses Tasty entirely — no tokens, no units, no state maps:

```tsx
<Card style={{ marginTop: 16 }} />
```

Reserve `style` for third-party library integration where you need to set CSS properties that Tasty does not control (e.g. a library that reads inline `style` for positioning). Never use `style` as a styling mechanism for your own components.

See [Best practices](#best-practices) below for the full list of do's and don'ts.

---

## Wrapping and extension

`tasty(Base, { styles })` is the primary extension mechanism. It creates a new component whose styles are merged with the base component's styles. The extension can also declare its own `styleProps`, `modProps`, `tokenProps`, `variants`, and `elements`, and it keeps the base's sub-elements — see [React API — Extend an existing component](react-api.md#extend-an-existing-component).

```tsx
import { Button } from 'my-ds';

const DangerButton = tasty(Button, {
  styles: {
    fill: { '': '#danger', ':hover': '#danger-hover' },
    color: '#danger-text',
  },
});
```

### Make your component extendable

`tasty(Base, …)` renders `Base` with the merged styles in its `styles` prop. A `tasty()` component takes that prop already. A component you write as a function takes it only if you give it one: accept `styles` and pass it to the root `tasty()` element.

```tsx
import { tasty } from '@tenphi/tasty';
import type { BaseProps } from '@tenphi/tasty';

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

### Extend mode vs replace mode

Merge behavior depends on whether the child provides a `''` (default) key in a state map:

- **No `''` key** — extend mode: parent states are preserved, child adds or overrides specific states
- **Has `''` key** — replace mode: child defines everything from scratch for that property

```tsx
// Extend: adds `loading` state, overrides `disabled`, keeps parent's '' and ':hover'
tasty(Button, {
  styles: {
    fill: {
      loading: '#yellow',
      disabled: '#gray.20',
    },
  },
});

// Replace: provides '' key, so parent's fill states are dropped entirely
tasty(Button, {
  styles: {
    fill: {
      '': '#danger',
      ':hover': '#danger-hover',
    },
  },
});
```

For full details on merge semantics, `@inherit`, `null`, and `false` tombstones, see [Style DSL — Extending vs. Replacing State Maps](dsl.md#extending-vs-replacing-state-maps).

### Styling non-Tasty components or string tags

`tasty(Component, { ... })` always forwards every prop to `Component`, which means `Component` must take `styles` (see [Make your component extendable](#make-your-component-extendable)). To apply styles to a third-party component (Next.js `Link`, `react-router`'s `Link`, Radix primitives, MUI, etc.) or to a plain DOM tag, use the options-only form with `as`:

```tsx
import NextLink from 'next/link';

const Link = tasty({
  as: NextLink,
  styles: {
    color: { '': '#accent-text', ':hover': '#text' },
    textDecoration: 'underline',
  },
  styleProps: ['padding'],
});

const Span = tasty({
  as: 'span',
  styles: { preset: 'strong' },
});

<Link href="/blog" padding="1x">
  Blog
</Link>;
```

The wrapped component only needs to forward `className` (and ideally `style` and `ref`) to its underlying DOM node. Tasty-specific props (`qa`, `qaVal`, `mods`, `tokens`, and any `styleProps`/`modProps`/`tokenProps` you declared) are consumed by the wrapper and converted to `data-*` attributes or CSS custom properties — they never leak to the DOM. `isDisabled`, `isHidden`, and `isChecked` set `data-disabled`, `data-hidden`, and `data-checked`, and the component gets them under their own names, as React Aria components expect; on a DOM tag they become `disabled`, `hidden`, and `checked`.

#### Why there is no `className` fallback

`tasty(Component, …)` with a component that doesn't take `styles`, such as React Aria's `Group`, renders it without the styles, and nothing warns. That is by design: the wrapper can't fix it by rendering a class name instead.

- **An extension is a merge.** `tasty(Card, { styles })` merges its styles into `Card`'s, with [extend and replace modes](#extend-mode-vs-replace-mode), `@inherit` and `null` tombstones. `Card` then renders the result in one pass, as rules whose states exclude each other. A class name can only add rules on top: it can't replace a state map or remove a style.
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

This is preferred over `<Card styles={{ border: '1bw solid #danger' }}>` because:

1. The styles live in one module-level definition instead of being rebuilt inside render
2. `DangerCard` can be extended further by others
3. It is searchable in code, and carries `data-qa` in the DOM once you give it a `qa`
4. The ESLint `no-styles-prop` rule encourages this pattern

A wrapper keeps the base's sub-element components, typed: `DangerCard.Title` is `Card.Title`, so `<DangerCard><DangerCard.Title>…</DangerCard.Title></DangerCard>` works. The wrapper's `Title` styles apply to it, because they target `[data-element="Title"]`.

---

## How configuration simplifies components

Tasty's `configure()` is not just setup — it directly reduces the complexity of every component in the system.

### State aliases eliminate repetition

Without aliases, every component inlines the full query:

```tsx
// Without aliases
padding: { '': '4x', '@media(w < 768px)': '2x' },
flow: { '': 'row', '@media(w < 768px)': 'column' },
```

With aliases:

```tsx
// With aliases
padding: { '': '4x', '@mobile': '2x' },
flow: { '': 'row', '@mobile': 'column' },
```

The alias is defined once. If the breakpoint changes from `768px` to `640px`, you update one line in `configure()` and every component adjusts.

### Recipes extract repeated patterns

Without recipes, every card-like component repeats the same base styles:

```tsx
// Without recipes — repeated in Card, ProfileCard, SettingsPanel, ...
styles: {
  padding: '4x',
  fill: '#surface',
  radius: '1r',
  border: true,
  // ...component-specific styles
}
```

With recipes:

```tsx
// With recipes
styles: {
  recipe: 'card',
  // ...component-specific styles only
}
```

The recipe encapsulates the shared pattern. Change `card`'s radius from `1r` to `2r` and every component using it updates.

### Design tokens enforce consistency

```tsx
configure({
  tokens: {
    '$card-padding': '4x',
    '$input-height': '5x',
  },
});
```

Components use `$card-padding` instead of hardcoding `4x`. If the DS team decides to change card padding, the token is the single source of truth. Tokens support state maps for theme-aware values. Token values are parsed through the Tasty DSL, so you can use units (`4x`), color syntax (`#purple`), and other DSL features in token definitions.

See [Configuration](configuration.md) for the full `configure()` API.

---

## Best practices

### Do

- **Create styled wrappers** instead of passing `styles` directly — faster, composable, inspectable
- **Use design tokens and custom units** (`#text`, `2x`, `1r`) instead of raw CSS values
- **Use semantic transition names** (`transition: 'theme'`) instead of listing CSS properties; omit the duration to use the motion tokens
- **Use `elements` prop** to declare typed sub-components for compound components
- **Use `styleProps`** to define what product engineers can customize
- **Use `modProps`** to expose known modifier states as clean component props
- **Use `tokenProps`** to expose known token keys as clean component props
- **Use `tokens` prop** for ad-hoc or dynamic per-instance token values (progress, user color)
- **Use modifiers** (`mods` or `modProps`) for state-driven style changes instead of runtime `styles` prop changes

### Avoid

### Using raw CSS values when tokens exist

```tsx
// Bad: hardcoded color
fill: 'oklch(55% 0.25 265)',

// Good: token reference
fill: '#primary',
```

Tokens ensure consistency across components and make theme changes a one-line update. The recommended lint config flags this with `tasty/no-raw-color-values` and `tasty/consistent-token-usage`.

### Using CSS property names when Tasty alternatives exist

```tsx
// Bad: raw CSS properties
backgroundColor: '#fff',
borderRadius: '4px',
flexDirection: 'column',

// Good: Tasty shorthands
fill: '#surface',
radius: '1r',
flow: 'column',
```

Tasty's enhanced properties provide concise syntax, better composability, and simpler overrides. See [recommended props](styles.md#recommended-props) for the full mapping. `tasty/prefer-shorthand-property` flags the native spellings.

### Changing styles prop at runtime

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
    padding: { '': '4x', isCompact: '2x' },
  },
});
```

Modifiers are compiled into exclusive selectors once. A `styles` object that stays the same between renders (a module-level constant or a memoized object) is merged and computed once, but a new object on every render is merged and computed on every render, and each new value generates and injects new CSS. `tasty/no-styles-prop` and `tasty/no-runtime-styles-mutation` flag these patterns.

### Overusing style prop

```tsx
// Bad: bypassing Tasty for custom styling
<Button style={{ backgroundColor: 'red', padding: '12px 24px' }} />;

// Good: create a styled wrapper
const DangerButton = tasty(Button, {
  styles: { fill: '#danger', padding: '1.5x 3x' },
});
```

The `style` prop bypasses tokens, units, and state maps. It should only be used for third-party library integration. `tasty/no-style-prop` flags it on Tasty components.

### Skipping elements for compound components

```tsx
// Less ideal: manual data-element attributes
<Card>
  <div data-element="Title">Card Title</div>
  <div data-element="Content">Card content</div>
</Card>;

// Better: declare elements for typed sub-components
const Card = tasty({
  styles: {
    Title: { preset: 'h3', color: '#primary' },
    Content: { preset: 't2', color: '#text' },
  },
  elements: { Title: 'h2', Content: 'div' },
});

<Card>
  <Card.Title>Card Title</Card.Title>
  <Card.Content>Card content</Card.Content>
</Card>;
```

The `elements` prop gives you typed sub-components with automatic `data-element` attributes, `mods` support, and better discoverability.

---

## Learn more

- **[Getting Started](getting-started.md)** — Installation, first component, tooling setup
- **[Building a Design System](design-system.md)** — Practical guide to building a DS layer with Tasty
- **[Style DSL](dsl.md)** — State maps, tokens, units, extending semantics, keyframes, @property
- **[React API](react-api.md)** — `tasty()` factory, component props, variants, sub-elements, style functions
- **[Configuration](configuration.md)** — Full `configure()` API: tokens, recipes, custom units, style handlers
- **[Style Properties](styles.md)** — Complete reference for all enhanced style properties
- **[Adoption Guide](adoption.md)** — Who should adopt Tasty, incremental phases, what changes for product engineers
