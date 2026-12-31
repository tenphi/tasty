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

A plugin is an object with a `name` and some of the `configure()` options. It has no lifecycle and no hooks.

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

**Order.** Plugins apply in the order of the list and merge key by key: a later plugin wins over an earlier one, and the options of `configure()` itself win over every plugin.

The rules of [`configure()`](configuration.md) apply to plugins too: register them before the first render.

The options a plugin can have: `functions`, `units`, `states`, `handlers`, `propHandlers`, `baseStyleProps`, `tokens`, `replaceTokens`, `recipes`, `presets`, `globalStyles`, `properties`, `keyframes`, `fontFaces` and `counterStyles`.

---

## Choosing an extension point

| You want to add                             | Use                        | Runs                         | Build-time extraction  |
| ------------------------------------------- | -------------------------- | ---------------------------- | ---------------------- |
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

How to choose between similar ones:

- **`handlers` vs `propHandlers`.** A handler turns a _style property_ into CSS declarations. A prop handler turns a _component prop_ into other props, such as `styles`. Use `propHandlers` when the value isn't a style value, such as an object with options, or when it changes more than styles.
- **`recipes` vs `propHandlers`.** A recipe is a static named bundle. A prop handler computes its styles from a value.

---

## Custom style handlers

`configure({ handlers })` adds a style property, or replaces a built-in one. A handler receives the style properties it declared and returns CSS declarations. Handlers must be pure and synchronous: Tasty calls them once for each combination of states and caches the results.

A handler gets the value of the current state, **as written**: `'2x'`, `'#purple.5'`, `true`, `4`. Parse it with `parseStyle()` or `parseColor()`. In a parsed group, `mods`, `values` and `colors` hold keywords in lower case, to compare with. `all` and `output` hold them as written, so take a name from there.

A handler definition takes one of two forms:

| Form                                       | What it handles                                                                                                                                         |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `handler`, a plain function                | Its key name. It receives only that property                                                                                                            |
| `defineHandler(names, handler, { reads })` | The names it lists. It runs when any of them is present, and receives them all. It receives the `reads` too, and runs for them, but doesn't handle them |

