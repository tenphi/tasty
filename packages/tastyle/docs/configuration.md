# Configuration

Tasty works without upfront configuration. Use `configure()` when your app or design system is ready to define shared tokens, state aliases, units, recipes, presets, or extension points.

Call it **before any styles are generated**: at module scope in your entry file, or in a design-system module that every component imports. Once the page has a generated style, also a global one from `useGlobalStyles()` or `injectGlobal()`, the configuration is locked: `configure()` does nothing, and warns in development. `resetConfig()` reopens it, but only for tests. `useRawCSS()`, `useKeyframes()` and the functions for other at-rules don't lock the configuration. Call them after `configure()` too: what they write before it stays on the page.

Repeated `configure()` calls merge. Each call adds to what earlier calls registered, key by key, in every registry (`states`, `units`, `functions`, `handlers`, `propHandlers`, `baseStyleProps`, `tokens`, `replaceTokens`, `recipes`, `presets`, `keyframes`, `properties`, `fontFaces`, `counterStyles`); `globalStyles` merges per selector. A later value for the same key wins.

`configure()` reaches only the copy of `@tastyle/core` it comes from. When a page loads two, a warning in development says so: check that every package that uses Tasty resolves `@tastyle/core` to the same files, for example with `npm ls @tastyle/core`. Two apps on one page that are built apart, such as a page and a widget, need one copy too, and one configuration before the first of them renders. With two copies, a page from a server lacks the tokens and global styles of the second one. The configured global styles of the one that renders later can also override the `useGlobalStyles()` of the other.

For a guided setup, see [Getting Started](getting-started.md). To package configuration as a plugin, see [Plugins](plugins.md).

