# React API

Use `tasty()` to turn state-aware style definitions into normal React components, extend existing Tasty components, and expose typed styling APIs to consumers.

`tasty()` components, `computeStyles()`, and the [style functions](#style-functions) work in React Server Components with no `'use client'` directive. This page is the how; for when to use each API, see [Methodology](methodology.md). For state maps, tokens, units, and extension semantics, see [Style DSL](dsl.md). For global configuration, see [Configuration](configuration.md).

> **Note:** This file was previously named `runtime.md`, where "runtime" meant style computation during rendering, on the server or the client.

---

## Component Creation

### Create a new component

```jsx
import { tasty } from '@tastyle/react';

const Card = tasty({
  as: 'div',
  styles: {
    padding: '4x',
    fill: '#white',
    border: true,
    radius: true,
  },
  styleProps: ['padding', 'fill'],
});

<Card>Hello World</Card>
<Card padding="6x" fill="#gray.05">Custom Card</Card>
```

### Extend an existing component

```jsx
const PrimaryButton = tasty(Button, {
  styles: {
    fill: '#purple',
    color: '#white',
    padding: '2x 4x',
  },
});
```

Style maps merge intelligently — see [Style DSL — Extending vs. Replacing State Maps](dsl.md#extending-vs-replacing-state-maps) for extend mode, replace mode, `@inherit`, `null`, and `false` tombstones.

The extension form takes the same component options as `tasty({ … })`:

```jsx
const ActionCard = tasty(Card, {
  styles: { fill: { _: '#surface', isRaised: '#surface-raised' } },
  styleProps: ['gap'] as const, // gap="2x" becomes a style
  modProps: ['isRaised'] as const, // isRaised becomes a mod (data-is-raised)
  tokenProps: ['accentColor'] as const, // accentColor sets the #accent token
  variants: {
    plain: { border: 0 },
    framed: { border: '2bw #accent' },
  },
  variant: 'framed', // applied when no variant prop is passed
  elements: { Footer: 'footer' },
});

<ActionCard gap="2x" isRaised accentColor="#purple">
  <ActionCard.Title>Kept from Card</ActionCard.Title>
  <ActionCard.Footer>Added here</ActionCard.Footer>
</ActionCard>;
```

The extension turns its own `styleProps`, `modProps`, and `tokenProps` into the `styles`, `mods`, and `tokens` it passes to the base, which renders them as usual: mods as `data-*` attributes, tokens as inline custom properties. Its `styles`, `mods`, and `tokens` options merge under the instance's, key by key, as in `tasty({...})`. Its `variants` merge over its `styles`, and the `variant` prop is still forwarded, so it selects the base's own variants too and accepts either set's names. Both sets share that one prop, so a name only one of them defines leaves the other at its fallback: if `Card` had an `accent` variant, `variant="accent"` would apply it together with `framed`, and `variant="plain"` would leave `Card` on its default. For two independent choices, give one of them its own prop, such as a `modProps` value list. `elements` adds sub-components, and the base's are kept: `ActionCard.Title` is `Card.Title`, and the extension's `Title` styles apply to it, since they target `[data-element="Title"]`. The returned component is typed with all of these props and sub-components.

`tasty(Component, ...)` always wraps `Component` and forwards every prop to it, styles included as the `styles` prop. So `Component` must take `styles`: a `tasty()` component, or your own component that passes `styles` (and `mods`, `tokens`, `qa`) to its root `tasty()` element, as [Methodology — Make your component extendable](methodology.md#make-your-component-extendable) shows. Otherwise the styles never reach the DOM, and the wrapper can't fall back to a class name ([why](methodology.md#why-there-is-no-classname-fallback)). For any other component, use the form below.

### Style a third-party component or a tag

To apply styles to a third-party component (Next.js `Link`, React Aria's `Group`, Radix, MUI) or a string DOM tag via `className`, use the options-only form with `as`:

```jsx
import NextLink from 'next/link';

const Link = tasty({
  as: NextLink,
  styles: {
    color: { _: '#accent-text', ':hover': '#text' },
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

The wrapped component only needs to forward `className` (and ideally `style`/`ref`) to its DOM node. Tasty's own props (`styles`, `mods`, `tokens`, `qa`, `qaVal`, `theme`, `element`) and the props you declared with `styleProps`, `modProps`, or `tokenProps` are consumed by Tasty; mods, `qa`, `qaVal`, `theme`, and `element` reach the DOM only as `data-*` attributes, and tokens only as inline custom properties. The `is*` props set `disabled`, `hidden`, and `checked` and their `data-*` attributes; a component also gets them under their own names, since React Aria components read `isDisabled`.

Props forwarded to the `as` component keep their declared types and requiredness. For example, a component with `position: 'top-right' | 'bottom-left'` accepts those values through `tasty({ as: Component })`; CSS positioning can still be set through `styles.position`. A prop explicitly listed in `styleProps` is consumed as a style value instead. The always-available base style props below are also consumed by Tasty, so keep component-specific prop names separate from those reserved names.

### The `theme`, `className`, and `style` options

Both forms take them, and the instance's values go on top:

- **`theme`** sets a default `theme` mod: `tasty({ theme: 'dark' })` renders `data-theme="dark"`, so `theme=dark` states match. The instance's `theme`, `mods`, and mod props override it.
- **`className` and `style`** are for a third-party library that targets a class or needs inline styles. The option's class comes before the instance's, and its style merges under the instance's, key by key. Where the component takes a function as `className`, as React Aria's do, the option and the prop can both be functions, and Tasty adds the other classes to what they return. Put your own CSS in `styles` and dynamic values in `tokens`: a class or an inline style skips states, tokens, and the extension merge. `tasty/no-classname-prop` and `tasty/no-style-prop` flag these options, as they flag the props ([`style` as an escape hatch](methodology.md#style--react-inline-styles-escape-hatch)).

### Other options are default props

Any option without a merge of its own is a default prop, in both forms: `tasty({ as: 'button', type: 'submit' })` renders `type="submit"` until an instance passes its own `type`. An instance value left `undefined` keeps the option, as React's `defaultProps` did, so a wrapper can forward its props unchanged; `null` clears it. In `tasty({ … })`, `qa`, `qaVal`, and `element` fall back to the option on any empty value, `null` included:

```jsx
const Submit = tasty({ as: 'button', type: 'submit' });

function Field({ type }) {
  return <Submit type={type} />; // `type="submit"` while `type` is unset
}
```

---

## Style Props

Use `styleProps` to expose style properties as direct component props:

```jsx
const FlexibleBox = tasty({
  as: 'div',
  styles: {
    display: 'flex',
    padding: '2x',
  },
  styleProps: ['gap', 'align', 'placeContent', 'fill'],
});

<FlexibleBox gap="2x" align="center" fill="#surface">
  Content
</FlexibleBox>;
```

Style props accept state maps, so responsive values work through the same API:

```jsx
<FlexibleBox
  gap={{ _: '2x', '@tablet': '4x' }}
  fill={{ _: '#surface', '@dark': '#surface-dark' }}
>
```

Which props a component should expose: [Methodology — Choosing what to expose](methodology.md#choosing-what-to-expose).

### Predefined style prop lists

`@tastyle/react` exports lists that group style names by role. Pass one as `styleProps`, or combine them with single names:

```tsx
import { tasty, FLOW_STYLES, DIMENSION_STYLES } from '@tastyle/react';

const Space = tasty({
  styles: { display: 'flex', flow: 'column', gap: '1x' },
  styleProps: [...FLOW_STYLES, ...DIMENSION_STYLES, 'fill'],
});
```

| List               | Properties                                                                                                                                                                            |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `FLOW_STYLES`      | flow, gap, columnGap, rowGap, align, justify, place, placeItems, placeContent, alignItems, alignContent, justifyItems, justifyContent, gridColumns, gridRows, gridTemplate, gridAreas |
| `POSITION_STYLES`  | gridArea, gridColumn, gridRow, order, placeSelf, alignSelf, justifySelf, zIndex, physical/logical margin, inset, scroll margin/padding, position                                      |
| `DIMENSION_STYLES` | width, height, blockSize, inlineSize, flexBasis, flexGrow, flexShrink, flex                                                                                                           |
| `COLOR_STYLES`     | color, fill, fade, image                                                                                                                                                              |
| `BLOCK_STYLES`     | `BLOCK_INNER_STYLES` (padding, blockPadding, inlinePadding, overflow, scrollbar, textAlign) + `BLOCK_OUTER_STYLES` (border, blockBorder, inlineBorder, radius, shadow, outline)       |
| `TEXT_STYLES`      | textTransform, fontWeight, fontStyle                                                                                                                                                  |
| `BASE_STYLES`      | The [always-available style props](#always-available-style-props)                                                                                                                     |
| `CONTAINER_STYLES` | `BASE_STYLES` + `COLOR_STYLES` + `DIMENSION_STYLES` + `POSITION_STYLES` + `BLOCK_STYLES` + `FLOW_STYLES` (not `TEXT_STYLES`)                                                          |
| `OUTER_STYLES`     | `POSITION_STYLES` + `DIMENSION_STYLES` + `BLOCK_OUTER_STYLES`                                                                                                                         |
| `INNER_STYLES`     | `BASE_STYLES` + `COLOR_STYLES` + `BLOCK_INNER_STYLES` + `FLOW_STYLES`                                                                                                                 |

Most lists have a type with the same props, for the interface of your component: `FlowStyleProps`, `PositionStyleProps`, `DimensionStyleProps`, `ColorStyleProps`, `BlockStyleProps`, `TextStyleProps`, `BaseStyleProps`, `ContainerStyleProps` and `OuterStyleProps`. `ShortGridStyles` has `template`, `columns`, `rows` and `areas`, the short names for the props of a grid component. For another list, pick its names from `Styles`:

```tsx
import type { INNER_STYLES, OuterStyleProps, Styles } from '@tastyle/react';

type InnerStyleProps = Pick<Styles, (typeof INNER_STYLES)[number]>;

interface PanelProps extends OuterStyleProps {
  contentProps?: InnerStyleProps;
}
```

### Always-available style props

A small set of style properties — `display`, `font`, `preset`, `hide`, `whiteSpace`, `opacity`, and `transition` (`BASE_STYLES`) — are always harvested as style props on every `tasty()` component, even when `styleProps` is omitted. This means you can pass `<Card display="grid" />` or `<Text preset="h1" />` without declaring them. When you do declare `styleProps`, these base props are unioned with your list (not replaced). [`configure({ baseStyleProps })`](configuration.md#base-style-props) adds names to this set app-wide.

---

## `Element`

`Element` is the unstyled base component exported from the main entry — equivalent to `tasty({})` (a `div` with no default styles). It accepts the props every Tasty component has (`as`, `styles`, `mods`, `tokens`, `qa`, `theme`, the `is*` props) plus the [always-available style props](#always-available-style-props), and is useful as a generic box or as a building block for layout primitives. Other style names, such as `padding`, are not props on it: create a component with `styleProps` for those, or pass them through `styles`.

```jsx
import { Element } from '@tastyle/react';

<Element as="section" display="grid" preset="t2" styles={{ padding: '4x' }}>
  Content
</Element>;
```

> Note: `Element` shadows the global DOM `Element` type when imported from `@tastyle/react`. In files that need the DOM type, alias the import: `import { Element as TastyElement } from '@tastyle/react'`.

---

## Mod Props

Use `modProps` to expose modifier keys as direct component props instead of requiring the `mods` object:

```jsx
// Before: mods object
<Button mods={{ isLoading: true, size: 'large' }}>Submit</Button>

// After: mod props
<Button isLoading size="large">Submit</Button>
```

When to use `modProps`, `mods`, `variants`, or `styleProps`: [Methodology — modProps and mods](methodology.md#modprops-and-mods).

### Array form

List modifier key names. Types default to `ModValue` (`boolean | string | number | undefined | null`):

```jsx
const Button = tasty({
  as: 'button',
  modProps: ['isLoading', 'isSelected'] as const,
  styles: {
    fill: { _: '#surface', isLoading: '#surface.5' },
    border: { _: '1bw solid #outline', isSelected: '2bw solid #primary' },
  },
});

<Button isLoading isSelected>Submit</Button>
// Renders: <button data-is-loading="" data-is-selected="">Submit</button>
```

### Object form (typed)

Map modifier names to type descriptors for precise TypeScript types:

```tsx
const Button = tasty({
  as: 'button',
  modProps: {
    isLoading: Boolean, // isLoading?: boolean
    isSelected: Boolean, // isSelected?: boolean
    size: ['small', 'medium', 'large'] as const, // size?: 'small' | 'medium' | 'large'
  },
  styles: {
    padding: { _: '2x 4x', 'size=small': '1x 2x', 'size=large': '3x 6x' },
    fill: { _: '#surface', isLoading: '#surface.5' },
  },
});

<Button isLoading size="large">
  Submit
</Button>;
// Renders: <button data-is-loading="" data-size="large">Submit</button>
```

Available type descriptors:

| Descriptor            | TypeScript type | Example                             |
| --------------------- | --------------- | ----------------------------------- |
| `Boolean`             | `boolean`       | `isLoading: Boolean`                |
| `String`              | `string`        | `label: String`                     |
| `Number`              | `number`        | `count: Number`                     |
| `['a', 'b'] as const` | `'a' \| 'b'`    | `size: ['sm', 'md', 'lg'] as const` |

### Merge with `mods`

Mod props and the `mods` object can be used together. Mod props take precedence over `mods`, which takes precedence over default `mods` in `tasty({...})`, key by key. An `undefined` value keeps the key from the layer below, so a wrapper can forward its props unchanged; `null` or `false` clears it:

```jsx
const Button = tasty({
  modProps: ['isLoading'] as const,
  mods: { primary: true },  // default
});

<Button mods={{ isLoading: false, extra: true }} isLoading>
// isLoading=true wins (from mod prop), extra=true preserved from mods,
// primary=true kept from the default
```

---

## Token Props

### The `tokens` prop

Every Tasty component takes a `tokens` prop and renders it as inline CSS custom properties: a `$name` key sets `--name`, and a `#name` key sets `--name-color`. Styles read them as `$name` and `#name`, so the value can change per instance and per render without generating new CSS:

```tsx
const ProgressBar = tasty({
  styles: {
    height: '1x',
    fill: '#surface',
    Bar: { width: '$progress', height: '100%', fill: '#primary' },
  },
  elements: { Bar: 'div' },
});

<ProgressBar tokens={{ $progress: `${percent}%` }} />;
// Renders style="--progress: 75%"
```

Values are parsed like style values (`'2x'` sets `16px`, `'#purple'` sets `var(--purple-color)`). `null` and `false` set nothing, and clear a default token of the same name; `undefined` keeps the default. A state map is not a valid value: it is skipped with a development warning. A custom property in the `style` prop wins over the same token.

When to use the `tokens` prop, `tokenProps`, or a configured token: [Methodology — When to use tokens vs other mechanisms](methodology.md#when-to-use-tokens-vs-other-mechanisms).

### `tokenProps`

Use `tokenProps` to expose token keys as direct component props instead of requiring the `tokens` object:

```jsx
// Before: tokens object
<ProgressBar tokens={{ $progress: '75%', '#accent': '#purple' }} />

// After: token props
<ProgressBar progress="75%" accentColor="#purple" />
```

#### Array form

List prop names. Names ending in `Color` map to `#` color tokens; everything else maps to `$` custom property tokens:

```jsx
const ProgressBar = tasty({
  tokenProps: ['progress', 'accentColor'] as const,
  styles: { width: '$progress', fill: '#accent' },
});

<ProgressBar progress="75%" accentColor="#purple" />
// 'progress'    → $progress    → --progress
// 'accentColor' → #accent      → --accent-color
```

#### Object form

Map prop names to explicit `$`/`#`-prefixed token keys:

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

#### Merge with `tokens`

Token props and the `tokens` prop can be used together. Token props take precedence over `tokens`, which takes precedence over default `tokens` in `tasty({...})`, key by key. An `undefined` value keeps the key from the layer below; `null` or `false` clears it:

```jsx
const Bar = tasty({
  tokenProps: ['progress'] as const,
  tokens: { $progress: '0%' },  // default
});

<Bar tokens={{ $progress: '50%' }} progress="90%" />
// progress="90%" wins (from token prop)
```

---

## Variants

Define named style variations. Only CSS for variants actually used at runtime is injected:

```jsx
const Button = tasty({
  styles: {
    padding: '2x 4x',
    border: true,
  },
  variants: {
    default: { fill: '#blue', color: '#white' },
    danger: { fill: '#red', color: '#white' },
    outline: { fill: '#clear', color: '#blue', border: '1bw solid #blue' },
  },
});

<Button variant="danger">Delete</Button>;
```

With `variant` omitted, or set to a key `variants` does not define, the `default` variant applies; without a `default` key only the base `styles` apply. `variant` is typed from the variant keys.

To fall back to another variant instead, name it in the `variant` option:

```jsx
const Button = tasty({
  styles: { padding: '2x 4x' },
  variants: {
    primary: { fill: '#blue', color: '#white' },
    danger: { fill: '#red', color: '#white' },
  },
  variant: 'primary',
});

<Button>Save</Button>; // primary
<Button variant="danger">Delete</Button>;
```

### Extending Variants with Base State Maps

When base `styles` contain an extend-mode state map (an object **without** the default state `_`), it is applied **after** the variant merge. This lets you add or override states across all variants without repeating yourself:

```jsx
const Badge = tasty({
  styles: {
    padding: '1x 2x',
    border: {
      'type=primary': '#clear',
    },
  },
  variants: {
    primary: {
      border: { _: '#white.2', pressed: '#primary-text', disabled: '#clear' },
      fill: { _: '#primary', hovered: '#primary-text' },
    },
    secondary: {
      border: { _: '#primary.15', pressed: '#primary.3' },
      fill: '#primary.10',
    },
  },
});

// Both variants get 'type=primary': '#clear' appended to their border map
```

Properties that are **not** extend-mode (simple values, state maps with `_`, `null`, `false`, selectors, sub-elements) merge with variants as before — the variant can fully replace them.

---

## Sub-element Styling

Sub-elements are inner parts of a compound component, styled via capitalized keys in `styles` and identified by `data-element` attributes in the DOM.

> Use the `elements` prop to declare sub-element components. This gives you typed, reusable sub-components (`Card.Title`, `Card.Content`) instead of manually writing `data-element` attributes.

```jsx
const Card = tasty({
  styles: {
    padding: '4x',
    Title: { preset: 'h3', color: '#primary' },
    Content: { color: '#text' },
  },
  elements: {
    Title: 'h3',
    Content: 'div',
  },
});

<Card>
  <Card.Title>Card Title</Card.Title>
  <Card.Content>Card content</Card.Content>
</Card>;
```

Each entry in `elements` can be a tag name string or a config object:

```jsx
elements: {
  Title: 'h3',                          // shorthand: tag name only
  Icon: { as: 'span', qa: 'card-icon' }, // full form: tag + QA attribute
}
```

The sub-components produced by `elements` support `mods`, `tokens`, `theme`, `isDisabled`, `isHidden`, and `isChecked` props — the same modifier interface as the root component. As on the root, `theme` renders as `data-theme`, and an explicit `data-theme` wins over it.

If you don't need sub-components (e.g., the inner elements are already rendered by a third-party library), you can still style them by key alone — just omit `elements` and apply `data-element` manually: `<div data-element="Title">` gets the `Title` styles.

### Selector Affix (`$`)

The `$` property inside a sub-element's styles controls how its selector attaches to the root selector — combinators, HTML tags, pseudo-elements, the `@` placeholder, and more. For the full reference table and injection rules, see [DSL — Selector Affix](dsl.md#selector-affix-).

For the mental model behind sub-elements — how they share root state context and how this differs from BEM — see [Methodology — Component architecture](methodology.md#component-architecture-root--sub-elements).

---

## computeStyles

Hook-free, synchronous style computation. Can be used anywhere — including React Server Components, plain functions, and non-React code:

```tsx
import { computeStyles } from '@tastyle/react';

const { className } = computeStyles({
  padding: '2x',
  fill: '#surface',
  radius: '1r',
});
```

On the client, CSS is injected synchronously into the DOM (idempotent via the injector cache). On the server with an SSR collector (from `runWithCollector()` or `TastyRegistry`), the CSS goes to the collector. With neither a collector nor a `document` — a React Server Component — nothing is injected: the CSS comes back as `css`, and you render it in a `style` tag yourself. A request gets each rule once this way, so keep that tag in the page: in a `<Suspense>` fallback it goes away with the fallback. A `tasty()` element [does this for you](ssr.md#using-tasty-in-server-components).

---

## Helpers for Component Libraries

Functions that `tasty()` is made of, for a component that you write yourself:

| Function                                            | What it returns                                                                                                                                                                                                                                                                            |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `filterBaseProps(props, { propNames, eventProps })` | The props to pass on to the Tasty element inside your component: `id`, `aria-*`, `data-*`, and the ones that every Tasty component takes, such as `className`, `mods` and `qa`, but not `styles`. `propNames` is a `Set` of more names. `eventProps: true` adds handlers such as `onClick` |
| `modAttrs(mods)`                                    | The attributes for `mods`, on an element that is not a Tasty component: `{ isLoading: true, size: 'large' }` gives `data-is-loading=""` and `data-size="large"`                                                                                                                            |
| `resolveRecipes(styles)`                            | The same styles, with each `recipe` replaced by its styles                                                                                                                                                                                                                                 |
| `isSelector(key)`                                   | Whether a key of a styles object holds nested styles, such as `Title` or `'&:hover'`, and not the value of a style                                                                                                                                                                         |

```tsx
import {
  computeStyles,
  filterBaseProps,
  modAttrs,
  tasty,
} from '@tastyle/react';

const PanelElement = tasty({ as: 'section', styles: { padding: '2x' } });

// Leaves out what only Panel uses, such as an `onSelect` prop.
function Panel({ styles, ...props }) {
  return <PanelElement styles={styles} {...filterBaseProps(props)} />;
}

// A plain element, for a table with thousands of cells.
function Cell({ styles, isSelected, children }) {
  const { className } = computeStyles(styles);

  return (
    <td className={className} {...modAttrs({ isSelected })}>
      {children}
    </td>
  );
}
```

---

## Style Functions

All style functions below work in client components, SSR with a `ServerStyleCollector`, and React Server Components, with no `'use client'` directive. They are plain functions, not React hooks, so the rules of hooks do not apply; they keep the `use` prefix for backward compatibility. On the server, call them while a component renders: that is how they find the `TastyRegistry` of the request. A server-only tree that uses them ships no Tasty styling runtime: see [Choosing a rendering mode](getting-started.md#choosing-a-rendering-mode).

### useStyles

Generate a className from a style object. It is `computeStyles()`, except in a Server Component: like the other style functions there, it cannot emit CSS itself, so the next `tasty()` element in the tree emits it.

```tsx
import { useStyles } from '@tastyle/react';

function MyComponent() {
  const { className } = useStyles({
    padding: '2x',
    fill: '#surface',
    radius: '1r',
  });

  return <div className={className}>Styled content</div>;
}
```

### useGlobalStyles

Inject global styles for a CSS selector. Accepts an optional third argument with an `id` for update tracking — when the styles change, the previous injection is disposed and the new one is injected:

```tsx
import { useGlobalStyles } from '@tastyle/react';

function ThemeStyles() {
  useGlobalStyles('.card', {
    padding: '4x',
    fill: '#surface',
    radius: '1r',
  });

  return null;
}
```

The selector can be a list (`'.uni-checkbox, uni-checkbox'`) — every item gets
the states and sub-elements, with no `:is()` wrapping needed. Root states
(`@root(...)`) on a selector that is the root itself (`:root`, `html`) apply to
that element. A selector that ends in a pseudo-element takes its states on the
pseudo-element (`'.card::before'` with `:hover` gives
`.card::before:where(:hover)`) and `@parent()` on the element before it.
Attribute and modifier states, which a pseudo-element can't have, are ignored
with a warning. Local `@keyframes` are injected with the rules,
under the same resolved names `tasty()` components use, and `@starting` states
emit `@starting-style`. `@property`, `@font-face`, `@counter-style` and
`@function` work as in a component.

A slot — the `id`, or the selector when no `id` is given — holds exactly one
injection **per `root`**. So:

- Changing the styles replaces the previous CSS rather than adding to it.
- Passing styles that produce no CSS (for example `{}`) clears the slot.
- The same selector used in two shadow roots keeps a separate injection in each.
- Two independent call sites that share a selector share a slot, and the last
  render wins. Give them distinct `id`s if they should coexist.

### useRawCSS

Inject raw CSS strings. Accepts an optional `id` in the options for update tracking — when the CSS changes for the same id, the previous injection is replaced:

```tsx
import { useRawCSS } from '@tastyle/react';

function GlobalReset() {
  useRawCSS(`
    body { margin: 0; padding: 0; }
  `);

  return null;
}
```

An `id` slot holds one injection per `root`. Without an `id` the CSS is deduped
by content and permanent — there is nothing to replace it with later.

It also accepts a factory and deps — `useRawCSS(() => css, [deps], { id })` — and skips the factory while the deps for that `id` are unchanged.

### useKeyframes

Inject a `@keyframes` rule and return the generated animation name:

```tsx
import { useKeyframes } from '@tastyle/react';

function Spinner() {
  const spin = useKeyframes(
    {
      from: { transform: 'rotate(0deg)' },
      to: { transform: 'rotate(360deg)' },
    },
    { name: 'spin' },
  );

  return <div style={{ animation: `${spin} 1s linear infinite` }} />;
}
```

The steps take the shape of the [`@keyframes` style key](dsl.md#keyframes). `useKeyframes()` also takes a factory and deps, `useKeyframes(() => steps, [deps], { name })`. Without a `name` the factory runs on every invocation and deduplication is handled internally by content hash; with a `name`, matching deps skip the factory entirely:

```tsx
const pulse = useKeyframes(
  () => ({
    '0%': { transform: 'scale(1)' },
    '100%': { transform: `scale(${scale})` },
  }),
  [scale],
  { name: 'pulse' },
);
```

Passing `name` claims a slot owned by that one call site, per `root` — much like
`id` in `useGlobalStyles()` and `useRawCSS()`. When the steps change the previous
`@keyframes` rule is disposed and the name is reused, so the rules don't
accumulate and the returned name stays stable. Anonymous keyframes are permanent
and shared by content.

### useProperty

Register a CSS `@property` rule so a custom property can animate smoothly. Permanent: a name is registered once per page, also from a shadow root, and later calls with it do nothing. For a property that [`configure({ properties })`](configuration.md#auto-property-types) or Tasty itself defines, no call changes the definition.

```tsx
import { useProperty } from '@tastyle/react';

function Spinner() {
  useProperty('$rotation', {
    syntax: '<angle>',
    inherits: false,
    initialValue: '0deg',
  });

  return <div style={{ transform: 'rotate(var(--rotation))' }} />;
}
```

The property is named by its token:

- `$name` defines `--name`
- `#name` defines `--name-color`, with the `<color>` syntax

Tasty already registers `@property` for the custom properties your styles assign, with an inferred type ([Properties](dsl.md#properties-property)); call `useProperty()` for one it doesn't see or that needs other settings.

### useFontFace

Inject `@font-face` rules for custom fonts. Permanent — no cleanup on unmount. Deduplicates by content.

```tsx
import { useFontFace } from '@tastyle/react';

function App() {
  useFontFace('Brand Sans', {
    src: 'url("/fonts/brand-sans.woff2") format("woff2")',
    fontWeight: '400 700',
    fontDisplay: 'swap',
  });

  return <div style={{ fontFamily: '"Brand Sans", sans-serif' }}>Hello</div>;
}
```

For multiple weights or styles, pass an array of descriptor objects. The descriptors are those of the [`@font-face` style key](dsl.md#font-face-font-face). For fonts every component uses, register them once with [`configure({ fontFaces })`](configuration.md#font-face).

Signature:

```ts
function useFontFace(
  family: string,
  input: FontFaceInput,
  options?: { root?: Document | ShadowRoot },
): void;
```

### useCounterStyle

Inject a `@counter-style` rule and get back the counter style name. Permanent — no cleanup on unmount. The first one with a `name` stays, and a different one gives a development warning. The descriptors are those of the [`@counter-style` style key](dsl.md#counter-style-counter-style).

```tsx
import { useCounterStyle } from '@tastyle/react';

function EmojiList() {
  const styleName = useCounterStyle(
    {
      system: 'cyclic',
      symbols: '"👍"',
      suffix: '" "',
    },
    { name: 'thumbs' },
  );

  return (
    <ol style={{ listStyleType: styleName }}>
      <li>First</li>
      <li>Second</li>
    </ol>
  );
}
```

Signature:

```ts
function useCounterStyle(
  descriptors: CounterStyleDescriptors,
  options?: { name?: string; root?: Document | ShadowRoot },
): string;
```

### useFunction

Register a CSS `@function` (custom function). Permanent — no cleanup on unmount. The first one with a name stays, and a different one gives a development warning. The function name accepts `$$name` (matching the call site `$$name(...)`), `$name`, or `--name`.

```tsx
import { tasty, useFunction } from '@tastyle/react';

const Box = tasty({ styles: { margin: '$$negative(10px) top' } });

function Layout() {
  useFunction('$$negative', { args: ['$value'], result: '(-1 * $value)' });
  return <Box />;
}
```

Call the function through the Tasty DSL rather than a raw `style` prop. An inline `style` value reaches the browser unparsed, so the `$$name(...)` sugar is never expanded — and under `configure({ polyfills: { functions: true } })` it silently does nothing, because the polyfill rewrites calls at parse time.

Signature:

```ts
function useFunction(
  name: string,
  definition: FunctionDefinition,
  options?: { root?: Document | ShadowRoot },
): void;
```

The definition takes the descriptor shape of the [`@function` style key](dsl.md#functions-function), which also defines a function inside one component's styles. `@function` is an experimental CSS feature; for engines without it, enable the [`polyfills.functions`](configuration.md#polyfills) inline polyfill.

### Troubleshooting

- Styles are not updating: make sure `configure()` runs before first render, and verify the generated class name or global rule with [Debug Utilities](debug.md).
- SSR output looks wrong: check the [SSR guide](ssr.md) for collector setup. All style functions write to the nearest `TastyRegistry`, or else to the collector that `runWithCollector()` bound.
- "Server rendering without a style collector" in development: add `tastyIntegration()` (Astro), `TastyRegistry` (Next.js), or `runWithCollector()` ([why](ssr.md#server-rendering-without-a-style-collector-warning)).
- No CSS from the style functions in a React Server Component tree: render a `tasty()` component after them in each RSC tree; it emits their CSS ([Using Tasty in Server Components](ssr.md#using-tasty-in-server-components)).

---

## Learn more

- **[Methodology](methodology.md)** — When to use each API: root + sub-elements, styleProps, tokens, wrapping
- **[Style DSL](dsl.md)** — State maps, tokens, units, extending semantics, keyframes, @property
- **[Configuration → TypeScript](configuration.md#typescript)** — How props are typed and how to register your names
- **[Server-Side Rendering](ssr.md)** — SSR setup for Next.js, Astro, and generic frameworks
- **[Debug Utilities](debug.md)** — Inspect injected CSS, cache state, and active styles at runtime
