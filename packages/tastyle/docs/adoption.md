# Adoption Guide

Tasty is most useful where reusable component styling has become a state-resolution problem: hover intersects with disabled, variants intersect with themes, and every extension makes selector behavior harder to predict.

It normally sits underneath a design system’s existing components. You can preserve their public React APIs while moving their style logic into state maps that produce one declared winner. Adoption should start with a small, state-heavy component—not an all-at-once rewrite.

This guide is for design-system maintainers and platform engineers evaluating Tasty or introducing it into an existing codebase. Use it for rollout strategy and adoption sequencing; use the [Comparison guide](comparison.md) when the open question is whether Tasty is the right tool.

---

## Where Tasty sits in the stack

Tasty is not the surface your product engineers interact with directly. It sits one layer below:

```
Product code
  └─ DS components (Button, Card, Layout, ...)
       └─ Tasty engine (tasty(), configure(), style functions)
            └─ CSS (mutually exclusive selectors, tokens, custom properties)
```

**What Tasty owns:**

- The DSL and value parser (tokens, custom units, auto-calc, color opacity)
- State compilation (mutually exclusive selectors from state maps)
- Style injection and deduplication (runtime or build-time)
- The `tasty()` component factory and style functions (`useStyles`, `useGlobalStyles`, …)
- The lint rules and TypeScript extension interfaces that check usage against your vocabulary

**What the DS team owns:**

- Token names and values (colors, spacing, typography)
- Custom units and their semantics
- State aliases (`@mobile`, `@dark`, `@compact`)
- Recipes (reusable style bundles)
- Which style props each component exposes
- Sub-element structure for compound components
- The override and extension rules product teams follow

Two teams using Tasty can end up with very different authoring models. That is by design.

---

## Who should adopt Tasty

**Strong fit:**

- A design-system or platform team that owns shared component APIs
- Components with complex, intersecting states (hover + disabled + theme + breakpoint)
- Teams that need deterministic style resolution without cascade/specificity bugs
- Organizations that want tokens, states, and extension rules to stay consistent across products

**Not the right fit:**

- Solo developers building a one-off app with minimal UI structure
- Teams that want a shared utility vocabulary and direct markup authoring (Tailwind is better here)
- Projects where low ceremony matters more than central governance
- Codebases where intersecting state complexity is low

For a detailed comparison with Tailwind, Panda CSS, vanilla-extract, StyleX, Stitches, and Emotion, see the [Comparison guide](comparison.md).

---

## What you are expected to define

Tasty provides the engine. The DS team defines the language that runs on it. Here is what that typically involves:

| Layer              | What you define                                                                     | Where                                               |
| ------------------ | ----------------------------------------------------------------------------------- | --------------------------------------------------- |
| **Tokens**         | Color names and named values (`#surface`, `$sidebar-width`)                         | `configure({ tokens })`                             |
| **Units**          | Spacing step, radius, border and outline widths (`x`, `r`, `bw`, `ow`, or your own) | `configure({ units })`                              |
| **State aliases**  | Responsive breakpoints, theme modes, feature flags                                  | `configure({ states })`                             |
| **Recipes**        | Reusable style bundles (card, elevated, input-reset)                                | `configure({ recipes })`                            |
| **Typography**     | Preset definitions (h1-h6, t1-t4, etc.)                                             | `configure({ presets: { ... } })`                   |
| **Style props**    | Which CSS properties each component exposes as React props                          | `styleProps` in each component                      |
| **Sub-elements**   | Inner parts of compound components (Title, Icon, Content)                           | `elements` + capitalized keys in `styles`           |
| **Component API**  | Typed props for states, values, and looks                                           | `modProps`, `tokenProps`, `variants`                |
| **Override rules** | How product engineers extend or constrain components                                | Styled wrappers via `tasty(Base, { ... })`          |
| **Guardrails**     | The names the linter and TypeScript check against                                   | `tasty.config.ts`, `declare module '@tastyle/react'` |

The same engine can power a minimal design system with a handful of tokens:

