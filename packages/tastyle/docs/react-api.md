# React API

`tasty()` creates a React component from styles, or extends one. It is a function component, and works in React Server Components without a `'use client'` directive, as `computeStyles()` and the [style functions](#style-functions) do.

This page says how to use each API. For when to use it, see [Methodology](methodology.md). For state maps, tokens and units, see [Style DSL](dsl.md). For global settings, see [Configuration](configuration.md).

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

How the styles of the two merge, with state maps, `@inherit`, `null` and `false`: [Style DSL — Extending vs. Replacing State Maps](dsl.md#extending-vs-replacing-state-maps).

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

- **`styles`, `mods` and `tokens`** merge over the base's and under the instance's, key by key.
- **`variants`** merge over the extension's `styles`. The `variant` prop selects from both sets, the extension's and the base's, and accepts the names of either. A name that only one set has leaves the other at its fallback: if `Card` had an `accent` variant, `variant="accent"` would apply it together with `framed`. For two independent choices, give one of them its own prop, such as a `modProps` value list.
- **`elements`** adds sub-components, and the base's stay: `ActionCard.Title` is `Card.Title`. A `Title` key in the extension's styles applies to it.
- The component is typed with the props and sub-components of both.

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

The component in `as` has to pass `className` to its DOM node, and `style` when you use tokens. What it gets:

- **Not Tasty's own props:** `as`, `styles`, `mods`, `tokens`, `qa`, `qaVal`, `theme`, `element`, and the props you list in `styleProps`, `modProps` and `tokenProps`. Mods, `qa`, `qaVal`, `theme` and `element` become `data-*` attributes, and tokens become inline custom properties. With [`variants`](#variants), also not `variant`. Without them, a `variant` of its own, as MUI's `Button` has it, reaches the component.
- **Not the [always-available style props](#always-available-style-props)** either, such as `display` and `hide`. A prop of your component with one of these names never reaches it.
- **The `is*` props:** `isDisabled`, `isHidden` and `isChecked` set `disabled`, `hidden` and `checked`, and their `data-*` attributes. A component also gets them under their own names, because React Aria's components read `isDisabled`.
- **Every other prop**, with its own type. A component with `position: 'top-right' | 'bottom-left'` gets that `position`, and `styles.position` still sets the CSS.

TypeScript can't tell the props of some generic components, such as the `Button` of Mantine or React Bootstrap. Then any prop passes, unchecked. To check them, give the component its type argument: `as: Button<'button'>`.

### The `ref` prop

`ref` is a prop like any other. It goes to the DOM node, or to the component in `as`, also through an extension and on a sub-component:

```jsx
const cardRef = useRef(null);
const titleRef = useRef(null);

<Card ref={cardRef}>
  <Card.Title ref={titleRef}>Title</Card.Title>
</Card>;
```

A `ref` in the options of `tasty()` does nothing.

### The `theme`, `className`, and `style` options

Both forms take them, and the instance's values go on top:

- **`theme`** sets a default `theme` mod: `tasty({ theme: 'dark' })` renders `data-theme="dark"`, so `theme=dark` states match. The instance's `theme`, `mods`, and mod props override it.
- **`className` and `style`** are for a third-party library that targets a class or needs inline styles. The option's class comes before the instance's, and its style merges under the instance's, key by key. Where the component takes a function as `className`, as React Aria's do, the option and the prop can both be functions, and Tasty adds the other classes to what they return. A function as the `style` prop goes over the tokens, and replaces the `style` option. Put your own CSS in `styles` and dynamic values in `tokens`: a class or an inline style skips states, tokens, and the extension merge. `tasty/no-classname-prop` and `tasty/no-style-prop` flag these options, as they flag the props ([`style` as an escape hatch](methodology.md#style--react-inline-styles-escape-hatch)).

### Other options are default props

Any option without a merge of its own is a default prop, in both forms: `tasty({ as: 'button', type: 'submit' })` renders `type="submit"` until an instance passes its own `type`. An instance value left `undefined` keeps the option, so a wrapper can forward its props unchanged; `null` clears it. In `tasty({ … })`, `qa`, `qaVal`, and `element` fall back to the option on any empty value, `null` included:

```jsx
const Submit = tasty({ as: 'button', type: 'submit' });

function Field({ type }) {
  return <Submit type={type} />; // `type="submit"` while `type` is unset
}
```

A style prop, a mod prop or a token prop that the component lists can have a default too: `tasty({ modProps: ['size'], size: 'large' })`. It counts as one of the `styles`, `mods` or `tokens` of the options, so `<Box size="small" />` and `<Box mods={{ size: 'small' }} />` both replace it.

This is also so in an extension of a `tasty()` component, for the props that its base takes: `<Title styles={{ preset: 'h2' }} />` replaces the preset of `tasty(Text, { preset: 'h1' })`. Any other base gets such a default as a prop, and so does a client component that you extend in a Server Component.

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
/>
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

Every `tasty()` component takes `display`, `font`, `preset`, `hide`, `whiteSpace`, `opacity` and `transition` (`BASE_STYLES`) as style props, also without `styleProps`: `<Card display="grid" />`. A `styleProps` list adds to them. [`configure({ baseStyleProps })`](configuration.md#base-style-props) adds more for the whole app.

These props are always styles, so a component in `as` doesn't get them. For example, `transition` on `tasty({ as: motion.div })` is the CSS style and not the one of Motion: write `animate={{ x: 100, transition: { duration: 0.2 } }}`. For another component, wrap it and give the prop a new name.

---

## `Element`

`Element` is a component without styles, the same as `tasty({})`: a `div`. It takes the props of every Tasty component: `as`, `styles`, `mods`, `tokens`, `qa`, `theme`, the `is*` props and the [always-available style props](#always-available-style-props). Other style names, such as `padding`, are not props on it: pass them in `styles`.

```jsx
import { Element } from '@tastyle/react';

<Element as="section" display="grid" preset="t2" styles={{ padding: '4x' }}>
  Content
</Element>;
```

In a file that also needs the DOM type `Element`, import it under another name: `import { Element as TastyElement } from '@tastyle/react'`.

---

## Mod Props

`modProps` exposes modifiers as props of the component. These two render the same:

```jsx
<Button mods={{ isLoading: true, size: 'large' }}>Submit</Button>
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

Mod props win over the `mods` prop, and the `mods` prop wins over the `mods` option, key by key. An `undefined` value keeps the one below, so a wrapper can forward its props unchanged; `null` or `false` clears it:

```jsx
const Button = tasty({
  modProps: ['isLoading'] as const,
  mods: { primary: true },  // default
});

<Button mods={{ isLoading: false, extra: true }} isLoading />;
// isLoading=true wins (from mod prop), extra=true preserved from mods,
// primary=true kept from the default
```

---

## Token Props

### The `tokens` prop

Every Tasty component takes a `tokens` prop and renders it as inline CSS custom properties: a `$name` key sets `--name`, and a `#name` key sets `--name-color`. Styles read them as `$name` and `#name`, so a value can change in every render without new CSS:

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

Values are parsed like style values (`'2x'` sets `16px`, `'#purple'` sets `var(--purple-color)`). `null` and `false` set nothing, and clear a default token of the same name; `undefined` keeps the default. A state map is not a valid value: it is skipped with a development warning. A custom property in the `style` prop wins over the same token. A token that `styles` sets too keeps the [type](dsl.md#properties-property) it has there: `'auto'` over a default of `'200px'` gives `0px`.

A value can come from a user of your app, here and in `styles`, such as a color. Put a font name and an address in quotes: `` `"${font}"` ``, `` `url("${address}")` ``. A value can't end its CSS rule: Tasty ignores one that would. Selectors, the names of tokens and at-rules, raw CSS, and what your own style handlers return are code: don't put the text of a user in them.

When to use the `tokens` prop, `tokenProps`, or a configured token: [Methodology — When to use tokens vs other mechanisms](methodology.md#when-to-use-tokens-vs-other-mechanisms).

### `tokenProps`

`tokenProps` exposes tokens as props of the component. These two render the same:

```jsx
<ProgressBar tokens={{ $progress: '75%', '#accent': '#purple' }} />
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

Token props win over the `tokens` prop, and the `tokens` prop wins over the `tokens` option, key by key. An `undefined` value keeps the one below; `null` or `false` clears it:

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

`variants` defines named sets of styles. Only the CSS of the variants that render is injected:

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

To fall back to another variant instead, name it in the `variant` option. `variant="default"` still means the `default` variant, or only the base `styles`:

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

A state map in `styles` **without** the default state `_` is applied **after** the variant. So it adds states to every variant:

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

// Both variants get `'type=primary': '#clear'` in their border map
```

The same happens inside a sub-element that both of them style. Over any other value in `styles`, a variant applies [as an extension does](dsl.md#extending-vs-replacing-state-maps).

---

## Sub-element Styling

Sub-elements are the inner parts of a component. A capitalized key in `styles` styles the parts with that `data-element` attribute. The `elements` option creates components for them, such as `Card.Title`:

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

A sub-component takes the props of its tag, `ref`, and `qa`, `qaVal`, `mods`, `tokens`, `theme`, `isDisabled`, `isHidden` and `isChecked`. It has no `styles` prop and no style props: its styles are in the component.

Without `elements`, set the attribute yourself: `<div data-element="Title">` gets the `Title` styles.

### Selector Affix (`$`)

The `$` key in a sub-element's styles changes its selector, for example to a direct child or a tag: [DSL — Selector Affix](dsl.md#selector-affix-).

How sub-elements react to the states of the root: [Methodology — Component architecture](methodology.md#component-architecture-root--sub-elements).

---

## computeStyles

`computeStyles()` returns the class names for a styles object. It is not a hook, so it works anywhere: in components, in Server Components and in code without React:

```tsx
import { computeStyles } from '@tastyle/react';

const { className } = computeStyles({
  padding: '2x',
  fill: '#surface',
  radius: '1r',
});
```

Where the CSS goes:

- **In the browser:** to the page, at once.
- **On a server with a collector**, from `TastyRegistry` or `runWithCollector()`: to the collector.
- **In a React Server Component:** it comes back as `css`, and you render it in a `<style>` tag. Always do that: `css` also has the rules of the [style functions](#style-functions) that you called before. A request gets each rule once this way, so keep that tag in the page: in a `<Suspense>` fallback it goes away with the fallback. A `tasty()` element [does this for you](ssr.md#using-tasty-in-server-components).

```tsx
// A Server Component
export function Card({ children }) {
  const { className, css } = computeStyles({ padding: '2x', fill: '#surface' });

  return (
    <div className={className}>
      {css && <style dangerouslySetInnerHTML={{ __html: css }} />}
      {children}
    </div>
  );
}
```

With a Content Security Policy, add the `nonce` to the tag.

`computeStyles(styles, { root })` writes to a shadow root.

**With the React Compiler, or in `useMemo()`,** the component keeps the class name and doesn't call the function again. If you also [delete unused styles](injector.md#unused-styles), an element that comes back with that name has no styles. In a component, call [`useStyles()`](#usestyles) instead, outside `useMemo()`: the compiler calls a hook in each render. Or use [`inject()`](injector.md#injectrules-options), which keeps its rules until `dispose()`.

---

## Helpers for Component Libraries

Functions that `tasty()` is made of, for a component that you write yourself:

| Function | What it returns |
| --- | --- |
| `filterBaseProps(props, { propNames, eventProps })` | The props to pass on to the Tasty element inside your component: `id`, `aria-*`, `data-*`, and the ones that every Tasty component takes, such as `className`, `mods` and `qa`, but not `styles`, `ref` and the [style props](#always-available-style-props). `propNames` is a `Set` of more names. `eventProps: true` adds handlers such as `onClick` |
| `modAttrs(mods)` | The attributes for `mods`, on an element that is not a Tasty component: `{ isLoading: true, size: 'large' }` gives `data-is-loading=""` and `data-size="large"` |
| `resolveRecipes(styles)` | The same styles, with each `recipe` replaced by its styles |
| `mergeStyles(styles, …)` | One styles object: each goes over the ones before it, as in an extension. A `null` in them still works in the component that gets the result, but not in a copy of the result, such as `{ ...merged }` |
| `isSelector(key)` | Whether a key of a styles object holds the styles of a sub-element, such as `Title`, and not the value of a style |

```tsx
import {
  computeStyles,
  filterBaseProps,
  modAttrs,
  tasty,
} from '@tastyle/react';

const PanelElement = tasty({ as: 'section', styles: { padding: '2x' } });

// Leaves out what only Panel uses, such as an `onSelect` prop.
function Panel({ ref, styles, ...props }) {
  return <PanelElement ref={ref} styles={styles} {...filterBaseProps(props)} />;
}

// A plain element, for a table with thousands of cells. In a Server Component,
// it also has to render the `css` that computeStyles() returns.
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

The style functions work in client components, in a server render with a collector, and in React Server Components, with no `'use client'` directive. They are plain functions, not React hooks, so the rules of hooks don't apply, in spite of the `use` prefix. On the server, call them while a component renders: that is how they find the `TastyRegistry` of the request. A server-only tree that uses them ships no Tasty styling runtime: see [Choosing a rendering mode](getting-started.md#choosing-a-rendering-mode).

They write the CSS during the render, and it stays when the component unmounts. So in a React transition, global styles change before the rest of the update, and also when React drops that update.

### useStyles

Returns the class names for a styles object. It is `computeStyles()`, except in a Server Component: there the CSS goes to the next `tasty()` element, as for the other style functions.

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

Styles a CSS selector. When the styles change, the new ones take the place of the old ones:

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

The styles take everything that a component's do: states, sub-elements, `@starting`, `@keyframes`, `@property` and the other at-rules. The selector:

- It can be a list, such as `'.card, my-card'`. Every item gets the states and sub-elements. A pseudo-element that the browser doesn't know, such as `::-moz-range-thumb`, turns off only its own item. A pseudo-class that it doesn't know turns off the whole list on a page from a server, as in CSS.
- `@root(...)` states work on every selector, also on `:root` and `html`, and in `'.compact .card'` with the class on `<html>`. Only a selector with nothing but classes, such as `'.card'`, doesn't work for a class of `<html>` itself.
- On a selector that ends in a pseudo-element, a state such as `:hover` applies to the pseudo-element (`.card::part(label):where(:hover)`), and `@parent()` tests the ancestors of the element before it. A state of that element goes in the selector: `.card[data-open]::before`. A pseudo-element can't have modifiers or attributes, so those states are ignored, with a warning.

In the browser, two calls with one selector share one place, and the last render wins. Give each its own `id` to keep both: `useGlobalStyles('.card', styles, { id: 'theme' })`. Where both set the same style, the one that rendered later on this page wins, also after the first one changes. Styles without CSS, such as `{}`, remove what is there, and `undefined` leaves it as it is. With `{ root }`, each shadow root has its own.

On a server, only calls with the same `id` replace each other, and `{}` removes nothing. So on a page that a server renders, use one call for each selector, or give each call its own `id`. In development, the server warns about two calls that have neither.

On a page that streams, call `useGlobalStyles()` and `useRawCSS()` outside the `<Suspense>` boundaries. The CSS of a boundary that resolves late is in the `<body>`, after all rules in the `<head>`. So where a selector counts the same, it wins over them, also over what the browser writes later.

The styles of a component count as two classes, and those of its sub-elements as three. To change them from outside, pass `styles` to the component, or use a selector that counts more, such as `.card.card.card`. With one that counts the same, the order of the rules decides, and it is not the same on every page.

### useRawCSS

Injects CSS as you write it:

```tsx
import { useRawCSS } from '@tastyle/react';

function GlobalReset() {
  useRawCSS(`
    body { margin: 0; padding: 0; }
  `);

  return null;
}
```

Raw CSS comes after all other styles, so it wins over a rule with the same weight, such as one in the [`globalStyles`](configuration.md#global-styles) of the configuration. A rule of a component weighs as much as two classes. On a page from a server, some styles still come later:

- A part that the server streams later, such as a [`<Suspense>` boundary](#useglobalstyles).
- In Next.js, the global styles of a Server Component, which are next to its element.
- A component that mounts in the browser, if only the server renders the raw CSS, as in a Server Component or outside of an Astro island.

An `@import` works in each call, but not in a shadow root. On a server, it comes before all other styles, so give the rules that it loads more weight.

Without an `id` the CSS is permanent, and the same text is injected once. With an `id`, as in `useRawCSS(css, { id: 'theme' })`, new CSS takes the place of the old, and an empty string removes it. `useRawCSS(() => css, [deps], { id })` calls the function only when the deps change.

### useKeyframes

Injects a `@keyframes` rule and returns the name of the animation:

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

The steps are those of the [`@keyframes` style key](dsl.md#keyframes).

- **With a `name`**, new steps replace the old ones and the name stays. Each name belongs to one call, per `root`.
- **Without a `name`**, the name comes from the steps. The rule is permanent, and calls with the same steps share it.

With a `name`, a function and deps skip the work while the deps are the same:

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

### useProperty

Registers a CSS `@property` rule, so that a custom property can animate. Permanent: a name is registered once per page, also from a shadow root, and later calls with it do nothing. For a property that [`configure({ properties })`](configuration.md#auto-property-types) or Tasty itself defines, no call changes the definition.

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

Injects `@font-face` rules. They are permanent, and the same descriptors are injected once.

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

Injects a `@counter-style` rule and returns its name. The rule is permanent. The first one with a `name` stays, and a different one gives a development warning. The descriptors are those of the [`@counter-style` style key](dsl.md#counter-style-counter-style).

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

Registers a CSS `@function`. The rule is permanent. The first one with a name stays, and a different one gives a development warning. The function name accepts `$$name` (matching the call site `$$name(...)`), `$name`, or `--name`.

```tsx
import { tasty, useFunction } from '@tastyle/react';

const Box = tasty({ styles: { margin: '$$negative(10px) top' } });

function Layout() {
  useFunction('$$negative', { args: ['$value'], result: '(-1 * $value)' });
  return <Box />;
}
```

Call the function in `styles` or `tokens`, not in the `style` prop: Tasty doesn't parse that, so `$$name(...)` stays as it is and the polyfill can't replace the call.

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

- Styles are not updating: make sure `configure()` runs before first render, and [look at the element and its rules](debug.md).
- SSR output looks wrong: check the [SSR guide](ssr.md) for collector setup. All style functions write to the nearest `TastyRegistry`, or else to the collector that `runWithCollector()` bound.
- "Server rendering without a style collector" in development: add `tastyIntegration()` (Astro), `TastyRegistry` (Next.js), or `runWithCollector()` ([why](ssr.md#server-rendering-without-a-style-collector-warning)).
- No CSS from the style functions in a React Server Component tree: render a `tasty()` component after them in each RSC tree; it emits their CSS ([Using Tasty in Server Components](ssr.md#using-tasty-in-server-components)).