A handler **handles** the styles it lists: each style name has one handler that handles it, so registering one replaces the handler that handled that name before (see [Replacing a built-in handler](#replacing-a-built-in-handler)). A handler **reads** a style when its output depends on a style another handler handles, the way the built-in `gap` reads `display` to choose between `gap` and child margins. List those in `reads`: the handler receives them and runs when they change, and the handler of that style keeps it. A read style that no handler handles, such as a plain CSS property like `opacity`, keeps rendering as that CSS property.

`defineHandler` types the props from both lists, so a typo in a name is a type error. The handler it returns has the lists as `handles` and `reads`, as the built-in ones in `styleHandlers` do.

If one style of a handler replaces what another one writes, reset it in the result: a handler for `elevation` and `outlined` returns the border with `'box-shadow': 'none'`. Next to a container query, such as `outlined: { '@(card, w < 40x)': true }`, what the handler writes without that style always applies, and the state only covers it.

```jsx
import {
  configure,
  defineHandler,
  parseColor,
  parseStyle,
} from '@tastyle/react';

configure({
  handlers: {
    // A plain function: handles `elevation`
    elevation: ({ elevation }) => {
      const level = parseInt(String(elevation)) || 1;
      return {
        'box-shadow': `0 ${level * 2}px ${level * 4}px rgba(0,0,0,0.1)`,
        'z-index': String(level * 100),
      };
    },

    // Two names: runs for either, receives both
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
- Values are stringified, so numbers are fine (`{ '-webkit-line-clamp': 3 }`). They are not parsed: `parseStyle()` resolves tokens and units, and drops a value that would end the rule.
- An array value emits one declaration per entry, in order, so the browser keeps the last one it supports: `{ width: ['-moz-available', '-webkit-fill-available', 'stretch'] }` emits three `width` declarations.
- The reserved `$` key is a **selector suffix**: `{ $: '& > *:not(:last-child)', 'margin-right': gap }` applies the declarations to a nested selector. It accepts a list with commas, or an array, to fan out over several.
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

| Registering a handler for | Also replaces the built-in for |
| --- | --- |
| `display` | `hide`, `whiteSpace`, `textOverflow` |
| `preset` | `font`, `fontFamily`, `fontSize`, `fontWeight`, `fontStyle`, `lineHeight`, `letterSpacing`, `textTransform` |
| `padding` / `margin` | their `Top`/`Right`/`Bottom`/`Left` longhands (`paddingTop`, `marginLeft`, …) |
| `inset` | `top`, `right`, `bottom`, `left` |
| `gap` | `rowGap`, `columnGap` |
| `width` / `height` | `minWidth`/`maxWidth`, `minHeight`/`maxHeight` |
| `border` | `borderTop`, `borderRight`, `borderBottom`, `borderLeft` |
| `outline` | `outlineOffset` |
| `align`, `justify`, `place` | each other, and `alignItems`, `alignContent`, `justifyItems`, `justifyContent`, `placeItems`, `placeContent` |

A handler that only reads a style keeps running when you replace the handler of that style:

| Handler     | Reads                                                                                               |
| ----------- | --------------------------------------------------------------------------------------------------- |
| `flow`      | `display`                                                                                           |
| `gap`       | `display`, `flow`                                                                                   |
| `overflow`  | `textOverflow` (truncation sets `overflow: hidden`), `scrollbar` (`always` sets `overflow: scroll`) |
| `scrollbar` | `overflow`, `textOverflow`                                                                          |
| `fill`      | `backgroundColor`, `background`                                                                     |
| `image`     | `backgroundImage`, `background`                                                                     |

So a replacement of `textOverflow` should not write `overflow`: the `overflow` handler still does. A replacement of `overflow` has to read `textOverflow` and `scrollbar` itself to keep what they do.

To change a built-in handler, handle and read the same styles as it does, and call it for the rest. Or choose a name of your own:

```jsx
import { configure, defineHandler, styleHandlers } from '@tastyle/react';

configure({
  handlers: {
    // `handles` and `reads` list every style the built-in works with. Pass
    // them all through, or the ones you leave out stop working.
    fill: defineHandler(
      styleHandlers.fill.handles,
      (props) => {
        if (
          typeof props.fill === 'string' &&
          props.fill.startsWith('gradient:')
        ) {
          return { 'background-image': props.fill.slice(9) };
        }
        return styleHandlers.fill(props);
      },
      { reads: styleHandlers.fill.reads },
    ),
  },
});
```

Without the `reads`, this `fill` would no longer give way to a `backgroundColor` or `background` on the same element.

### Chunk membership

Tasty renders and caches the CSS of an element in chunks, one class for each, so all the styles that a handler handles and reads must be in one chunk. Your own style names join the chunk of the built-in ones next to them. A handler for built-in styles of two chunks, such as `fill` and `padding`, gives a warning in development: it would run once for each chunk, with only a part of its styles.

Built-in styles that set the same CSS property are in one chunk. Tasty doesn't know what your handler writes: if a handler for `glow` writes `box-shadow`, handle `shadow` too, or read it and return nothing where it has a value. Otherwise the winner between `glow` and `shadow` depends on what the page rendered first, or on their states.

In a chunk, [a style wins over the one that its name starts with](styles.md#recommended-props). That includes your names: `glowColor` wins over `glow`.

---

## Props middleware

A prop handler gets the props of a `tasty()` component and returns them, changed or not. It runs first in every render. So it can change any prop, such as `styles`, `mods`, `tokens`, `variant`, `as`, `element` and `qa`, and leave out its own, so that they never reach the DOM.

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

**The key is the trigger.** A handler runs only when the element has a prop with the name of its key. A tuple changes that:

| Definition                | Runs when                             |
| ------------------------- | ------------------------------------- |
| `fn`                      | a prop named after the key is present |
| `['glaze', fn]`           | `glaze` is present                    |
| `[['glaze', 'tint'], fn]` | either is present                     |
| `['*', fn]`               | always                                |

**Order.** Handlers run in the order they were registered, plugins first, and each gets the props that the one before returned. A handler with the same key replaces the earlier one, in its place.

**A handler has to return the props.** When it returns nothing, or something that is not an object, the props stay as they were, with a warning in development.

### Rules

- **Be pure, and never change the input.** Tasty caches styles by object, so a changed object keeps its old class and CSS. Return new objects.
- **Return the same styles object for the same value.** Then the component finds its class names in its cache and doesn't compute them in each render.
- **The styles you return are the `styles` prop.** They win over the component's own styles, and a style prop of the element wins over them.
- **`ref` is one of the props**, when the element has one. A handler can return another `ref`. Leaving it out keeps the element's; `ref: undefined` removes it.
- **Return `styles`, not style props.** `{ fill: '#red' }` works only on a component that takes `fill` as a style prop. On any other one it goes to the DOM.

### What it cannot do

- **Sub-elements** (`Card.Title`): prop handlers don't run on them.
- **`tastyStatic()`**: it has no props. See [Rendering modes](#rendering-modes-and-caveats).

---

## Base style props

Every `tasty()` component takes `display`, `font`, `preset`, `hide`, `whiteSpace`, `opacity` and `transition` as props. `baseStyleProps` adds more:

```ts
configure({ baseStyleProps: ['radius', 'shadow'] });

<Card radius="1r" shadow />
```

- A name starts with a lowercase letter and has only letters and digits. It can't be a prop that `tasty()` uses itself, such as `as`, `styles` or `mods`. An invalid name is ignored, with a warning in development. A misspelled one is not reported.
- Keep the list short: every component checks for each name in every render. For one component, use its `styleProps`.
- Avoid the names of DOM attributes and of props of other components, such as `width`, `size` and `color`. Every component then takes them as styles, also one with `as={SomeThirdPartyComponent}`, which then doesn't get the prop.
- `configure()` can run after your components are created, but before the first render.

---

## Typing your extension

Every extension point has a matching augmentation interface: `StylesInterface` for `handlers`, `TastyCustomProps` for `propHandlers`, `TastyBaseStylePropNames` for `baseStyleProps`, and `TastyNamedColors`, `TastyPresetNames`, and `TastyThemeNames` for the names your `tokens` and `presets` define. [Configuration → Registering your names and extensions](configuration.md#registering-your-names-and-extensions) covers all six and the rules that go with them.

**Also list them in [`tasty.config.ts`](configuration.md#tastyconfigts).** The ESLint plugin and VS Code extension validate style and token names against it (`styles: ['stripe']`, `tokens: ['#glaze-bg']`), and neither reads the runtime registries or your augmentations. `propHandlers` keys are JSX props rather than style keys, so they need no entry — but any _style_ name or token a handler expands into does.

---

## Worked example: a `glaze` plugin

A `glaze` prop for every component, which takes an object with options and sets the colors. The value is not a style value, so this is a prop handler.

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

// The same value gives the same object, so a component can cache its classes.
const cache = new Map<string, Styles>();

function glazeStyles(value: GlazeValue): Styles {
  const { tone, intensity = 10 } =
    typeof value === 'string' ? { tone: value } : value;
  const key = `${tone}:${intensity}`;

  let styles = cache.get(key);

  if (!styles) {
    styles = Object.freeze({
      '#glaze-bg': `color-mix(in oklab, #${tone} ${intensity}%, #clear)`,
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

      const styles = glazeStyles(glaze as GlazeValue);

      return {
        ...rest,
        // mergeStyles() returns a new object, so call it only when needed.
        styles: rest.styles
          ? mergeStyles(styles, rest.styles as Styles)
          : styles,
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

A style property can't take such an object: in `styles`, `{ tone: … }` is a state map, like `{ hovered: … }`.

---

## Rendering modes and caveats

| Mode                       | `functions` / `units` / `states` / `handlers` / `recipes` / `tokens` | `propHandlers` |
| -------------------------- | -------------------------------------------------------------------- | -------------- |
| Client                     | ✅                                                                    | ✅              |
| SSR / RSC                  | ✅                                                                    | ✅              |
| Build-time (`tastyStatic`) | ✅ at build time                                                      | not applicable |

**Build-time extraction.** `tastyStatic()` takes a styles object and has no props, so prop handlers don't apply. The handlers, functions and units run at build time, with [the build config](tasty-static-setup.md#the-build-config).

**Use the same configuration on the server and in the browser.** Class names come from the styles, so a handler or a base style prop that only one side has gives a hydration mismatch: [SSR → Hydration mismatch warnings](ssr.md#hydration-mismatch-warnings).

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

**Development warnings are off under `NODE_ENV=test`.** To test one, call `vi.stubEnv('NODE_ENV', 'development')`, or in a browser set `localStorage.TASTY_DEBUG = 'true'`. Each warning is given once until `resetConfig()`.

---

See [Configuration](configuration.md) for every option in detail, [Style DSL](dsl.md) for the value syntax your extensions produce, and [React API](react-api.md) for `tasty()`, `styleProps`, `modProps`, and `tokenProps`.