```tsx
configure({
  tokens: { '#bg': '#white', '#text': '#111' },
  states: { '@dark': '@root(schema=dark)' },
});
```

...or an enterprise-scale system with dozens of tokens, multiple state aliases, typography presets, recipes, and custom units. The scope is yours to decide.

Here is how the layers connect end-to-end. The DS team configures the engine, defines components, and product engineers consume them:

```tsx
// ds/config.ts — DS team defines the language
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

// ds/components/Card.tsx — DS team builds components on top
const Card = tasty({
  styles: {
    recipe: 'card',
    Title: { preset: 'h3', color: '#primary' },
    Body: { preset: 't2', color: '#text' },
  },
  elements: { Title: 'h2', Body: 'div' },
  styleProps: ['padding', 'fill'],
});

// app/Dashboard.tsx — product engineer uses the component
<Card padding={{ '': '4x', '@mobile': '2x' }}>
  <Card.Title>Monthly Revenue</Card.Title>
  <Card.Body>$1.2M — up 12% from last month</Card.Body>
</Card>;
```

See [Configuration](configuration.md) for the full `configure()` API.

---

## Incremental adoption

You do not need to adopt everything at once. Tasty is designed to be introduced layer by layer.

A practical first slice is one component that already suffers from intersecting state and variant logic: a button, input, menu item, disclosure, or interactive card. Keep its public API unchanged, move one or two properties into Tasty state maps, and verify that the declared priority matches the behavior your team expects.

This proves the differentiator before you invest in a complete token vocabulary or migrate an entire component library.

### Phase 1 -- Pilot one state-heavy component

Choose a component with a known hover/disabled, focus/error, or variant/theme interaction. Preserve its external props and visual behavior. The pilot should answer three questions:

1. Is the state map easier to review than the existing selectors or conditional class logic?
2. Does extending the component keep the intended state priority?
3. Can your current tokens and component API move over without product-code churn?

If the answer is yes, establish the shared design-system vocabulary around the successful slice.

### Phase 2 -- Tokens and units

Start by defining your design tokens and custom units. This is the lowest-risk step: it only configures the parser and does not require rewriting any components.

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
  // Built-in units (x, r, cr, bw, ow) compile to fixed values by default.
  // A DS often points them at the custom properties above, so the scale
  // is controlled by CSS at runtime rather than fixed at build time:
  units: {
    x: 'var(--gap)', // 2x → calc(2 * var(--gap))
    r: 'var(--radius)',
    bw: 'var(--border-width)',
  },
});
```

Turn on the guardrails in the same step. Add [`@tenphi/eslint-plugin-tasty`](https://github.com/tenphi/tasty/tree/main/packages/eslint-plugin#readme) with `tasty.configs.recommended` and a `tasty.config.ts` that lists the tokens, units, states, presets, and recipes as you define them, and register the same color and preset names for TypeScript autocomplete (`TastyNamedColors`, `TastyPresetNames`). Every component you migrate from here on is checked against the vocabulary. See [Getting Started — ESLint plugin](getting-started.md#eslint-plugin).

### Phase 3 -- State aliases and recipes

Define the state vocabulary your components will share. This is where you start encoding your team's conventions.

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

Pick 2-3 widely used primitives (Box, Text, Button) and rewrite them with `tasty()`. Keep the public API identical so product code does not need to change.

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

At this point you can validate the DSL, token workflow, and component authoring experience before expanding the rollout.

### Phase 5 -- Expand state resolution

Move the components with the most painful intersecting states (buttons with hover + disabled + theme variants, inputs with focus + error + readonly) to Tasty's state map syntax. This is where mutually exclusive selectors start paying off.

```tsx
const Button = tasty({
  as: 'button',
  styles: {
    fill: {
      '': '#primary',
      ':hover': '#primary-hover',
      ':active': '#primary-pressed',
      // `disabled` is a data-attribute modifier → [data-disabled].
      // Tasty auto-applies it from the native `disabled` attribute.
      // `[disabled]` (attribute selector) also works here.
      disabled: '#surface',
    },
    color: {
      '': '#on-primary',
      disabled: '#text.40',
    },
    cursor: {
      '': 'pointer',
      disabled: 'not-allowed',
    },
    transition: 'theme',
  },
});
```

### Phase 6 -- Standardize style props and sub-elements

Define which style props each component category exposes. Layout components get flow/gap/padding. Interactive components get positioning. Compound components declare sub-elements.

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

Migrate the remaining components, switch the [ESLint plugin](https://github.com/tenphi/tasty/tree/main/packages/eslint-plugin#readme) to `tasty.configs.strict` to also catch unknown `$` tokens and state aliases, and choose between [server-only `tasty()`](ssr.md) and [`tastyStatic()` build-time extraction](tasty-static.md) when a page should ship no Tasty styling runtime.

---

## What changes for product engineers

When a DS is powered by Tasty, product engineers typically interact with **components, not Tasty itself**. Here is what changes from their perspective:

**They do not write CSS directly.** Styling decisions are embedded in the components the DS provides. Product code consumes components, tokens, and style props.

**Overrides use styled wrappers.** Instead of passing one-off `className` or `style` props, product engineers extend components:

```tsx
import { tasty } from '@tastyle/react';
import { Button } from 'my-ds';

