# Style Injector

The injector writes the CSS of `tasty()` and the [style functions](react-api.md#style-functions) to the page, and deletes the rules that nothing uses. An app seldom calls it. This page is for tools, tests and libraries that write rules themselves.

- [Rules](#rules)
- [At-rules](#at-rules)
- [Unused styles](#unused-styles)
- [Shadow DOM](#shadow-dom)
- [Reading the CSS](#reading-the-css)
- [How rules are written](#how-rules-are-written)
- [Tests](#tests)

All functions come from `@tastyle/react`. They need a DOM: on a server, collect the CSS with a [`ServerStyleCollector`](ssr.md#serverstylecollector).

---

## Rules

### `inject(rules, options?)`

Writes rules and returns their class name. The rules come from `renderStyles()`:

```ts
import { inject, renderStyles } from '@tastyle/react';

const { rules } = renderStyles({ padding: '2x', fill: '#surface' });
const { className, dispose } = inject(rules, { cacheKey: 'panel' });
// .t1a2b3c.t1a2b3c { padding: 16px; background-color: var(--surface-color); }

dispose();
```

For a styles object, [`computeStyles()`](react-api.md#computestyles) is simpler: it also applies recipes and writes the `@keyframes` and other at-rules of the styles. `renderStyles()` applies no recipes: give it `resolveRecipes(styles)`.

The class name is a prefix and a hash, `t1a2b3c`, so the same styles get the same class on the server and in the browser. A second call with the same key returns the same class and writes nothing.

| Option | Default | Description |
| --- | --- | --- |
| `cacheKey` | - | What the class name is made of. Without it, the rules themselves |
| `root` | `document` | The document or shadow root to write to |
| `pin` | `true` | Keeps the class until `dispose()`. With `false`, only the page counts: the class can be deleted when no element has it, and `dispose()` does nothing |

A class can have many pins, one for each call. `dispose()` releases one. The rule stays until [unused styles](#unused-styles) are collected. `tasty()` and `computeStyles()` write without a pin.

A rule is an object:

```ts
interface StyleResult {
  selector: string; // a whole selector, or what follows the class
  declarations: string;
  atRules?: string[]; // '@media (min-width: 768px)'
  needsClassName?: boolean; // put the generated class before `selector`
  rootPrefix?: string; // a selector before the class, for a state of the root
  startingStyle?: boolean; // wrap the declarations in @starting-style
  layer?: number; // set by renderStyles(): only rules of one layer are merged
}
```

With `needsClassName`, the selector gets the class twice, `.t1a2b3c.t1a2b3c`, so it wins over a selector with a single class. `renderStyles(styles, '.card')` returns a list of rules for that selector, without a class, for `injectGlobal()`.

### `injectGlobal(rules, options?)`

Writes rules for selectors of your own. `dispose()` deletes them:

```ts
import { injectGlobal, renderStyles } from '@tastyle/react';

const { dispose } = injectGlobal(renderStyles({ padding: '2x' }, '.card'));
```

In a component, use [`useGlobalStyles()`](react-api.md#useglobalstyles).

### `injectRawCSS(css, options?)`

Writes CSS as it is, into a `<style>` element of its own, after the other ones. `dispose()` deletes it:

```ts
import { injectRawCSS } from '@tastyle/react';

const { dispose } = injectRawCSS('body { margin: 0; }');
```

In a component, use [`useRawCSS()`](react-api.md#userawcss).

### `createInjector(config?)`

Returns a separate `StyleInjector` with its own `<style>` elements, for example for a test. It has the functions of this page as methods, except `getCSSTextForNode()`. `config` takes `nonce`, `maxRulesPerSheet`, `forceTextInjection`, `autoPropertyTypes`, `gc`, `namePrefix` and `batchInjection`, and falls back to the [configuration](configuration.md#options). `forceTextInjection` is on in a test environment.

```ts
import { createInjector } from '@tastyle/react';

const injector = createInjector({ namePrefix: 'x' });
const { className } = injector.inject(rules);
```

---

## At-rules

| Function | Writes | When there is another rule with the name |
| --- | --- | --- |
| `keyframes(steps, nameOrOptions?)` | `@keyframes` | The new one gets a hash after its name |
| `property(name, options?)` | `@property` | The first one stays. One from [`configure({ properties })`](configuration.md#auto-property-types) or of Tasty itself always wins |
| `fontFace(family, descriptors, options?)` | `@font-face` | Both apply. The same descriptors are written once |
| `counterStyle(name, descriptors, options?)` | `@counter-style` | The first one stays, with a warning in development |
| `func(name, definition, options?)` | `@function` | The first one stays, with a warning in development |

```ts
import {
  counterStyle,
  fontFace,
  func,
  keyframes,
  property,
} from '@tastyle/react';

const fade = keyframes({ from: { opacity: 0 }, to: { opacity: 1 } });
const animation = `${fade} 300ms ease-in`; // tkf1a2b3 300ms ease-in

property('$card-elevation', { syntax: '<number>', initialValue: '0' });
fontFace('Inter', { src: 'url(/inter.woff2)', fontWeight: '400 700' });
counterStyle('dashes', { system: 'cyclic', symbols: '"—"', suffix: '" "' });
func('$$negative', { args: ['$value'], result: '(-1 * $value)' });
```

- `keyframes()` returns an object to use as the name, with a `dispose()`. Calls with the same steps and name share one rule, and it is deleted with the last `dispose()`. The other at-rules are permanent.
- `options` takes a `root`. `property()` and `fontFace()` write to the document of that root.
- `counterStyle()` and `func()` take `weak: true` for a default: a later rule with that name replaces it.

---

## Unused styles

A rule is deleted only when no element has its class and nothing pins it. That happens when you ask for it:

```ts
import { cleanup, configure, destroy, gc } from '@tastyle/react';

gc(); // deletes unused styles above `capacity`, and returns how many
gc({ force: true }); // deletes all styles unused for longer than `grace`
cleanup(); // the same as gc({ force: true })
destroy(); // deletes everything that the injector wrote

// Or let Tasty call gc() in idle time. The numbers are the defaults.
configure({
  gc: {
    touchInterval: 1000, // renders between two collections
    capacity: 1000, // unused styles to keep, the last used ones
    grace: 10_000, // milliseconds that an unused style stays at least
  },
});
```

- `gc: {}` turns automatic collection on with the defaults. It needs `requestIdleCallback`: a browser without it collects nothing by itself.
- `grace` protects a render that has its class names but isn't on the page yet. It starts when a collection first finds the style unused, so a later collection deletes it, also with `gc({ force: true })` and `cleanup()`. With `grace: 0`, the first one does.
- Global styles, raw CSS and permanent at-rules stay until you call `dispose()` or `destroy()`.
- The CSS that the server rendered is never deleted. A style function can replace its own part of it, and `destroy()` puts that back.
- A component whose styles were deleted writes them again in its next render. After `destroy()`, that render also writes the configured styles. A class name of `computeStyles()` that you keep between renders, also through `useMemo()` or the React Compiler, stays without styles: [use `useStyles()` or `inject()`](react-api.md#computestyles).
- A library component in `as` can add its element to the page later, when only the library renders: a popup that opens, or the mark of a checkbox. If its styles were deleted while it was closed, it opens without them. So with `gc`, put the styles on an element inside it: `<Select.Content asChild><Panel /></Select.Content>` in Radix, `<Popover><Panel>…</Panel></Popover>` in React Aria.
- `gc()`, `cleanup()` and `destroy()` work on the document. For a shadow root, call `gc({ root })`, `cleanup(root)` or `destroy(root)`. Automatic collection covers every root.

---

## Shadow DOM

Pass the shadow root as `root`:

```ts
import { inject, injectGlobal, renderStyles } from '@tastyle/react';

const root = host.attachShadow({ mode: 'open' });

const { className } = inject(renderStyles({ padding: '2x' }).rules, { root });

// The host. `[disabled]` is a state of the host, as in `:host([disabled])`
injectGlobal(
  renderStyles({ opacity: { _: 1, '[disabled]': 0.5 } }, ':host'),
  { root },
);
```

- The type that Tasty registers for a custom property, and its initial value, are for the whole page, also when only a shadow root uses the property. So are the fonts of `@font-face`. They can change a page that uses the same name: `var(--icon, 40px)` then has a value and ignores its fallback. In a page that is not yours, set `configure({ autoPropertyTypes: false })`.
- `@root()` in a shadow root and `@parent()` on the host give no value, not even the default: a selector doesn't see what is outside the root. Use a token, or a style query such as `@($schema=dark)`.
- `:has()` on the host looks into the shadow tree. It needs `:host:has()`, which Chrome 131 and Safari 27 have, and Firefox not yet. Give such a style a [`__` value](dsl.md#__--fallback-floor), which applies in every browser.
- A root keeps its styles while its host is out of the page. They go away together with the root. When the host moves to another document, such as that of an iframe, the browser drops them: call `destroy(root)`, and write them again.
- Which style sheets Tasty makes in a root is not part of the API.

`root` can also be another document, such as that of an iframe or a popup. It has only the styles that you write to it: the tokens, presets, `@property` rules, fonts and `globalStyles` of `configure()`, and the default values of `#border` and others, are only in the main document. Set the ones you need, as in `useGlobalStyles(':root', { '#brand': '#purple' }, { root })`.

---

## Reading the CSS

| Function | Returns |
| --- | --- |
| `getCSSText(options?)` | All the CSS of the injector, without raw CSS and without what the server wrote |
| `getCSSTextForNode(node, options?)` | The CSS of the classes in a part of the page, without what the server wrote, for example for a snapshot |
| `getRawCSSText(options?)` | The CSS of `injectRawCSS()` and `useRawCSS()` |
| `isPropertyDefined(name, options?)` | Whether a custom property has an `@property` rule. `name` is a token, `$name` or `#name` |

`options` takes a `root`. All of them write [batched rules](configuration.md#batched-injection) first, so the result is complete. To find out why a style looks wrong, see [Debugging Styles](debug.md).

---

## How rules are written

A sheet keeps its mode as long as it exists:

| Mode | When | How |
| --- | --- | --- |
| CSSOM | By default | `insertRule()` on the sheet of a `<style data-tasty>` element |
| Text | With `forceTextInjection`, or when the element has no sheet | The text of the `<style>` element |
| Adopted | In a shadow root, without `forceTextInjection` | `insertRule()` on a sheet in `adoptedStyleSheets` |

A `<style>` element holds up to `maxRulesPerSheet` rules, 8192 by default. Then the injector adds another one.

A script that replaces the `<head>` can remove these elements, such as the head plugin of Swup or the `head-support` extension of htmx. What renders after it has no styles then. Call `destroy()` after such a script, so that the next render writes them again:

```ts
import { destroy } from '@tastyle/react';

swup.hooks.on('content:replace', () => destroy());
document.addEventListener('htmx:afterHeadMerge', () => destroy());
```

Turbo keeps the elements, and `tastyIntegration()` calls `destroy()` for the `<ClientRouter />` of Astro.

---

## Tests

```ts
import {
  configure,
  getCSSTextForNode,
  resetConfig,
  tasty,
} from '@tastyle/react';
import { render } from '@testing-library/react';

beforeEach(() => {
  resetConfig();
  // jsdom rejects many modern at-rules, so keep the rules as text there.
  configure({ forceTextInjection: true });
});

const Card = tasty({ styles: { padding: '4x' } });

it('has padding', () => {
  const { container } = render(<Card />);
  expect(getCSSTextForNode(container)).toContain('padding: 32px');
});
```

`resetConfig()` starts a new injector with the default configuration. It leaves the `<style>` elements of the old one in the page; `destroy()` before it removes them.
