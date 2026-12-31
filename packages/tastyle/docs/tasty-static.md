# Build-Time Extraction (`tastyStatic`)

`tastyStatic()` turns styles into CSS during the build. A plugin for Vite, Next.js or Babel replaces each call with its class names and puts the CSS in a file, so no styling runtime reaches the browser. This page is about writing those styles. To install and configure the plugin (Vite, Next.js, Babel, the build config, inject mode, the programmatic API), see [Setting Up Build-Time Extraction](tasty-static-setup.md).

---

## When to Use

- **A stylesheet must exist before anything renders**: a static site, a landing page, HTML from a CDN.
- **There is no React**: `tastyStatic()` returns class names, which plain DOM code or any template can use. For files that Babel doesn't process, there is the [programmatic API](tasty-static-setup.md#programmatic-api).
- **A package should bring its own CSS**: [inject mode](tasty-static-setup.md#inject-mode) puts it in the JavaScript, so the apps that install the package have no stylesheet to import.

If the styles depend on props, keep `tasty()`. Rendered only on the server, it can [leave the browser without Tasty](ssr.md#pages-without-tasty-in-the-browser) too. [Choosing a rendering mode](getting-started.md#choosing-a-rendering-mode) compares them.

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
import { tastyStatic } from '@tastyle/compiler/static';

export const button = tastyStatic({ padding: '2x 4x', fill: '#gray.20' });

// pages/checkout.ts
import { tastyStatic } from '@tastyle/compiler/static';

import { button as baseButton } from '../components/button';

const payButton = tastyStatic(baseButton, { fill: '#purple' });
```

The plugin follows the import, through re-exports, tsconfig `paths` and packages. [Bases from other files](tasty-static-setup.md#bases-from-other-files) lists the imports it follows, the `resolve` option for other aliases, and why a dev server can keep old styles after you edit a base. A base from a compiled package has the styles of its recipes in it, so a `recipe` of yours can't replace them.

### `tastyStatic(selector, styles)`

Generates global styles for a CSS selector. The call is removed from the bundle after transformation.

```tsx
tastyStatic('body', {
  fill: '#surface',
  color: '#text',
  preset: 't3',
});
```

The selector is a string literal with valid CSS. It can be a list (`'.uni-checkbox, uni-checkbox'`): every item gets the states and sub-elements. The lint rule [`tasty/static-valid-selector`](https://github.com/tenphi/tasty/blob/main/packages/eslint-plugin/docs/rules/static-valid-selector.md) finds a selector that browsers would drop, such as `'.card{'`.

---

## States and Recipes

State maps work as in `tasty()`. Aliases such as `@mobile` and `@dark` come from the `states` of the [build config](tasty-static-setup.md#the-build-config), and recipes from its `recipes`:

```tsx
const card = tastyStatic({
  recipe: 'card elevated',
  padding: {
    _: '4x',
    '@mobile': '2x',
  },
  display: {
    _: 'flex',
    '@mobile': 'block',
  },
});
```

For hover, focus and the other interactive states, see [Interactive States](interactive-states.md).

---

## Limitations

1. **Literals only**: write strings, numbers, booleans, `null`, and objects and arrays of those. The build fails for a variable, a function call, a spread, a computed key or a template literal with `${}`. Types such as `as const` and `satisfies Styles` are fine.
2. **No props**: there are no `styleProps`, `mods` or `styles` props. Set a state from outside with a class or attribute the styles select, or switch the component to `tasty()`.
3. **The Babel plugin must process the file**: otherwise the call has no CSS, returns the class `__TASTY_STATIC_NOT_TRANSFORMED__` and warns in development.
4. **Only calls**: the plugin replaces the calls of `tastyStatic` and removes its import, so the build fails when you store the function in a variable or pass it on. You can give it another name, `import { tastyStatic as css }`, and import it from a module of yours that has `export { tastyStatic } from '@tastyle/compiler/static'`.
5. **No order with `tasty()`**: an element can have a class of `tastyStatic()` and be a `tasty()` component. If both set the same style, the one that loads last wins, and in a lazy file that can be either. So set each style in one of them.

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

- [Setting Up Build-Time Extraction](tasty-static-setup.md): Vite, Next.js, Babel, the build config, inject mode, and the programmatic API
- [Style DSL](dsl.md): state maps, tokens, units, extending semantics (shared by runtime and static)
- [Style Properties](styles.md): what each style property accepts
- [React API](react-api.md): `tasty()` components, when styles depend on props