```jsx
import { configure } from '@tastyle/react';

configure({
  // Design tokens: `$name` for values, `#name` for colors
  tokens: {
    '$card-padding': '4x',
    '#surface': 'rgb(255 255 255)',
  },

  // State aliases
  states: {
    '@mobile': '@media(w < 768px)',
    '@tablet': '@media(768px <= w < 1024px)',
    '@dark': '@root(schema=dark)',
  },

  // Custom units, on top of the built-in ones
  units: {
    gu: '4px', // `2gu` → `8px`
    cols: (n) => `calc(${n} * var(--col-width))`, // function-based unit
  },
});
```

---

## Options

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `nonce` | `string` | - | CSP nonce for the `<style>` elements Tasty creates. On a server, see [Server-Side Rendering](ssr.md#csp-nonce) |
| `maxRulesPerSheet` | `number` | `8192` | Maximum rules per injected stylesheet |
| `forceTextInjection` | `boolean` | `false` | Write rules as the text of a `<style>` element, not with `insertRule()`. Set it in the setup of tests that run in jsdom, which rejects many modern at-rules |
| `states` | `Record<string, string>` | - | Global state aliases for advanced state mapping. See [Style Mapping](dsl.md#style-mapping). Some names are [reserved](dsl.md#warnings-and-reserved-names) |
| `parserCacheSize` | `number` | `1000` | Parser LRU cache size |
| `units` | `Record<string, string \| UnitHandler>` | Built-in | Custom units (merged with built-in). See [built-in units](dsl.md#built-in-units) |
| `functions` | `Record<string, FunctionDefinition \| Function>` | - | Custom functions (merged). Bare keys → parse functions; `$$name` keys → declarative CSS `@function` definitions |
| `handlers` | `Record<string, StyleHandlerDefinition>` | Built-in | Custom style handlers (replace built-in). See [Plugins → Custom style handlers](plugins.md#custom-style-handlers) |
| `propHandlers` | `Record<string, PropHandlerDefinition>` | - | Props middleware for every component — props in, props out. See [Plugins → Props middleware](plugins.md#props-middleware) |
| `baseStyleProps` | `readonly string[]` | - | Style names exposed as props on **every** component. See [Plugins → Base style props](plugins.md#base-style-props) |
| `tokens` | `Record<string, value \| stateMap>` | - | Design tokens injected as `:root` CSS custom properties |
| `replaceTokens` | `Record<string, string \| number \| boolean>` | `{ '#clear': 'transparent' }` | Parse-time token substitution (inline replacement). `boolean` is allowed for `#` color tokens |
| `keyframes` | `Record<string, KeyframesSteps>` | - | Global keyframes for animations. See [Keyframes](dsl.md#keyframes) |
| `properties` | `Record<string, PropertyDefinition>` | - | `@property` definitions for the whole app. They win over definitions in styles. See [Auto Property Types](#auto-property-types) |
| `fontFaces` | `Record<string, FontFaceInput>` | - | Global @font-face definitions |
| `counterStyles` | `Record<string, CounterStyleDescriptors>` | - | Global @counter-style definitions |
| `polyfills` | `{ functions?: boolean }` | `{}` | Opt-in polyfills for not-yet-baseline features. `functions: true` inlines `@function` calls into plain CSS at parse time |
| `autoPropertyTypes` | `boolean` | `true` | Auto-infer and register `@property` types from values |
| `recipes` | `Record<string, RecipeStyles>` | - | Predefined style recipes (named style bundles) |
| `presets` | `Record<string, TypographyPreset>` | - | Typography presets — shorthand for `generateTypographyTokens()` |
| `globalStyles` | `Record<string, Styles>` | - | Global Tasty styles keyed by CSS selector |
| `plugins` | `TastyPlugin[]` | - | Plugins that bundle `functions`, `units`, `states`, `handlers`, `propHandlers`, `baseStyleProps`, `tokens`, `replaceTokens`, `recipes`, `presets`, `globalStyles`, `properties`, `keyframes`, `fontFaces`, and `counterStyles` (processed in order; later override earlier, and direct config wins over all). See [Plugins](plugins.md) |
| `gc` | `GCConfig` | - | Turns on automatic collection of unused styles: `{ touchInterval?, capacity?, grace? }` (defaults `1000`, `1000`, `10000` ms). Without it nothing is collected automatically; call `gc()` yourself |
| `batchInjection` | `boolean \| 'always'` | `false` | Defer stylesheet writes and apply them in one batch. See [Batched injection](#batched-injection) |
| `namePrefix` | `string` | `'t'` (`tasty`) / `'ts'` (build-time) | Prefix of the names that Tasty generates (classes, and keyframes and counter styles without a name of their own). Must match `^[a-zA-Z_][a-zA-Z0-9_-]{0,31}$`. See [Name prefix](#name-prefix). |

---

## Batched Injection

By default, each component writes its rules with `insertRule()` while React renders. When other components read the layout in the same pass, such as popovers, autosizing inputs and virtualized lists, the browser recalculates styles after every write. `batchInjection` queues the writes and applies them together, so it recalculates once.

```tsx
import { configure, TastyBatchProvider } from '@tastyle/react';

configure({ batchInjection: true });

createRoot(el).render(
  <TastyBatchProvider>
    <App />
  </TastyBatchProvider>,
);
```

### Why the provider is required

`TastyBatchProvider` opens a _batch window_ when it renders, and writes the queue in `useInsertionEffect`, which React runs before every layout effect. So a `useLayoutEffect` always measures styled elements:

```
provider renders          -> window OPEN
  children render         -> injections queued
provider insertionEffect  -> FLUSH, window CLOSED
layout effects run        -> rules are in the sheet
```

With `batchInjection: true`, rules are queued only inside such a window. Everywhere else they are written at once, as without batching: in an update that doesn't render the provider again, in a layout effect, in an event handler and in an async callback. So mount the provider as high in the tree as you can, above every `<Suspense>` and error boundary. A boundary above the provider can show its fallback in place of it. Then the rules of that update are written in a microtask, before the browser paints, and its layout effects can measure unstyled elements.

### Modes

| Value | Behavior |
| --- | --- |
| `false` (default) | Each component writes its rules at once. |
| `true` | Batches inside a provider's window only. Without a provider nothing is batched, and a warning in development says so. |
| `'always'` | Batches every injection. Outside a window, the queue is written in a microtask, before the browser paints. Drawback: a `useLayoutEffect` that measures a new element can read its unstyled size. |

### Ordering

Component rules, global rules, raw CSS and at-rules share one queue, which is written in order. So the CSS is the same with and without batching.

### Client rendering, server rendering, and build-time extraction

- **Server rendering:** `batchInjection` and the provider change nothing on a server, so shared code can set them without a check of the environment.
- **Hydration:** a class that the server rendered writes nothing in the browser. Batching helps with what the server did not render: client-only routes, popovers and modals that open later, and styles that change.
- **Astro islands:** every island is its own React root, so each needs its own provider. `'always'` needs none, with the drawback above.
- **`tastyStatic()`:** its CSS doesn't go through the injector, so batching doesn't change it.

### `flushStyles()`

Applies every pending write at once. `getCSSText()`, `getCSSTextForNode()`, `getRawCSSText()`, `isPropertyDefined()`, `cleanup()`, `gc()` and `destroy()` call it for you. With `'always'`, call it yourself before you measure:

```tsx
import { flushStyles } from '@tastyle/react';

useLayoutEffect(() => {
  flushStyles();
  const { width } = ref.current.getBoundingClientRect();
}, []);
```

`hasPendingStyleWrites()` reports whether anything is queued. In tests,
`resetConfig()` drops the queue without applying it.

---

## Name Prefix

The name of every class starts with a prefix. So do the names that Tasty makes for keyframes and counter styles that have none, as in `useKeyframes(steps)`. The default is `'t'` in the browser and on a server, and `'ts'` in the CSS that `tastyStatic()` extracts, so their classes never collide on one page.

```jsx
configure({
  namePrefix: 'mb',
});
```

The prefix is prepended verbatim to the hash, so include any separator inside the prefix string itself:

| Setting                     | Class         | Keyframe        | Counter-style   |
| --------------------------- | ------------- | --------------- | --------------- |
| `'t'` (`tasty` default)     | `t1a2b3`      | `tkf1a2b3`      | `tcs1a2b3`      |
| `'ts'` (build-time default) | `ts1a2b3`     | `tskf1a2b3`     | `tscs1a2b3`     |
| `'mb'`                      | `mb1a2b3`     | `mbkf1a2b3`     | `mbcs1a2b3`     |
| `'myapp-'`                  | `myapp-1a2b3` | `myapp-kf1a2b3` | `myapp-cs1a2b3` |

### Rules

- Must match `^[a-zA-Z_][a-zA-Z0-9_-]{0,31}$`. Examples that pass: `'t'`, `'ts'`, `'app'`, `'myapp-'`, `'_foo'`. Examples that fail: `''`, `'1foo'`, `'my app'`.
- `configure()` throws when the prefix is invalid.

### Coexistence with build-time extraction

When a page uses both `tasty()` and `tastyStatic()`, their prefixes **must differ**. The defaults do. If you change one, change the other:

```jsx
// The app's setup
configure({ namePrefix: 'mb' });

// tasty-zero.config.ts, for tastyStatic()
export default { namePrefix: 'mbs' };
```

---

## Design Tokens

Design tokens define CSS custom properties on `:root`. They are injected when the first style is rendered. Values can use the whole style language, such as units and colors.

Tokens support state maps for responsive or theme-aware values:

```jsx
configure({
  tokens: {
    '$sidebar-width': '280px',
    '#primary': {
      _: '#purple',
      '@dark': '#light-purple',
    },
    '$font-size': {
      _: '14px',
      '@mobile': '12px',
    },
  },
});
```

- `$name` keys become `--name` CSS custom properties, and `#name` keys become `--name-color`. Names keep their case; see [Custom Property](dsl.md#custom-property).
- Tokens do not change units: `2x` stays `16px` whatever `$gap` is. To drive a unit from a token, see [Built-in Units](dsl.md#built-in-units).

Tokens are emitted by the client injector, by the SSR collector (`TastyRegistry`, `tastyIntegration()`, `runWithCollector()`), by the `withTastyNext()` shared stylesheet, and by the Babel plugin. The inline React Server Component path without a collector does not emit them — see [Server-Side Rendering](ssr.md).

---

## Replace Tokens (Parse-Time Substitution)

`replaceTokens` defines `$name` value aliases and `#name` color aliases. The parser substitutes them inline, so they are baked into the generated CSS instead of being read from custom properties at runtime:

```jsx
configure({
  replaceTokens: {
    '$card-padding': '4x',
    '#accent': '#purple',
  },
});
```

`#clear` is built in, as `transparent`. An entry of your own for `#clear` replaces it.

How substitution works and how opacity suffixes apply: [Replace Tokens](dsl.md#replace-tokens) and [`#clear` is transparent](dsl.md#clear-is-transparent) in the Style DSL reference.

---

## Font Face

`fontFaces` registers fonts for the whole app, so every component can reference them by family name. Keys are family names; values are descriptor objects, or arrays of them for several weights or styles. The rules are injected with the first style.

```ts
configure({
  fontFaces: {
    'Brand Sans': {
      src: 'url("/fonts/brand-sans.woff2") format("woff2")',
      fontDisplay: 'swap',
    },
  },
});
```

Then any component can use `font: '"Brand Sans", sans-serif'`.

See [Font Face (`@font-face`)](dsl.md#font-face-font-face) for arrays of weights, inline usage inside component styles, and the supported descriptors.

---

## Counter Style

`counterStyles` defines custom list-marker algorithms for the whole app. Keys are counter-style names; values are descriptor objects. The rules are injected with the first style. If a component defines a counter style with the same name, that one applies on the whole page.

```ts
configure({
  counterStyles: {
    thumbs: { system: 'cyclic', symbols: '"👍"', suffix: '" "' },
  },
});
```

Components can then reference `listStyleType: 'thumbs'` directly.

See [Counter Style (`@counter-style`)](dsl.md#counter-style-counter-style) for inline usage inside component styles and the supported descriptors.

---

## Functions

`functions` holds two kinds of functions:

- **Parse functions:** a **bare key** with a **function** `(groups) => string`. JavaScript computes the CSS while Tasty parses the value, for example to convert a color. Call it as `name(...)`.
- **CSS functions:** a **`$$name` key** with an **object**, the definition of a native [`@function`](https://developer.mozilla.org/en-US/docs/Web/CSS/@function) rule. Call it as `$$name(...)`.

```ts
configure({
  functions: {
    // Parse function — bare key, function value
    double: (groups) => `calc(2 * ${groups[0]?.output ?? '0'})`,

    // CSS @function — `$$` key, object value
    $$negative: { args: ['$value'], result: '(-1 * $value)' },
  },
});
```

Then styles can use them: `padding: 'double(2x)'`, `margin: '$$negative(10px) top'`.

An object under a bare key and a function under a `$$` key are ignored, with a warning in development.

See [Functions (`@function`)](dsl.md#functions-function) for the descriptor shape (typed parameters, return type, local variables), token conventions, inline usage inside component styles, and browser support; see [Polyfills](#polyfills) to inline the calls for browsers without `@function`.

### Custom color functions

A parse function that returns a color (`rgb`, `hsl`, `#…`, `oklch`, …) works everywhere a color does: in styles, in `parseColor()` and with the opacity suffix of a token (`#brand.5`), which calls the function with a `/ alpha` part. The built-in `okhsl` and `okhst` are such functions.

```ts
import { configure, type TastyPluginFactory } from '@tastyle/react';

const myColorPlugin: TastyPluginFactory = () => ({
  name: 'mycolor',
  functions: {
    mycolor: (groups) => {
      // `mycolor(255 0 0 / .5)` and `#brand.5` both arrive as two parts
      const [main, alpha] = groups[0].parts;
      const [r, g, b] = main.all;
      return alpha?.all.length
        ? `rgb(${r} ${g} ${b} / ${alpha.output})`
        : `rgb(${r} ${g} ${b})`;
    },
  },
});

configure({ plugins: [myColorPlugin()] });

// `mycolor(...)` is a color in every context:
//   fill: 'mycolor(255 0 0)'
//   fill: '#brand.5'   (with replaceTokens: { '#brand': 'mycolor(255 0 0)' })
```

For a color space with a hue and two percentages, such as HSL, `createColorFunc(name, convert, label?)` creates the function: it parses the values and the opacity, clamps them and caches the result. `convert` returns sRGB `[r, g, b]` from 0 to 1. `label`, such as `'H S L'`, names the values in warnings.

---

## Polyfills

Chromium supports `@function` since version 139. For browsers without it, turn on the **functions polyfill**: it replaces every `$$name(...)` call with plain CSS and writes no `@function` rule:

```ts
configure({
  polyfills: {
    functions: true, // default: false
  },
  functions: {
    $$negative: { args: ['$value'], result: '(-1 * $value)' },
  },
});

// `margin: '$$negative(10px) top'` renders `margin: calc(-1 * 10px) 0 0 0`
```

It works in the browser, on a server and in `tastyStatic()`. Its limits:

- Calls are always replaced, also in browsers that support `@function`.
- Types of parameters and `returns` have no effect.
- A component uses the functions of its own `'@function'`. Any other function that it calls, such as one from `useFunction()`, needs a name of its own in the app: with two definitions, it isn't defined which one applies.
- A function that calls itself, also through another one, is not replaced.

---

## Recipes

Recipes are predefined, named style bundles. Define them globally via `configure()`:

```jsx
configure({
  recipes: {
    card: {
      padding: '4x',
      fill: '#surface',
      radius: '1r',
      border: true,
    },
    elevated: {
      shadow: '2x 2x 4x #shadow',
    },
  },
});
```

Recipe values are flat tasty styles (no sub-element keys). They may contain base styles, tokens, local states, `@keyframes`, and `@property`.

**A recipe can't use another recipe.** A `recipe` key inside a recipe is ignored, with a warning in development. Combine the names where you apply them: `styles: { recipe: 'card elevated', padding: '6x' }`.

For how to apply, compose, and override recipes in components, see [Recipes](dsl.md#recipes) in the Style DSL reference.

---

## Typography Presets

`presets` defines the typography presets that the `preset` style uses:

```jsx
configure({
  presets: {
    h1: { fontSize: '32px', lineHeight: '1.2', fontWeight: '700' },
    t2: { fontSize: '16px', lineHeight: '1.5', fontWeight: '400' },
  },
});
```

Each preset generates `$name-font-size`, `$name-line-height`, `$name-letter-spacing`, `$name-font-weight`, and optional `$name-bold-font-weight`, `$name-icon-size`, `$name-text-transform`, `$name-font-family`, `$name-font-style` tokens. Preset values can be state maps.

An explicit token wins: with `$t2-font-weight` also in `tokens`, that value applies. `generateTypographyTokens(presets)` returns the same tokens as an object, for code that needs them outside `configure()`.

Which fields a preset needs, the `default` preset the others fall back to, and the names a preset can't take: [Typography → Define presets](typography.md#2-define-presets).

---

## Global Styles

`globalStyles` applies Tasty styles to any CSS selector:

```jsx
configure({
  globalStyles: {
    body: {
      fill: '#surface',
      color: '#text',
      preset: 't2',
      margin: 0,
      font: 'system-ui, sans-serif',
    },
    html: {
      overflow: 'hidden',
    },
  },
});
```

A key can be a selector list, such as `'.card, my-card'`. A value takes everything that `styles` does, except `recipe`: tokens, state maps, `@keyframes`, `@property` and the other at-rules, and nested selectors, such as `App: { $: '> .app', fill: '#surface' }`. Global styles are injected with the `:root` tokens, in the browser, on a server and by the Babel plugin.

The class of a component weighs as much as two classes. So the styles of a component win over a rule with one class, and a rule with three wins over them. Don't write one with two, such as `.card .title`, for an element that is a component too: the order of the `<style>` tags decides then, and it differs between pages.

`useGlobalStyles(selector, styles)` does the same from a component: [React API](react-api.md#useglobalstyles).

---

## Auto Property Types

With `autoPropertyTypes` on (the default), a custom property assigned a concrete value gets its type inferred and a `@property` rule registered, so it can transition and animate. What is inferred, and when to declare a property yourself: [Properties (`@property`)](dsl.md#properties-property).

`properties` registers `@property` rules for the whole app, with the same keys and definitions as the `@property` key in styles:

```jsx
configure({
  properties: {
    '$scale': { syntax: '<number>', inherits: false, initialValue: 1 },
  },
});
```

They win over a definition of the same property in a style or in `useProperty()`. In development, a warning names a property that has another definition there.

To disable auto-inference entirely (only explicit `@property` will be used):

```jsx
configure({ autoPropertyTypes: false });
```

---

## Custom Style Handlers

`handlers` adds style properties or replaces built-in ones: a handler turns the style properties it declares into CSS declarations. The definition forms, the return shape, the built-in styles that share a handler, and chunk membership are in [Plugins → Custom style handlers](plugins.md#custom-style-handlers).

---

## Props Middleware

`propHandlers` are middleware over every component's props — props in, props out — for props whose value isn't a style value. The trigger, the order, the rules and the limits are in [Plugins → Props middleware](plugins.md#props-middleware).

---

## Base Style Props

`baseStyleProps` exposes style properties as props on **every** `tasty()` component, on top of the built-in base styles (`display`, `font`, `preset`, `hide`, `whiteSpace`, `opacity`, `transition`):

```jsx
configure({ baseStyleProps: ['radius', 'shadow'] });
```

Which names are accepted, and what each one costs: [Plugins → Base style props](plugins.md#base-style-props).

---

## Inspecting the Configuration

`inspectConfig()` returns the configuration in effect: every `configure()` call so far, merged the way the engine uses it, with Tasty's built-ins and what plugins and presets add. Tools use it to list an app's real tokens, recipes and states; the `tasty:config` harness tool is built on it.

```ts
import { inspectConfig } from '@tastyle/react';

const { tokens, presets, recipes, states, customUnits } = inspectConfig();
```

It returns copies and does not lock the configuration. The `TastyConfigInspection` it returns has `tokens` (with the ones presets generate), `presets` (names), `replaceTokens`, `recipes`, `states`, `units` (built-in ones included) and `customUnits`, `functions` (parse-function names, and the `--name` of each CSS function that Tasty [polyfills](#polyfills)), `cssFunctions` (CSS `@function` definitions), `keyframes`, `properties` (built-in ones included), `fontFaces`, `counterStyles`, `globalStyles`, `baseStyleProps`, and `namePrefix`. Style handlers and prop handlers are not in it.

## TypeScript

Component props are typed from the `tasty()` definition with no setup. Module augmentation adds the names your design system defines and the extensions your plugins add.

### Component props

| In `tasty({ … })` | Adds the props |
| --- | --- |
| `styleProps: ['gap', 'padding'] as const` | `gap`, `padding`, each typed like the style: a value or a state map |
| `modProps: { isLoading: Boolean, size: ['sm', 'md', 'lg'] as const }` | `isLoading?: boolean`, `size?: 'sm' \| 'md' \| 'lg'` (`String` gives `string`, `Number` gives `number`) |
| `modProps: ['isLoading'] as const` | `isLoading?: ModValue` |
| `tokenProps: ['progress', 'accentColor'] as const` | `progress?: TokenValue`, `accentColor?: TokenValue` |
| `variants: { default: {…}, danger: {…} }` | `variant?: 'default' \| 'danger'` |
| `elements: { Title: 'h3' }` | `Card.Title`, with the `h3` props plus `qa`, `qaVal`, `mods`, `tokens`, `theme`, `isDisabled`, `isHidden`, `isChecked`, and a `ref` typed as `HTMLHeadingElement`; no `styles` |
| `as: SomeComponent` | `SomeComponent`'s own props, required ones still required |

In the options of `tasty()`, these arrays also work without `as const`. An array in a variable needs it, because TypeScript knows no names in a `string[]`: the component then takes any other prop too.

`tasty(Base, { … })` keeps `Base`'s prop types and sub-elements, and adds the props and sub-elements its own options above declare. Its `variant` accepts both its own variant names and `Base`'s. See [Extend an existing component](react-api.md#extend-an-existing-component).

### Registering your names and extensions

```ts
// tasty.d.ts — keep the import: it makes this file a module, so the block
// below extends '@tastyle/react' instead of replacing it.
import '@tastyle/react';

declare module '@tastyle/react' {
  interface TastyNamedColors {
    surface: true;
    text: true;
    primary: true;
  }
  interface TastyPresetNames {
    h1: true;
    t2: true;
  }
  interface TastyThemeNames {
    danger: true;
    success: true;
  }
  interface StylesInterface {
    stripe?: string;
  }
  interface TastyCustomProps {
    glaze: 'soft' | 'strong' | { tone: string; intensity?: number };
  }
  interface TastyBaseStylePropNames {
    radius: true;
    stripe: true;
  }
}
```

| Interface                 | Register                                                             | What it types                                                            |
| ------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `TastyNamedColors`        | Color token names from `tokens` and `replaceTokens`, without the `#` | Suggestions for `#name` and `#name.50` in `fill`, `color`, and `svgFill` |
| `TastyPresetNames`        | `presets` names                                                      | The `preset` style and prop                                              |
| `TastyThemeNames`         | Theme names                                                          | The `theme` prop (rendered as `data-theme`)                              |
| `StylesInterface`         | Style properties added with `handlers`                               | Their value type in `styles`, `styleProps`, and base style props         |
| `TastyCustomProps`        | Props added with `propHandlers`                                      | An optional prop on every `tasty()` component (not on sub-elements)      |
| `TastyBaseStylePropNames` | Names passed to `baseStyleProps`                                     | A prop on every component, typed like the style it names                 |

- The first three add autocomplete, not checking: any other string still type-checks (`preset: 'h9'` compiles). The ESLint plugin is what reports unknown names.
- In `StylesInterface`, declare the plain value type (`stripe?: string`). Tasty adds state-map support itself, as it does for built-in styles.
- A custom style name in `styles` type-checks without augmentation, but `styleProps` and `TastyBaseStylePropNames` accept only names in `StylesInterface`. A base style prop name missing from it adds no prop.
- `TastyCustomProps` types the component prop, not the handler. A prop handler receives `Record<string, unknown>`, so cast inside it (`rest.styles as Styles`).
- State keys, `$` value tokens, units, and recipe names have no TypeScript types. The ESLint plugin checks them against `tasty.config.ts`.

### `tasty.config.ts`

TypeScript augmentation does not reach the linter or the editor. [`@tastyle/eslint-plugin`](https://github.com/tenphi/tasty/tree/main/packages/eslint-plugin#readme) and the Tasty VS Code extension read a `tasty.config.ts` (or `.js`, `.mjs`, `.json`) next to your `package.json` instead. It only lists names: it is not passed to `configure()`, and it is unrelated to the `configFile` of the plugins for `tastyStatic()` (such as `tasty-zero.config.ts`).

```ts
// tasty.config.ts
import type { TastyExtensionConfig } from '@tastyle/react';
import type { TastyValidationConfig } from '@tastyle/eslint-plugin';

export default {
  tokens: ['#surface', '#text', '#primary', '$sidebar-width'],
  units: ['cols'],
  states: ['@mobile', '@dark'],
  presets: ['h1', 't2'],
  recipes: ['card', 'elevated'],
  styles: ['stripe'],
  importSources: ['@my-org/ui'],
  presetDescriptions: { h1: 'Heading 1 (32px, bold)' },
} satisfies TastyExtensionConfig & TastyValidationConfig;
```

`TastyExtensionConfig` from `@tastyle/react` types the fields the VS Code extension reads: `extends`, `tokens`, `units`, `functions`, `states`, `presets`, `styles`, `presetDescriptions`, and `stateDescriptions`, plus `setup` (below). It has no `recipes`, `importSources`, `ownedSources`, or `styleFunctions`, so annotating the file with it alone rejects those ESLint fields; intersect it with the plugin's `TastyValidationConfig`, as above. [Project Configuration](https://github.com/tenphi/tasty/blob/main/packages/eslint-plugin/README.md#project-configuration) in the plugin's README says which lists are checked when they are empty, and how to turn a check off.

Keep it in step with `configure()`: token names with their `#` or `$`, custom units, parse-function names, state aliases, presets, recipes, and custom style names.

#### `setup`: the module that calls `configure()`

The `tastyle` commands (`config`, `styles` and `config-sync`, which the harness tools for AI agents `tasty:config`, `tasty:styles` and `tasty:config-sync` run; see [AI coding agents](../README.md#ai-coding-agents)) import the app's setup to see its real config. Name the module in `setup`, and they find it without `--setup`:

```ts
// tasty.config.ts
export default {
  setup: './src/tasty-setup.ts',
  tokens: ['#surface', '#text', '#primary'],
} satisfies TastyExtensionConfig & TastyValidationConfig;
```

- A path that starts with `.` resolves from the file that declares it, also through `extends`; anything else is a path inside a package, such as `@acme/ui/tasty-setup`. A list names several modules.
- A package with no `tasty.config` of its own takes `setup` from the nearest one above it, up to the repository root, such as a monorepo's root config.
- The module either calls `configure()` when imported or default-exports a `configure()` object, such as a `tasty-zero.config.ts`. The tools import it in Node, so keep it free of CSS imports and browser globals.
- The tools need no React. Where it is not installed, as with `@tastyle/compiler` alone, install `@tastyle/core` and import `configure()` from it: `@tastyle/react` loads React.
- The tools load it the way they load `tasty.config.ts`: with `jiti` when the project has it (`@tastyle/eslint-plugin` depends on it), so it can have JSX and import local files without extensions, as bundlers allow. Path aliases from `tsconfig.json` or the bundler config are not resolved. Without `jiti`, Node's own `import()` loads it: relative imports then need full extensions, and a TypeScript module needs Node 22.18 or later.

`tastyle config-sync` checks that the lists lint reads match what `configure()` defines. It reads the files the ESLint plugin reads: every `tasty.config.*` from the folder up to the package root, following `extends`, over the one `@tastyle/core` ships with its built-in names. Like lint, it checks `tokens`, `units` and `functions` even when the files leave them out, and skips `states`, `presets` and `recipes` when they are empty. It exits with 1 when `configure()` defines a name the files do not list, which lint would flag in valid styles, or when they list a name nothing defines, so CI can run it, and with 2 when it cannot compare:

```bash
npx tastyle config-sync
```

The command comes from the [`tastyle`](getting-started.md#install) package. An agent runs the same check as `npx -y @harnesspm/cli run tasty:config-sync`.

See [Style DSL](dsl.md) for state maps, tokens, units, and extending semantics, and [React API](react-api.md) for `tasty()`, style functions, and component props.
