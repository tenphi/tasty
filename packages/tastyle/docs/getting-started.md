# Getting Started

Install Tasty, build one button, then add the tokens and states of your design system.

Still choosing a tool? Read the [Introduction](../README.md), the [Comparison](comparison.md), and the [Adoption Guide](adoption.md). Your app has Tasty 3? Follow the [migration guide](migration-v4.md).

---

## Prerequisites

- **Node.js** >= 22
- **React** >= 19
- **Package manager**: pnpm, npm, or yarn

---

## Install

```bash
pnpm add @tastyle/react
pnpm add -D tastyle
```

`tastyle` brings the command line, this documentation and the rules for AI agents. Install two more packages only if you need them: [`@tastyle/compiler`](tasty-static-setup.md) extracts CSS at build time, and [`@tastyle/astro`](ssr.md#astro) is the Astro integration. Keep them all on the version of `@tastyle/react`: they are released together.

---

## Build a button whose states don’t fight

```tsx
import { tasty } from '@tastyle/react';

const Button = tasty({
  as: 'button',
  styles: {
    padding: '12px 20px',
    radius: '8px',
    border: '0',
    fill: {
      _: 'royalblue',
      ':hover': 'blue',
      ':active': 'navy',
      disabled: 'lightgray',
    },
    color: {
      _: 'white',
      disabled: 'dimgray',
    },
    cursor: {
      _: 'pointer',
      disabled: 'not-allowed',
    },
  },
});

export default function App() {
  return (
    <>
      <Button>Save changes</Button>
      <Button disabled>Disabled</Button>
    </>
  );
}
```

`tasty()` returns a React component. In a state map, the last key that matches wins. `_` is the [default state](dsl.md#default-state-ordering), for when no other key matches. `disabled` is last, so a disabled button stays gray under the pointer.

Tasty compiles the map to selectors that exclude one another, so only one background rule matches at a time. `disabled` is `[data-disabled]` in the CSS: Tasty sets `data-disabled`, `data-checked`, and `data-hidden` from the props `disabled`, `checked`, and `hidden`.

The example has plain CSS values, so it works without setup. See the [Style DSL](dsl.md) for all that a state map can do, and [Style Properties](styles.md) for `fill`, `radius` and the others.

---

## Add your design system’s language

`configure()` defines what all components share: tokens, state aliases, recipes, and units. Call it once, before your app renders:

```tsx
// src/tasty-config.ts
import { configure } from '@tastyle/react';

configure({
  states: {
    '@mobile': '@media(w < 768px)',
    '@dark': '@root(schema=dark)',
  },
});
```

`@root(schema=dark)` matches `<html data-schema="dark">`. If your app has another attribute, such as `data-theme="dark"`, write `@root(theme=dark)`.

Import this file first in your app's entry point:

```tsx
// src/main.tsx
import './tasty-config';
import { createRoot } from 'react-dom/client';
import App from './App';

createRoot(document.getElementById('root')!).render(<App />);
```

Next.js and Astro have no such file. See where to import it in [Next.js](ssr.md#nextjs-app-router), and which option loads it in [Astro](ssr.md#astro).

### Define shared tokens and units

A color token such as `#primary` is the custom property `--primary-color`, and `$sidebar-width` is `--sidebar-width`. Define them in `tokens`:

```tsx
// src/tasty-config.ts
import { configure } from '@tastyle/react';

configure({
  tokens: {
    '#primary': 'oklch(55% 0.25 265)',
    '#surface': '#fff',
    '#text': '#111',
    '$sidebar-width': '280px',
  },
});
```

A token can have a state map:

```tsx
configure({
  tokens: {
    '#primary': {
      _: 'oklch(55% 0.25 265)',
      '@dark': 'oklch(75% 0.2 265)',
    },
  },
});
```

Tasty writes the tokens to `:root` with the first style it renders. A color can have any CSS syntax, and also Tasty's [`okhsl(…)` and `okhst(…)`](dsl.md#css-color-functions).

Units work differently: `x`, `r`, `cr`, `bw`, and `ow` compile to plain values when styles are generated (`2x` → `16px` with the default `8px` step), so setting a `$gap` token does not change them. Change the scale with `configure({ units })`:

```tsx
configure({
  units: {
    x: '4px', // spacing step: 2x → 8px
    r: '8px', // radius: 1r → 8px
  },
});
```

To change the scale at runtime, for example per theme or density, point the unit at a token: with `units: { x: 'var(--gap)' }` and `tokens: { $gap: '8px' }`, `2x` compiles to `calc(2 * var(--gap))`. See [Built-in Units](dsl.md#built-in-units) for the defaults.

See [Configuration](configuration.md) for the full `configure()` API.

---

## ESLint plugin

The plugin finds unknown properties, tokens and presets, wrong state keys, and other mistakes in styles objects and JSX style props. It runs in ESLint 9 or later and in Oxlint.

### Install

```bash
pnpm add -D @tastyle/eslint-plugin
```

### Configure

Add the plugin to your flat config:

```js
// eslint.config.js
import tasty from '@tastyle/eslint-plugin';

export default [
  // ...your other configs
  tasty.configs.recommended,
];
```

### Tell it about your design system

To check your tokens, presets and recipes, the plugin needs their names. List what `configure()` defines in a `tasty.config.ts` next to your `package.json`:

```ts
// tasty.config.ts
export default {
  setup: './src/tasty-config.ts', // the module that calls configure()
  tokens: ['#primary', '#surface', '#text', '$sidebar-width'],
  states: ['@mobile', '@dark'],
  // also `presets`, `recipes`, `units` and `functions`, if you define some
  importSources: ['@my-org/ui'], // modules that re-export tasty()
};
```

The plugin checks tokens, units and functions also without a list, against the names that Tasty and CSS have. It checks states, presets and recipes once you list them. `importSources` is for a design system that exports `tasty()` from its own module: the plugin lints only calls whose import it can trace.

`npx tastyle config-sync` compares the lists with what the [`setup`](configuration.md#setup-the-module-that-calls-configure) module defines, and exits with 1 when they differ, so run it in CI. With [Tasty's harness for AI agents](../README.md#ai-coding-agents), an agent runs it as `tasty:config-sync`.

### What `recommended` catches

| Category            | Rules                                                                                                  | Examples                                                                 |
| ------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| Property validation | `known-property`, `valid-boolean-property`, `valid-sub-element`                                        | Flags typos like `pading` or invalid boolean usage                       |
| Value validation    | `valid-value`, `valid-color-token`, `valid-custom-unit`                                                | Catches `#nonexistent` tokens, bad unit syntax                           |
| State validation    | `valid-state-key`, `no-nested-state-map`, `require-default-state`                                      | Validates state key syntax, finds maps without a default state `_`       |
| Structure           | `valid-styles-structure`, `no-important`, `no-nested-selector`                                         | Prevents `!important`, invalid nesting                                   |
| Static mode         | `static-no-dynamic-values`, `static-valid-selector`                                                    | Enforces build-time constraints in `tastyStatic()`                       |
| Style properties    | `valid-preset`, `valid-recipe`, `valid-transition`, `valid-directional-modifier`, `valid-radius-shape` | Validates preset names, recipe references, transition syntax             |
| Token usage         | `no-raw-color-values`, `consistent-token-usage`, `no-raw-transition-duration`                          | Suggests `#color` tokens over raw colors, units over raw pixel lengths   |
| Preferred syntax    | `prefer-shorthand-property`, `prefer-auto-calc`, `prefer-hide`, `prefer-state-negation`, and others    | Suggests `fill` over `backgroundColor`, `(...)` over `calc(...)`         |
| Component props     | `no-style-prop`, `no-classname-prop`, `no-styles-prop`                                                 | Points escape hatches toward `tokens`, `mods`, and the component's props |
| Dynamic styles      | `no-runtime-styles-mutation`, `no-style-spread`                                                        | Warns on JavaScript values and spreads inside runtime style objects      |

### Strict config

`tasty.configs.strict` also reports unknown `$` tokens and `@` state aliases, and wrong state definitions in `configure()` and `tasty.config.ts`:

```js
export default [tasty.configs.strict];
```

### Type-aware JSX props

The plugin knows a style prop in JSX by its name. So it also reports a prop of the same name that isn't a style, such as `position: 'before' | 'after'` of your own component, and it skips components from other packages. Turn on `typeAwareJSX` to let the types of the props decide:

```js
// eslint.config.js
export default [
  tasty.configs.recommended,
  {
    settings: {
      tasty: {
        typeAwareJSX: true, // or { project: './tsconfig.json' }
      },
    },
  },
];
```

- It needs TypeScript 5.6–6.x, or 7.1 or later. TypeScript 7 is faster and runs its compiler in a separate process.
- typescript-eslint needs TypeScript 6 or earlier as `typescript`. To use TypeScript 7 with ESLint, install it under another name (`"typescript-7": "npm:typescript@^7.1.0"`) and set `typeAwareJSX: { typescript: 'typescript-7' }`.
- Under oxlint, put the same `settings` in its config. On Linux, TypeScript 7 needs oxlint 1.98 or later.
- The setting belongs in the linter config, not in `tasty.config.ts`.

The [plugin README](https://github.com/tenphi/tasty/tree/main/packages/eslint-plugin#readme) covers every rule, the oxlint setup, and [how prop types are resolved](https://github.com/tenphi/tasty/blob/main/packages/eslint-plugin/README.md#type-aware-jsx-props).

---

## TypeScript autocomplete

The props of a component are typed from its definition. To get autocomplete for your tokens and presets in style values, register their names:

```ts
// tasty.d.ts
import '@tastyle/react';

declare module '@tastyle/react' {
  interface TastyNamedColors {
    primary: true;
    surface: true;
    text: true;
  }
  interface TastyPresetNames {
    h1: true;
    t2: true;
  }
}
```

See [Configuration → TypeScript](configuration.md#typescript) for the other interfaces.

---

## Editor support

The [VS Code extension](https://github.com/tenphi/tasty-vscode-extension) highlights the syntax of Tasty styles and adds snippets. It is not in the marketplace: install the `.vsix` from the [latest release](https://github.com/tenphi/tasty-vscode-extension/releases/latest).

---

## Choosing a rendering mode

Use `tasty()` in React. It works in the browser, on the server and in React Server Components, without `'use client'`. Use `tastyStatic()` for another framework, or when the CSS must exist before anything renders. Both have the same style language, tokens and units.

| Approach                  | Write                                                              | CSS is made                              | Tasty in the browser                                                     | Use it for                                   |
| ------------------------- | ------------------------------------------------------------------ | ---------------------------------------- | ------------------------------------------------------------------------ | -------------------------------------------- |
| **React in the browser**  | `tasty()`; with a server, also the [SSR integration](ssr.md)       | As React renders, or first on the server | Yes                                                                      | Interactive apps, Astro islands              |
| **React on the server**   | `tasty()`, and the [SSR integration](ssr.md) of your framework     | On the server                            | No, [with a limit in Next.js](ssr.md#pages-without-tasty-in-the-browser) | Astro without islands, Server Components     |
| **Build-time extraction** | [`tastyStatic()`](tasty-static.md) from `@tastyle/compiler/static` | During the build                         | No; `mode: 'inject'` has a small CSS injector                            | Other frameworks, or CSS that must be a file |

Build-time extraction needs a plugin for Vite, Next.js or Babel, or a build script: see [Setting Up Build-Time Extraction](tasty-static-setup.md).

---

## Next steps

- **[All the documentation](README.md)**, by role and by task
- **[Methodology](methodology.md)** — How to structure Tasty components: sub-elements, `styleProps`, tokens, extension
- **[Style DSL](dsl.md)** — State maps, tokens, units, extending semantics, keyframes, @property
- **[React API](react-api.md)** — `tasty()` factory, component props, variants, sub-elements, style functions
- **[Building a Design System](design-system.md)** — Tokens, recipes, simple and compound components. [Glaze](../README.md#glaze) generates a whole palette with dark and high-contrast variants
- **[Configuration](configuration.md)** — Full `configure()` API: tokens, recipes, custom units, style handlers, TypeScript extensions
- **[Style Properties](styles.md)** — The style properties that Tasty adds to CSS
- **[Debug Utilities](debug.md)** — Inspect the generated CSS

---

## Common issues

- Tokens or aliases don't apply: import the file that calls `configure()` before any component renders. Then inspect the generated CSS with [Debug Utilities](debug.md).
- Changing a `$gap` or `$radius` token does not change `2x` or `1r`: units compile to plain values. Point the unit at the token: `units: { x: 'var(--gap)' }`.
- The linter reports a token that you defined, or accepts an unknown preset or recipe: list your names in [`tasty.config.ts`](#tell-it-about-your-design-system).
