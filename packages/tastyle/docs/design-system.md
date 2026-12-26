# Building a Design System

This guide builds a design system in the order you need its parts: tokens, state aliases, recipes, simple components, compound components, and the rules for changing them.

To introduce Tasty into existing components step by step, see the [Adoption Guide](adoption.md). For the reasons behind the component patterns, see [Methodology](methodology.md).

---

## Designing your token vocabulary

Define tokens with `configure({ tokens })`, and use them in styles as `#name` (colors) or `$name` (other values). See [Configuration — Design Tokens](configuration.md#design-tokens) for the API.

### Color tokens

Name a token by its purpose, not by its look:

```tsx
import { configure } from '@tastyle/react';

configure({
  tokens: {
    // Surfaces
    '#surface': '#fff',
    '#surface-hover': '#f5f5f5',
    '#surface-pressed': '#ebebeb',

    // Primary action
    '#primary': 'oklch(55% 0.25 265)',
    '#primary-hover': 'oklch(50% 0.25 265)',
    '#primary-pressed': 'oklch(45% 0.25 265)',
    '#on-primary': '#fff',

    // Semantic
    '#danger': 'oklch(55% 0.22 25)',
    '#danger-hover': 'oklch(50% 0.22 25)',
    '#on-danger': '#fff',

    // Text
    '#text': '#111',
    '#text-secondary': '#666',

    // Borders
    '#border': '#e0e0e0',

    // Spacing and shape scale
    $gap: '8px',
    $radius: '4px',
    '$border-width': '1px',
    '$outline-width': '2px',
  },
  // Built-in units compile to fixed values by default. Pointing them at the
  // tokens above lets a theme or density mode change the scale at runtime.
  units: {
    x: 'var(--gap)', // 2x → calc(2 * var(--gap))
    r: 'var(--radius)',
    bw: 'var(--border-width)',
    ow: 'var(--outline-width)',
  },
});
```

Leave out the `units` block to keep the [built-in fixed scale](dsl.md#built-in-units), or set fixed values there instead (`units: { x: '8px', r: '4px' }`). The boolean shorthands follow the scale: `radius: true` is `1r`, `border: true` is `1bw`, and `outline: true` is `1ow`.

Switch themes in the tokens, not in the components. A token's value can be a state map: `'#surface': { _: '#fff', '@dark': '#1c1c1e' }`.

An `#on-*` token is the text color on a fill of that name: `color: '#on-primary'` goes with `fill: '#primary'`.

To generate the whole palette instead of hand-picking values, with dark and high-contrast variants and solved contrast, use [Glaze](https://github.com/tenphi/glaze) and pass its tokens to `configure({ tokens: theme.tasty() })`.

### Replace tokens for value aliases

To put a value such as `'$card-padding': '4x'` into the CSS itself, without a custom property, define it in `configure({ replaceTokens })`: [Replace Tokens](configuration.md#replace-tokens-parse-time-substitution).

### Typography presets

Define the text styles once with `configure({ presets })`, and components use `preset: 'h1'` or `preset: 't2'`. Preset values can be state maps for responsive or theme-aware typography. See [Typography — Define presets](typography.md#2-define-presets).

### Registering brand fonts

Register your design system's custom fonts once with `configure({ fontFaces })`, so every component can name the family in `font`: [Font Face](configuration.md#font-face).

---

## Defining state aliases

State aliases let you write `@mobile` instead of `@media(w < 768px)` in every component. Define them once in `configure()`:

```tsx
configure({
  states: {
    '@mobile': '@media(w < 768px)',
    '@tablet': '@media(768px <= w < 1024px)',
    '@desktop': '@media(w >= 1024px)',
    '@dark':
      '@root(schema=dark) | (!@root(schema) & @media(prefers-color-scheme: dark))',
    '@reduced-motion': '@media(prefers-reduced-motion: reduce)',
  },
});
```

Every component can now use these without repeating the query logic:

```tsx
const Card = tasty({
  styles: {
    padding: { _: '4x', '@mobile': '2x' },
    flow: { _: 'row', '@mobile': 'column' },
    radius: { _: '1r', '@mobile': '0' },
  },
});
```

Aliases can build on each other (`'@touch': '@mobile | @tablet'`), and a component can define its own: see [Style Mapping](dsl.md#style-mapping).

---

## Creating recipes

Recipes are named style bundles for patterns that repeat across components. Define them in `configure()`:

```tsx
configure({
  recipes: {
    card: {
      padding: '4x',
      fill: '#surface',
      radius: '1r',
      border: true,
    },
    elevated: {
      shadow: '0 2x 4x #shadow',
    },
    'input-reset': {
      border: 'none',
      outline: 'none',
      fill: '#clear',
      font: true,
      preset: 't3',
    },
    interactive: {
      cursor: { _: 'pointer', disabled: 'not-allowed' },
      opacity: { _: '1', disabled: '.5' },
      transition: 'theme',
    },
  },
});
```

Components use recipes by name:

```tsx
const ProfileCard = tasty({
  styles: {
    recipe: 'card elevated',
    color: '#text',
    Title: { preset: 'h3', color: '#primary' },
  },
  elements: { Title: 'h2' },
});
```

Recipes after a `/` are applied _after_ local styles (post-merge), so their states take priority: `recipe: 'input-reset / interactive'`. See [Style DSL — Recipes](dsl.md#recipes) for composition and [Configuration — Recipes](configuration.md#recipes) for the definitions.

---

## Building primitive components

Primitives are the layout components that an app is composed of. They have few styles of their own and take some as props.

### Layout primitives

```tsx
import { tasty, FLOW_STYLES, POSITION_STYLES } from '@tastyle/react';

const Space = tasty({
  as: 'div',
  styles: {
    display: 'flex',
    flow: 'column',
    gap: '1x',
  },
  styleProps: FLOW_STYLES,
});

const Box = tasty({
  as: 'div',
  styles: {
    display: 'block',
  },
  styleProps: [...FLOW_STYLES, ...POSITION_STYLES, 'padding', 'fill', 'radius'],
});

const Grid = tasty({
  as: 'div',
  styles: {
    display: 'grid',
    gap: '1x',
  },
  styleProps: FLOW_STYLES, // includes gridColumns, gridRows, gridAreas
});
```

In the app:

```tsx
<Space flow="row" gap="2x" placeItems="center">
  <Title>Dashboard</Title>
  <Button placeSelf="end">Add Item</Button>
</Space>

<Grid gridColumns={{ _: '1fr', '@tablet': '1fr 1fr', '@desktop': '1fr 1fr 1fr' }} gap="3x">
  <Card>...</Card>
  <Card>...</Card>
  <Card>...</Card>
</Grid>
```

Which lists fit which component, and why to expose few: [Methodology — Choosing what to expose](methodology.md#choosing-what-to-expose).

### Interactive components with variants

Variants are named looks that replace each other. `modProps` are for states that combine, such as size or loading ([when to use which](methodology.md#variants-vs-modprops)):

```tsx
const Button = tasty({
  as: 'button',
  modProps: { size: ['sm', 'md', 'lg'] as const },
  styles: {
    recipe: 'interactive',
    padding: { _: '1.5x 3x', 'size=sm': '1x 2x', 'size=lg': '2x 4x' },
    radius: '1r',
  },
  variants: {
    default: {
      fill: {
        _: '#primary',
        ':hover': '#primary-hover',
        disabled: '#surface',
      },
      color: '#on-primary',
    },
    danger: {
      fill: { _: '#danger', ':hover': '#danger-hover', disabled: '#surface' },
      color: '#on-danger',
    },
  },
});

<Button variant="danger" size="lg">
  Delete
</Button>;
```

How `variant` falls back and which variants emit CSS: [React API — Variants](react-api.md#variants).

---

## Building compound components

A compound component has inner parts: a card has a title, content, and a footer. Make simple parts sub-elements. A part with its own interactive states and many styles, such as an input box or a button, or one that renders in a portal, such as a popover, is its own component with a `<part>Styles` prop: see [Methodology — Sub-element or its own component](methodology.md#sub-element-or-its-own-component).

```tsx
const Card = tasty({
  styles: {
    recipe: 'card',
    flow: 'column',
    gap: '2x',

    Title: {
      preset: 'h3',
      color: '#primary',
    },
    Content: {
      preset: 't2',
      color: '#text',
    },
    Footer: {
      display: 'flex',
      flow: 'row',
      gap: '1x',
      justify: 'flex-end',
      padding: '2x top',
      border: '1bw solid #border top',
    },
  },
  elements: {
    Title: 'h2',
    Content: 'div',
    Footer: 'div',
  },
});
```

Usage:

```tsx
<Card>
  <Card.Title>Monthly Revenue</Card.Title>
  <Card.Content>$1.2M — up 12% from last month.</Card.Content>
  <Card.Footer>
    <Button>Details</Button>
  </Card.Footer>
</Card>
```

Sub-elements follow the root's states: with `mods={{ disabled: true }}` on `<Card>`, a `disabled` key in the styles of `Title` matches ([Methodology — Component architecture](methodology.md#component-architecture-root--sub-elements)). For the `elements` config and the selector affix `$`, see [React API — Sub-element Styling](react-api.md#sub-element-styling).

---

## Defining the override contract

Tell the people who use your components how to change them.

### What to use

1. **Style props** for layout and spacing: `<Space flow="row" gap="3x">`.
2. **`modProps` and variants** for the states and looks that the component has: `<Button variant="danger" size="lg">`.
3. **Tokens** for a value of one instance: `<ProgressBar tokens={{ $progress: '75%' }} />`.
4. **Styled wrappers** for other styles, with `tasty(Base, { styles })`:

```tsx
const DangerButton = tasty(Button, {
  styles: {
    fill: {
      _: '#danger',
      ':hover': '#danger-hover',
      disabled: '@inherit', // a map with '_' replaces the parent's; keep its disabled branch
    },
    color: '#on-danger',
  },
});
```

### What to discourage

- **The `styles` prop** on an instance: create a styled wrapper instead.
- **The `style` prop:** it has no tokens, units or states. Keep it for libraries that need inline styles.
- **Restyling sub-elements from outside:** give the component a prop or a variant for that change.

The reasons are in [Methodology — styles prop vs style prop](methodology.md#styles-prop-vs-style-prop) and [Wrapping and extension](methodology.md#wrapping-and-extension).

---

## Guardrails: linting and types

Register the names you pass to `configure()` in two more places, so that a wrong name is found early:

- **`tasty.config.ts`** lists the tokens, states, presets, and recipes for [`@tastyle/eslint-plugin`](getting-started.md#eslint-plugin), with `importSources` naming the module product code imports `tasty()` from. Unknown colors, presets, and recipes then fail lint (`valid-color-token`, `valid-preset`, `valid-recipe`), and `strict` adds checks for unknown `$` tokens and state aliases (`valid-custom-property`, `no-unknown-state-alias`). `npx tastyle config-sync` checks that the lists match `configure()`, so CI can run it.
- **`tasty.d.ts`** registers the color and preset names (`TastyNamedColors`, `TastyPresetNames`), so they autocomplete in editors: [Registering your names](configuration.md#registering-your-names-and-extensions).

Deriving both lists from the same token and recipe modules that `config.ts` imports keeps all three in sync.

---

## Project structure

A recommended structure for a design system built on Tasty:

```
ds/
  config.ts              # configure() — tokens, units, states, recipes
  tasty.config.ts        # Names the ESLint plugin validates against
  tasty.d.ts             # TypeScript augmentation for autocomplete
  primitives/
    Space.tsx             # Layout: flex container with FLOW_STYLES
    Box.tsx               # Generic container
    Grid.tsx              # Grid container
    Text.tsx              # Text element with preset + color
  components/
    Button.tsx            # Interactive component with variants
    Card.tsx              # Compound component with sub-elements
    Input.tsx             # Form input with recipes
    Dialog.tsx            # Overlay compound component
  recipes/
    index.ts              # Recipe definitions (imported by config.ts)
  tokens/
    colors.ts             # Color token definitions
    typography.ts         # Typography presets for configure({ presets })
    units.ts              # Spacing and shape scale for configure({ units })
  index.ts                # Public API: re-exports components + configure
```

`config.ts` imports the tokens and recipes and calls `configure()`. Import it at the app's entry point, before any component renders. Components use tokens and recipes by name, so they import neither.

---

## Learn more

- **[Methodology](methodology.md)** — The recommended patterns for structuring Tasty components
- **[Configuration](configuration.md)** — Full `configure()` API: tokens, recipes, custom units, style handlers
- **[React API](react-api.md)** — `tasty()` factory, component props, variants, sub-elements, style functions
- **[Adoption Guide](adoption.md)** — Who should adopt Tasty, incremental phases, what changes for product engineers
