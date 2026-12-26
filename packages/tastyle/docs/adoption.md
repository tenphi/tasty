# Adoption Guide

This guide is for the people who maintain a design system and want to bring Tasty into its existing components. Start with one component that has many states, keep its props as they are, and move only its styles. No rewrite is needed.

Not sure yet that Tasty is the right tool? Read the [Comparison](comparison.md) first.

---

## Where Tasty sits in the stack

Apps use your components, and your components use Tasty:

```
Product code
  └─ DS components (Button, Card, Layout, ...)
       └─ Tasty (tasty(), configure(), style functions)
            └─ CSS (selectors that never overlap, custom properties)
```

**What Tasty owns:**

- The style language: state maps, tokens, units, math, color opacity
- The CSS: its selectors, and writing it once, at build time, on the server or in the browser
- `tasty()` and the style functions (`useStyles`, `useGlobalStyles`, …)
- The lint rules and the types that check your names

**What the DS team owns:**

- Token names and values (colors, spacing, typography)
- Units
- State aliases (`@mobile`, `@dark`, `@compact`)
- Recipes (reusable style bundles)
- Which style props each component exposes
- Sub-element structure for compound components
- The rules for changing a component from outside

---

## Who should adopt Tasty

**Strong fit:**

- A team that owns the components of several apps
- Components with states that meet: hover, disabled, theme and breakpoint
- Bugs that come from the cascade or from specificity

**Not the right fit:**

- A small app without shared components
- A team that wants to style in the markup with ready utilities: Tailwind is better there
- Components with few states

---

## What you are expected to define

The DS team defines these parts, all of them optional:

| Layer              | What you define                                                                     | Where                                                |
| ------------------ | ----------------------------------------------------------------------------------- | ---------------------------------------------------- |
| **Tokens**         | Color names and named values (`#surface`, `$sidebar-width`)                         | `configure({ tokens })`                              |
| **Units**          | Spacing step, radius, border and outline widths (`x`, `r`, `bw`, `ow`, or your own) | `configure({ units })`                               |
| **State aliases**  | Responsive breakpoints, theme modes, feature flags                                  | `configure({ states })`                              |
| **Recipes**        | Reusable style bundles (card, elevated, input-reset)                                | `configure({ recipes })`                             |
| **Typography**     | Preset definitions (h1-h6, t1-t4, etc.)                                             | `configure({ presets: { ... } })`                    |
| **Style props**    | Which CSS properties each component exposes as React props                          | `styleProps` in each component                       |
| **Sub-elements**   | Inner parts of compound components (Title, Icon, Content)                           | `elements` + capitalized keys in `styles`            |
| **Component API**  | Typed props for states, values, and looks                                           | `modProps`, `tokenProps`, `variants`                 |
| **Override rules** | How product engineers extend or constrain components                                | Styled wrappers via `tasty(Base, { ... })`           |
| **Guardrails**     | The names the linter and TypeScript check against                                   | `tasty.config.ts`, `declare module '@tastyle/react'` |

Here is how the parts work together:

```tsx
// ds/config.ts: the DS team defines the names
configure({
  tokens: {
    '#primary': 'oklch(55% 0.25 265)',
    '#surface': '#fff',
    '#text': '#111',
  },
  states: { '@mobile': '@media(w < 768px)', '@dark': '@root(schema=dark)' },
  recipes: {
    card: { padding: '4x', fill: '#surface', radius: '1r', border: true },
  },
});

// ds/components/Card.tsx: the DS team builds components with them
const Card = tasty({
  styles: {
    recipe: 'card',
    Title: { preset: 'h3', color: '#primary' },
    Body: { preset: 't2', color: '#text' },
  },
  elements: { Title: 'h2', Body: 'div' },
  styleProps: ['padding', 'fill'],
});

// app/Dashboard.tsx: an app uses the component
<Card padding={{ _: '4x', '@mobile': '2x' }}>
  <Card.Title>Monthly Revenue</Card.Title>
  <Card.Body>$1.2M — up 12% from last month</Card.Body>
</Card>;
```

See [Configuration](configuration.md) for the full `configure()` API.

---

## Incremental adoption

### Phase 1 -- Try one component with many states

Choose a component where states meet, such as hover and disabled, focus and error, or variant and theme: a button, an input, a menu item. Keep its props and its look, and move one or two properties into state maps. Then ask:

1. Is the state map easier to review than the selectors or class names it replaces?
2. Do the states keep their order when you extend the component?
3. Could your tokens and props stay, so that no app had to change?

If so, go on to the names that all components share.

### Phase 2 -- Tokens and units

Define your tokens and units. No component changes in this step.

```tsx
import { configure } from '@tastyle/react';

configure({
  tokens: {
    '#primary': 'oklch(55% 0.25 265)',
    '#surface': '#white',
    '#text': '#111',
    '$card-padding': '4x',
    $gap: '8px',
    $radius: '6px',
    '$border-width': '1px',
  },
  // The built-in units (x, r, cr, bw, ow) compile to fixed values.
  // Point them at the tokens above to change the scale at runtime:
  units: {
    x: 'var(--gap)', // 2x → calc(2 * var(--gap))
    r: 'var(--radius)',
    bw: 'var(--border-width)',
  },
});
```

