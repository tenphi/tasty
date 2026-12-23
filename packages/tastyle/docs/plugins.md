# Plugins & Extension Points

How to extend Tasty: new value syntax, new units, new states, new style properties, new component props, and how to package any of it as a plugin.

- [What a plugin is](#what-a-plugin-is)
- [Choosing an extension point](#choosing-an-extension-point)
- [Custom style handlers](#custom-style-handlers)
- [Props middleware](#props-middleware)
- [Base style props](#base-style-props)
- [Typing your extension](#typing-your-extension)
- [Worked example: a `glaze` plugin](#worked-example-a-glaze-plugin)
- [Rendering modes and caveats](#rendering-modes-and-caveats)
- [Testing a plugin](#testing-a-plugin)

---

## What a plugin is

A plugin is a plain object with a `name` and any subset of the `configure()` options it is allowed to supply. There is no lifecycle and no init hook — a plugin is just pre-packaged configuration.

```ts
import { configure } from '@tastyle/react';
import type { TastyPluginFactory } from '@tastyle/react';

const spacingPlugin: TastyPluginFactory = () => ({
  name: 'spacing',
  units: { gu: (n) => `calc(${n} * var(--grid-unit))` },
  tokens: { '$grid-unit': '4px' },
});

configure({ plugins: [spacingPlugin()] });
```

`TastyPluginFactory<TOptions>` types a factory that takes options; with no type argument it types a zero-argument factory.

**Ordering.** Plugins are applied in array order and merged key by key, so a later plugin overrides an earlier one for the same key. Options passed directly to `configure()` are applied last and win over every plugin.

A plugin follows the rules of [`configure()`](configuration.md) itself: it must be registered before the first render, after which the configuration is locked, and what it registers merges key by key with every other call.

---

## Choosing an extension point

| You want to add                             | Use                        | Runs                         | Build-time extraction   |
| ------------------------------------------- | -------------------------- | ---------------------------- | ----------------------- |
| New value syntax — `okhsl(…)`, `double(2x)` | `functions` (bare key)     | parse time, per value        | ✅                      |
| A reusable CSS `@function`                  | `functions` (`$$name` key) | injected once, globally      | ✅                      |
| A new unit — `2gu`                          | `units`                    | parse time, per value        | ✅                      |
| A new state alias — `@mobile`               | `states`                   | state-key parse              | ✅                      |
| A style property → **CSS declarations**     | `handlers`                 | pipeline, per state snapshot | ✅                      |
| A style property on every component         | `baseStyleProps`           | prop harvest                 | ✅ (styles only)        |
| A **component prop** → anything             | `propHandlers`             | render, per component        | ❌ (no props to run on) |
| A named bundle of styles                    | `recipes`                  | before chunking              | ✅                      |
| Typography scale tokens                     | `presets`                  | inject time                  | ✅                      |
| `:root` variables                           | `tokens`, `replaceTokens`  | inject time                  | ✅                      |
| Global selector styles                      | `globalStyles`             | inject time                  | ✅                      |

Two distinctions do most of the work:

- **`handlers` vs `propHandlers`.** A handler turns a _style property_ into CSS declarations and knows nothing about components. A prop handler turns a _component prop_ into other props — including `styles`, which then flow through the normal handlers. Reach for `propHandlers` when the input isn't a style value (an options object, a domain concept) or when it should affect more than styles.
- **`recipes` vs `propHandlers`.** A recipe is a static named bundle. A prop handler computes its styles from a value.

---

## Custom style handlers

`configure({ handlers })` adds a style property, or replaces a built-in one. A handler receives the style properties it declared and returns CSS declarations. Handlers must be pure and synchronous: they are called once per state combination and the results are cached.

Values arrive **state-resolved but unparsed** — the raw authored DSL string (`'2x'`, `'#purple.5'`, `true`, `4`). Call the exported `parseStyle()` / `parseColor()` yourself; nothing parses them for you.

A handler definition can take these forms:

| Form          | Syntax                                          | Description                                                              |
| ------------- | ----------------------------------------------- | ------------------------------------------------------------------------ |
| Handler       | `defineHandler(names, handler, { reads })`      | Handles and reads the names it declares, with their types inferred       |
| Function only | `handler`                                       | Handles its key name; receives only that property                        |
| Single dep    | `['styleName', handler]`                        | Handles the specified style property                                     |
| Multi dep     | `[['dep1', 'dep2', ...], handler]`              | Handles all of the listed properties; runs when any of them is present   |
| With reads    | `[['dep1', ...], handler, { reads: ['dep3'] }]` | Also receives `dep3`, and runs when it is present, but doesn't handle it |

A handler **handles** the styles it lists: each style name has one handler that handles it, so registering one replaces the handler that handled that name before (see [Replacing a built-in handler](#replacing-a-built-in-handler)). A handler **reads** a style when its output depends on a style another handler handles, the way the built-in `gap` reads `display` to choose between `gap` and child margins. List those in `reads`: the handler receives them and runs when they change, and the handler of that style keeps it. A read style that no handler handles, such as a plain CSS property like `opacity`, keeps rendering as that CSS property.

Use `defineHandler` for a handler with more than one name: the types of both lists are inferred, so a typo in the destructure is a type error instead of a silent `undefined`. It returns the handler itself, with its names on it as `handles` and `reads`. Built-in handlers, exported as `styleHandlers`, have the same two lists.

```jsx
import {
  configure,
  defineHandler,
  parseColor,
  parseStyle,
} from '@tastyle/react';

configure({
  handlers: {
    // Function only — new single-prop handler
    elevation: ({ elevation }) => {
      const level = parseInt(elevation) || 1;
      return {
        'box-shadow': `0 ${level * 2}px ${level * 4}px rgba(0,0,0,0.1)`,
        'z-index': String(level * 100),
      };
    },

    // Multi dep — triggered by either name, receives both
    stripe: defineHandler(
      ['stripe', 'stripeColor'],
      ({ stripe, stripeColor }) => {
        if (!stripe) return;
        const width = parseStyle(String(stripe)).output;
        const color = stripeColor
          ? parseColor(String(stripeColor)).color
          : 'currentcolor';
        return { 'border-left': `${width} solid ${color}` };
      },
    ),

    // Reads `display` without handling it: the built-in display handler
    // still renders `display`.
    stack: defineHandler(
      ['stack'],
      ({ stack, display }) =>
        stack && display === 'grid'
          ? { 'grid-template-rows': String(stack) }
          : undefined,
      { reads: ['display'] },
    ),
  },
});
```

### Return shape

A handler returns a `CSSMap`, an array of them, or nothing:

- Keys are **kebab-case** CSS property names (`'background-color'`, not `backgroundColor`) or `--custom-property` names. A camelCase key warns in development and is emitted verbatim, which the browser ignores.
- Values are stringified, so numbers are fine (`{ '-webkit-line-clamp': 3 }`).
- An array value emits one declaration per entry, in order, so the browser keeps the last one it supports: `{ width: ['-webkit-fill-available', '-moz-available', 'stretch'] }` emits three `width` declarations.
- The reserved `$` key is a **selector suffix**: `{ $: '& > *:not(:last-child)', 'margin-right': gap }` applies the declarations to a nested selector. It accepts an array to fan out over several.
- Return an array of maps to emit several declaration sets, each with its own `$`:

```ts
// in configure({ handlers: { … } })
ribbon: defineHandler(['ribbon'], ({ ribbon }) => {
  if (!ribbon) return;

  const { values } = parseStyle(String(ribbon)).groups[0];

  return [
    { position: 'relative' },
    {
      $: '&::before',
      content: '""',
      position: 'absolute',
      inset: '0 auto 0 0',
      width: values[0],
      background: 'var(--purple-color)',
    },
  ];
}),
```

### Replacing a built-in handler

Most built-in handlers handle several style names. Registering a handler for one of them replaces the built-in for **all** the names it handled. The names the new handler doesn't handle are left with no handler: they emit no CSS of their own (handlers that read them still use them), and a development-mode warning names them. They never fall back to a plain CSS alias, which would turn `hide: true` into a `hide: true` declaration.

The shared groups worth knowing:

| Registering a handler for | Also replaces the built-in for                                                                                                                                                        |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `fill`                    | `backgroundColor`, `image`, `backgroundImage`, `backgroundPosition`, `backgroundSize`, `backgroundRepeat`, `backgroundAttachment`, `backgroundOrigin`, `backgroundClip`, `background` |
| `display`                 | `hide`, `whiteSpace`, `textOverflow`                                                                                                                                                  |
| `preset`                  | `font`, `fontFamily`, `fontSize`, `fontWeight`, `fontStyle`, `lineHeight`, `letterSpacing`, `textTransform`                                                                           |
| `padding` / `margin`      | their `Top`/`Right`/`Bottom`/`Left` longhands (`paddingTop`, `marginLeft`, …)                                                                                                         |
| `inset`                   | `top`, `right`, `bottom`, `left`                                                                                                                                                      |
| `gap`                     | `rowGap`, `columnGap`                                                                                                                                                                 |
| `width` / `height`        | `minWidth`/`maxWidth`, `minHeight`/`maxHeight`                                                                                                                                        |

Handlers that only read a style keep running when it is replaced: `flow` and `gap` read `display`, `gap` also reads `flow`, `overflow` reads `textOverflow` (truncation sets `overflow: hidden`) and `scrollbar` (`always` sets `overflow: scroll`), and `scrollbar` reads `overflow` and `textOverflow` to decide on the gutter. So a replacement of `textOverflow` should not write `overflow` itself: the `overflow` handler still writes it. A replacement of `overflow` takes over all of that and reads `textOverflow` and `scrollbar` itself if it should keep it.

Registering several handlers in one `configure()` call settles them together: a handler later in the call can handle a name an earlier one left without a handler, and the warning names only what is left.

Either take over the whole group and delegate the rest to the built-in handler, or pick a name that isn't shared:

```jsx
import { configure, defineHandler, styleHandlers } from '@tastyle/react';

configure({
  handlers: {
    // `handles` lists every style the built-in handles. Pass them all
    // through, or the ones you leave out stop working.
    fill: defineHandler(styleHandlers.fill.handles, (props) => {
      if (
        typeof props.fill === 'string' &&
        props.fill.startsWith('gradient:')
      ) {
        return { background: props.fill.slice(9) };
      }
      return styleHandlers.fill(props);
    }),
  },
});
```

If the built-in handler also reads styles, pass those on too: `{ reads: styleHandlers.gap.reads }`.

### Chunk membership

Tasty renders and caches CSS in independent chunks, and a chunk's cache key covers only its own style values. All of a handler's dependencies must therefore live in one chunk. Custom style names are pulled into their handler's chunk automatically at registration; a handler whose dependencies span two _built-in_ chunks (say `fill` and `padding`) warns, because it would be invoked once per chunk with a subset of its inputs.

---

## Props middleware

`propHandlers` are middleware over a component's props: props in, props out. They run at the very top of every tasty component's render, before any prop is destructured, so a handler can read and rewrite `styles`, `mods`, `tokens`, `variant`, `as`, `element`, and `qa`, and can strip its own props so they never reach the DOM.

```ts
import { configure, mergeStyles } from '@tastyle/react';
import type { Styles } from '@tastyle/react';

configure({
  propHandlers: {
    glaze: (props) => {
      const { glaze, ...rest } = props;
      if (!glaze) return rest;

      // glazeStyles: see the worked example below
      return {
        ...rest,
        styles: mergeStyles(glazeStyles(glaze), rest.styles as Styles),
      };
    },
  },
});
```

**The key is the trigger.** By default a handler runs only when a prop matching its key is present, so an absent prop costs one property check rather than a call. Override that with a tuple:

| Definition                | Runs when                             |
| ------------------------- | ------------------------------------- |
| `fn`                      | a prop named after the key is present |
| `['glaze', fn]`           | `glaze` is present                    |
| `[['glaze', 'tint'], fn]` | either is present                     |
| `['*', fn]`               | always                                |

**Chaining.** Handlers run in registration order — plugins first, then direct `configure()` — and each receives the previous one's output. Registering the same key twice replaces the handler in place, keeping its position.

**Returning nothing means unchanged**, with a development-mode warning, because that is almost always a forgotten `return props`. A non-object return is ignored with a warning.

### Rules

- **Be pure. Never mutate the input.** Style values are cached by object identity, so mutating a value object in place yields a stale class name _and_ stale CSS. Return fresh objects.
- **Memoize the styles you build, per input value.** A reference-stable (ideally frozen) styles object lets the cache key reuse its serialization instead of recomputing it on every render. This is the single highest-leverage thing you can do for performance.
- **Precedence is fixed** and not adjustable from a handler. Styles are merged as `factory defaults → styles → harvested style props`, and injected styles occupy the `styles` slot: they beat a component's own default styles and lose to a style prop passed at the call site. This matches how `recipe` already behaves.
- **Prefer returning `styles` over bare style props.** Returning `{ fill: '#red' }` only works if `fill` is harvestable on _that_ component (in its `styleProps`, or promoted via `baseStyleProps`); otherwise it leaks to the DOM.

### What it cannot do

- **`ref`** — `forwardRef` separates it from props, so it is out of reach.
- **Sub-elements** (`Card.Title`) — they have no `styles` prop and no style-prop harvest, so middleware does not run on them.
- **Build-time extraction** — see [Rendering modes](#rendering-modes-and-caveats).

---

## Base style props

A small set of style properties — `display`, `font`, `preset`, `hide`, `whiteSpace`, `opacity`, `transition` — are harvested as props on every `tasty()` component. `baseStyleProps` adds to that set globally:

```ts
configure({ baseStyleProps: ['radius', 'shadow'] });

<Card radius="1r" shadow />
```

Names must start with a lowercase letter and contain only letters and digits, and must not collide with a prop `tasty()` consumes itself (`as`, `styles`, `variant`, `mods`, `tokens`, …); invalid entries are dropped with a development warning. Names are not checked against the style registry, so a misspelled name is still harvested as a style prop.

`configure()` may run _after_ your components are defined — each factory resolves its prop list lazily and refreshes when the registry changes.

**Costs and caveats.** Each name adds one property check per render of every component, forever, so keep the list short. The effect is app-global and cannot be scoped to a subtree — use a factory's own `styleProps` for that. Be wary of names that collide with real DOM or component props (`width`, `size`, `color`): promoting one means every component swallows it as a style, including when rendering `as={SomeThirdPartyComponent}`.

---

## Typing your extension

Every extension point has a matching augmentation interface: `StylesInterface` for `handlers`, `TastyCustomProps` for `propHandlers`, `TastyBaseStylePropNames` for `baseStyleProps`, and `TastyNamedColors`, `TastyPresetNames`, and `TastyThemeNames` for the names your `tokens` and `presets` define. [Configuration → Registering your names and extensions](configuration.md#registering-your-names-and-extensions) covers all six and the rules that go with them.

**Also list them in [`tasty.config.ts`](configuration.md#tastyconfigts).** The ESLint plugin and VS Code extension validate style and token names against it (`styles: ['stripe']`, `tokens: ['#glaze-bg']`), and neither reads the runtime registries or your augmentations. `propHandlers` keys are JSX props rather than style keys, so they need no entry — but any _style_ name or token a handler expands into does.

---

## Worked example: a `glaze` plugin

A `glaze` prop on every component that takes a configuration object and expands into color token declarations. This is the case `propHandlers` exists for: the value is an options object, not a style value, so it cannot be a style property.

```ts
// glaze-plugin.ts
import { mergeStyles } from '@tastyle/react';
import type { Styles, TastyPluginFactory } from '@tastyle/react';

export interface GlazeConfig {
  tone: string;
  /** 0–100. Default 10. */
  intensity?: number;
}

type GlazeValue = string | GlazeConfig;

// Memoized per value so the styles object is reference-stable across renders.
const cache = new Map<string, Styles>();

function glazeStyles(value: GlazeValue): Styles {
  const { tone, intensity = 10 } =
    typeof value === 'string' ? { tone: value } : value;
  const key = `${tone}:${intensity}`;

  let styles = cache.get(key);

  if (!styles) {
    styles = Object.freeze({
      '#glaze-bg': `#${tone}.${intensity}`,
      fill: '#glaze-bg',
      transition: 'fill',
    }) as Styles;
    cache.set(key, styles);
  }

  return styles;
}

export const glazePlugin: TastyPluginFactory = () => ({
  name: 'glaze',

  propHandlers: {
    glaze: (props) => {
      const { glaze, ...rest } = props;
      if (!glaze) return rest;

      return {
        ...rest,
        styles: mergeStyles(
          glazeStyles(glaze as GlazeValue),
          rest.styles as Styles,
        ),
      };
    },
  },

  // Typed so `#glaze-bg` animates smoothly instead of snapping.
  properties: {
    '#glaze-bg': {
      syntax: '<color>',
      inherits: false,
      initialValue: 'transparent',
    },
  },
});
```

```ts
// app entry, before the first render
import { configure } from '@tastyle/react';

import { glazePlugin } from './glaze-plugin';

configure({ plugins: [glazePlugin()] });
```

```tsx
<Element glaze="purple" />
<Element glaze={{ tone: 'success', intensity: 30 }} />
```

```ts
// tasty.d.ts
import '@tastyle/react';

declare module '@tastyle/react' {
  interface TastyCustomProps {
    glaze: import('./glaze-plugin').GlazeConfig | string;
  }
}
```

The object value is unambiguous here precisely because `glaze` is a **prop**. A style _value_ of the same shape would be indistinguishable from a state map (`{ tone: … }` looks exactly like `{ hovered: … }`), which is why this belongs in `propHandlers` rather than `handlers`.

---

## Rendering modes and caveats

| Mode                       | `functions` / `units` / `states` / `handlers` / `recipes` / `tokens` | `propHandlers` |
| -------------------------- | -------------------------------------------------------------------- | -------------- |
| Client                     | ✅                                                                   | ✅             |
| SSR / RSC                  | ✅                                                                   | ✅             |
| Build-time (`tastyStatic`) | ✅ at build time                                                     | not applicable |

**Build-time extraction.** The Babel plugin transforms `tastyStatic()` calls, which take styles objects — there are no props in that pipeline, so there is nothing for props middleware to run on. Components rendered through `tasty()` are untouched by the plugin; `propHandlers` work whether those components render on the server or in the browser. Everything in the `tastyStatic()` path runs at build time, which is why handlers, functions, and units must be pure functions of their input.

**Server and client must configure identically.** Class names are derived from resolved styles, so a handler or promoted prop registered on one side and not the other produces a hydration mismatch. This is the same requirement as `namePrefix` — see [SSR → Hydration mismatch warnings](ssr.md#hydration-mismatch-warnings).

---

## Testing a plugin

```ts
import { resetConfig, renderStyles } from '@tastyle/react';
import type { PropHandler, Styles } from '@tastyle/react';

describe('glaze plugin', () => {
  beforeEach(() => resetConfig());
  afterEach(() => resetConfig());

  it('turns the glaze prop into styles', () => {
    const glaze = glazePlugin().propHandlers!.glaze as PropHandler;
    const out = glaze({ glaze: 'purple' })!;

    expect(out).not.toHaveProperty('glaze');

    const rules = renderStyles(out.styles as Styles, '.test');
    expect(rules[0].declarations).toContain('--glaze-bg-color');
  });
});
```

Two things to know:

- **Create components inside each test.** `resetConfig()` does not clear a component's own class-name cache, which `tasty()` keeps in DOM environments, so a module-scope component can keep returning a class whose CSS the reset removed.
- **Dev-mode warnings may not fire.** `isDevEnv()` reports `false` for `NODE_ENV=test`. Warnings that check it lazily can be enabled with `vi.stubEnv('NODE_ENV', 'development')`; some older ones capture it at module load and cannot be triggered from a test at all.

---

See [Configuration](configuration.md) for every option in detail, [Style DSL](dsl.md) for the value syntax your extensions produce, and [React API](react-api.md) for `tasty()`, `styleProps`, `modProps`, and `tokenProps`.
