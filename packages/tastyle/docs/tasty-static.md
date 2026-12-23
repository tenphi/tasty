# Build-Time Extraction (`tastyStatic`)

`tastyStatic()` turns styles into CSS during the build. The Babel plugin replaces each call with its class names and writes the CSS to a file, so no styling runtime reaches the browser. This page is about writing those styles. To install and configure the plugin (Babel, Vite, Next.js, the build config, inject mode, the programmatic API), see [Setting Up Build-Time Extraction](tasty-static-setup.md).

Server-only `tasty()` also ships no styling runtime, and keeps the full React component API; [Choosing a rendering mode](getting-started.md#choosing-a-rendering-mode) compares the two.

---

## When to Use

- **CSS that must exist before anything renders**: static sites, landing pages, and HTML served from a CDN get one stylesheet generated at build time
- **No React at runtime**: `tastyStatic` returns class names, so plain DOM code or any templating that sets `class` can use them; the [programmatic API](tasty-static-setup.md#programmatic-api) covers frameworks Babel does not process
- **Class-name objects instead of components**: extend them with `tastyStatic(base, styles)` and pass them wherever a `className` goes
- **Self-contained packages**: [inject mode](tasty-static-setup.md#inject-mode) embeds the CSS in the JavaScript, so consumers have no stylesheet to wire up

If the styles depend on props, keep `tasty()`: rendered only on the server, it also ships no styling runtime (see [Server-Side Rendering](ssr.md)).

---

## Writing Styles

```tsx
import { tastyStatic } from '@tastyle/compiler/static';

const button = tastyStatic({
  display: 'inline-flex',
  padding: '2x 4x',
  fill: '#purple',
  color: '#white',
  radius: '1r',
});

// Use in JSX
<button className={button.className}>Click me</button>;

// toString() returns the class name, for template strings and plain JS
element.className = `${button} is-active`;
```

In TSX, pass `button.className`: React types `className` as `string`, so passing the `StaticStyle` object fails type-checking even though it works at runtime.

The styles are the [Style DSL](dsl.md) that `tasty()` uses: tokens, units, state maps, sub-elements, recipes, local `@keyframes` and `@starting` states. What a build can't do is listed under [Limitations](#limitations).

### `StaticStyle`

`tastyStatic(styles)` and `tastyStatic(base, styles)` return a `StaticStyle`:

| Property     | Type           | Description                                |
| ------------ | -------------- | ------------------------------------------ |
| `className`  | `string`       | Space-separated class names for use in JSX |
| `styles`     | `Styles`       | The original (or merged) styles object     |
| `toString()` | `() => string` | Returns `className` for string coercion    |

### `tastyStatic(base, styles)`

Extends a `StaticStyle` with more styles. It merges them the way `tasty(Base, { styles })` does, sub-elements included (see [Extending vs. Replacing State Maps](dsl.md#extending-vs-replacing-state-maps)):

```tsx
const button = tastyStatic({
  display: 'inline-flex',
  padding: '2x 4x',
  radius: '1r',
  fill: '#gray.20',
  color: '#text',
  Icon: { color: '#white' },
});

const primaryButton = tastyStatic(button, {
  fill: '#purple',
  color: '#white',
  Icon: { opacity: 0.8 },
});

const dangerButton = tastyStatic(button, { fill: '#danger', color: '#white' });
```

The base can come from another file: import it and extend it like one defined in the same file.

```tsx
// components/button.ts
export const button = tastyStatic({ padding: '2x 4x', fill: '#gray.20' });

// pages/checkout.ts
import { button as baseButton } from '../components/button';

const payButton = tastyStatic(baseButton, { fill: '#purple' });
```

The plugin follows the import, through re-exports, tsconfig `paths` and packages. [Bases from other files](tasty-static-setup.md#bases-from-other-files) lists the imports it follows, the `resolve` option for other aliases, and why a dev server can keep old styles after you edit a base.

### `tastyStatic(selector, styles)`

Generates global styles for a CSS selector. The call is removed from the bundle after transformation.

```tsx
tastyStatic('body', {
  fill: '#surface',
  color: '#text',
  preset: 't3',
});
```

The selector is a string literal and valid CSS (`static-valid-selector` checks it). It can be a list (`'.uni-checkbox, uni-checkbox'`): every item gets the states and sub-elements.

---

## States and Recipes

State maps work as in `tasty()`. Aliases such as `@mobile` and `@dark` come from the `states` of the [build config](tasty-static-setup.md#the-build-config), and recipes from its `recipes`:

```tsx
const card = tastyStatic({
  recipe: 'card elevated',
  padding: {
    '': '4x',
    '@mobile': '2x',
  },
  display: {
    '': 'flex',
    '@mobile': 'block',
  },
});
```

For hover, focus and the other interactive states, see [Interactive States](interactive-states.md).

---

## Limitations

1. **Static values only**: all style values must be known at build time: strings, numbers, booleans, `null`, and objects and arrays of those. No variables, function calls, spreads, or template literals with `${}`
2. **No props**: there are no `styleProps`, `mods` or `styles` props. Set a state from outside with a class or attribute the styles select, or switch the component to `tasty()`
3. **The Babel plugin must process the file**: a call it never sees has no CSS

For a value known only at runtime, read a custom property and set it with `style`:

```tsx
const card = tastyStatic({
  padding: '4x',
  fill: '($card-bg, #white)',
});

<div
  className={card.className}
  style={
    {
      '--card-bg': isActive ? 'var(--purple-color)' : 'var(--white-color)',
    } as React.CSSProperties
  }
/>;
```

---

## Related

- [Setting Up Build-Time Extraction](tasty-static-setup.md): the Babel plugin, Vite, Next.js, the build config, inject mode, and the programmatic API
- [Style DSL](dsl.md): state maps, tokens, units, extending semantics (shared by runtime and static)
- [Style Properties](styles.md): what each style property accepts
- [React API](react-api.md): `tasty()` components, when styles depend on props