Turn on the lint rules in the same step. Add [`@tastyle/eslint-plugin`](https://github.com/tenphi/tasty/tree/main/packages/eslint-plugin#readme) with `tasty.configs.recommended` and a `tasty.config.ts` that lists the tokens, units, states, presets, and recipes as you define them, and register the same color and preset names for TypeScript autocomplete (`TastyNamedColors`, `TastyPresetNames`). See [Getting Started — ESLint plugin](getting-started.md#eslint-plugin).

### Phase 3 -- State aliases and recipes

Define the states and the style bundles that your components share.

```tsx
configure({
  states: {
    '@mobile': '@media(w < 768px)',
    '@tablet': '@media(768px <= w < 1024px)',
    '@dark':
      '@root(schema=dark) | (!@root(schema) & @media(prefers-color-scheme: dark))',
  },
  recipes: {
    card: { padding: '4x', fill: '#surface', radius: '1r', border: true },
    elevated: { shadow: '0 2x 4x #shadow' },
  },
});
```

### Phase 4 -- Migrate a few primitives

Pick 2-3 widely used primitives (Box, Text, Button) and rewrite them with `tasty()`. Keep their props, so that apps don't change.

```tsx
const Box = tasty({
  as: 'div',
  styles: {
    display: 'flex',
    flow: 'column',
    gap: '1x',
  },
  styleProps: ['gap', 'flow', 'padding', 'fill'],
});
```

### Phase 5 -- Move the components with the most states

These are the buttons with hover, disabled and theme variants, and the inputs with focus, error and read-only.

```tsx
const Button = tasty({
  as: 'button',
  styles: {
    fill: {
      _: '#primary',
      ':hover': '#primary-hover',
      ':active': '#primary-pressed',
      disabled: '#surface', // from the `disabled` prop
    },
    color: {
      _: '#on-primary',
      disabled: '#text.40',
    },
    cursor: {
      _: 'pointer',
      disabled: 'not-allowed',
    },
    transition: 'theme',
  },
});
```

### Phase 6 -- Standardize style props and sub-elements

Decide which style props each kind of component takes. Layout components get flow, gap and padding, interactive components get positioning, and compound components declare sub-elements. See [Choosing what to expose](methodology.md#choosing-what-to-expose).

```tsx
const Card = tasty({
  styles: {
    recipe: 'card elevated',
    Title: { preset: 'h3', color: '#primary' },
    Content: { color: '#text', preset: 't2' },
  },
  elements: { Title: 'h2', Content: 'div' },
  styleProps: ['padding', 'fill', 'radius'],
});
```

### Phase 7 -- Expand to full DS coverage

Move the remaining components, and switch the ESLint plugin to `tasty.configs.strict`, which also reports unknown `$` tokens and state aliases. For pages that should ship no Tasty code to the browser, see [Choosing a rendering mode](getting-started.md#choosing-a-rendering-mode).

---

## What changes for product engineers

They use your components, with their props and style props, and seldom write styles.

**To change a component, they extend it** instead of passing `className` or `style`:

```tsx
import { tasty } from '@tastyle/react';
import { Button } from 'my-ds';

// A map with the default state '_' replaces the fill of Button, its other states too
const DangerButton = tasty(Button, {
  styles: {
    fill: { _: '#danger', ':hover': '#danger-hover' },
  },
});

// A map without '_' keeps the states of Button, and adds or changes some
const LoadingButton = tasty(Button, {
  styles: {
    fill: {
      loading: '#yellow', // a new state, with the highest priority
      disabled: '#gray.20', // a state of Button, in its old place
    },
  },
});
```

**Layout and spacing are typed props** of the components that have them:

```tsx
<Space flow="row" gap="2x" placeItems="center">
  <Title>Dashboard</Title>
  <Button placeSelf="end">Add Item</Button>
</Space>
```

**Styles need no `'use client'`.** `tasty()` components and style functions work in React Server Components. A component needs `'use client'` only for its own state, effects or event handlers.

**The order of imports doesn't matter.** An extension has its own class, so it can't change another component.

---

## Migration and Interop Notes

- **From Tailwind**: keep the utilities in the markup of your apps at first, and replace the shared components below them.
- **From a CSS-in-JS library**: start with shared components such as `Box`, `Text`, and `Button`, and keep their props.
- **From CSS Modules or plain CSS**: move the tokens and the repeated patterns first, then one component at a time.

---

## Learn more

- [README](../README.md) -- overview and quick start
- [Getting Started](getting-started.md) -- installation, first component, tooling setup
- [Methodology](methodology.md) -- how to structure Tasty components
- [Building a Design System](design-system.md) -- tokens, recipes, simple and compound components
- [Style DSL](dsl.md) -- state maps, tokens, units, extending semantics, keyframes, @property
- [React API](react-api.md) -- `tasty()` factory, component props, variants, sub-elements, style functions
- [Configuration](configuration.md) -- tokens, recipes, custom units, style handlers, and TypeScript extensions
- [Style Properties](styles.md) -- the style properties that Tasty adds to CSS
- [Comparison](comparison.md) -- Tasty next to other styling tools
- [Build-Time Extraction (`tastyStatic`)](tasty-static.md) -- static styling, compiled during the build