// Replace mode: providing '' (default) key replaces the parent's fill entirely
const DangerButton = tasty(Button, {
  styles: {
    fill: { '': '#danger', ':hover': '#danger-hover' },
  },
});

// Extend mode: omitting '' key preserves parent states and adds/overrides
const LoadingButton = tasty(Button, {
  styles: {
    fill: {
      loading: '#yellow', // new state appended
      disabled: '#gray.20', // existing state overridden in place
    },
  },
});
```

**Style props replace raw CSS.** Layout, spacing, and positioning are controlled through typed props on the components that expose them:

```tsx
<Space flow="row" gap="2x" placeItems="center">
  <Title>Dashboard</Title>
  <Button placeSelf="end">Add Item</Button>
</Space>
```

**Components are server components by default.** All `tasty()` components and style functions are hook-free, so they work as React Server Components without `'use client'`. In server-only contexts they ship no Tasty styling runtime. Astro without `client:*` directives ships no client JavaScript; server-only Next.js RSC follows the same Tasty architecture, while final output depends on the application deployment. Product engineers only add `'use client'` when their component needs actual React interactivity (state, effects, event handlers), never because of styling.

**No cascade/specificity concerns.** Tasty's mutually exclusive selectors mean extending a component cannot accidentally break another. Import order, class name collisions, and specificity arithmetic are non-issues.

---

## Migration and Interop Notes

- **From Tailwind**: keep utility-authored product surfaces as-is at first, and use Tasty to build or replace the design-system primitives underneath them instead of forcing an all-at-once markup rewrite.
- **From CSS-in-JS libraries**: start with shared primitives such as `Box`, `Text`, and `Button`, preserve the external component API, and move state logic into Tasty state maps so behavior changes without product-code churn.
- **From CSS Modules or plain CSS**: migrate token definitions and repeated patterns first, then wrap existing DOM structure with `tasty()` components gradually rather than converting every stylesheet at once.

---

## Learn more

- [README](../README.md) -- overview, quick start, and feature highlights
- [Getting Started](getting-started.md) -- installation, first component, tooling setup
- [Methodology](methodology.md) -- the recommended patterns for structuring Tasty components
- [Building a Design System](design-system.md) -- practical guide to building a DS layer with Tasty
- [Style DSL](dsl.md) -- state maps, tokens, units, extending semantics, keyframes, @property
- [React API](react-api.md) -- `tasty()` factory, component props, variants, sub-elements, style functions
- [Configuration](configuration.md) -- tokens, recipes, custom units, style handlers, and TypeScript extensions
- [Style Properties](styles.md) -- complete reference for all enhanced style properties
- [Comparison](comparison.md) -- positioning and trade-offs vs. other styling systems
- [Build-Time Extraction (`tastyStatic`)](tasty-static.md) -- static styling with the Babel plugin
