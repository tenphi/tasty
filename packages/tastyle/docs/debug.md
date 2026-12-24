# Tasty Debug Utilities

`tastyDebug` shows the CSS that Tasty wrote to a page: for an element, for a class, or all of it, with sizes and cache metrics. Use it in the browser console during development.

Every method logs its result and returns it. With `{ raw: true }` it only returns it.

---

## Quick Start

Add this to your entry file, for development only:

```typescript
import { tastyDebug } from '@tastyle/react';

tastyDebug.install(); // sets `window.tastyDebug`
```

Then, in the console:

```typescript
tastyDebug.help(); // the list of commands
tastyDebug.inspect('.my-button'); // one element: classes and CSS
tastyDebug.css('active'); // the CSS of all classes in the page
tastyDebug.summary(); // an overview
```

---

## Options

All methods accept a shared options object:

```typescript
interface DebugOptions {
  root?: Document | ShadowRoot; // Target root (default: document)
  raw?: boolean;                // Suppress console logging (default: false)
}
```

### Without a DOM

On a server, every method returns an empty result, with one warning unless `raw` is on. Read the `ServerStyleCollector` there: `collector.getCSS()` and `collector.getRenderedClassNames()`. See [SSR](./ssr.md).

### Server-rendered pages

`tastyDebug` reads the rules that Tasty wrote in the browser. For a class that came with the HTML, `inspect()` and `css()` give its name but no CSS. Use `css('page')`, or look at the `<style data-tastyle-ssr>` and `<style data-precedence="tasty">` elements.

---

## API Reference

### `css(target, opts?): string`

Returns the CSS of a target, and logs it with its number of rules and its size.

**Targets:**

| Target | Description |
|---|---|
| `'all'` | All tasty CSS (component + global + raw) |
| `'active'` | CSS for classes currently in the DOM |
| `'unused'` | CSS for classes `gc({ force: true })` would delete now — not rendered, not pinned, past the `gc.grace` window |
| `'global'` | Only the CSS of `globalStyles`, `useGlobalStyles()` and `injectGlobal()`. It is returned, not logged |
| `'page'` | All CSS on the page (including non-tasty) |
| `'t3a5f'` | CSS for a specific tasty class (class names are `t` + base36 hash) |
| `['t3a5f', 't9k2']` | CSS for multiple tasty classes |
| `'.my-button'` | CSS affecting a DOM element (by selector) |
| `element` | CSS affecting a DOM element (by reference) |

**Extra options:**

```typescript
interface CSSOptions extends DebugOptions {
  prettify?: boolean; // Format output (default: true)
  source?: boolean;   // Read original CSS instead of live CSSOM (default: false, dev-mode only)
}
```

```typescript
// Active CSS with stats
tastyDebug.css('active');

// Specific class, silent
const css = tastyDebug.css('t3a5f', { raw: true });

// As the browser reads it, and as Tasty wrote it
tastyDebug.css('t3a5f');
tastyDebug.css('t3a5f', { source: true });

// Shadow DOM
tastyDebug.css('all', { root: shadowRoot });
```

`source` works for a class or a list of classes. Tasty keeps that text only with [`devMode`](configuration.md#options), which is on in development, and on any page that loads with `localStorage.TASTY_DEBUG = 'true'`. Without it, you get the CSS of the browser, with a warning.

---

### `inspect(target, opts?): InspectResult`

Returns the Tasty classes of an element and their CSS. Tasty splits the styles of an element into chunks, one class for each, so the result also names the chunk of each class.

```typescript
interface InspectResult {
  element?: Element | null;
  classes: string[];          // Tasty classes on the element
  chunks: DebugChunkInfo[];   // Chunk assignment per class
  css: string;                // Prettified CSS
  size: number;               // CSS size in characters
  rules: number;              // Number of CSS rule blocks
}

interface DebugChunkInfo {
  className: string;
  chunkName: string | null; // e.g., 'appearance', 'font', 'dimension'
}
```

```typescript
tastyDebug.inspect('.my-card');
// Logs: inspect div — 3 classes, 5 rules, 1.2KB
//       Chunks: t3a5f→appearance, t9k2→font, tb71→dimension

// Silent
const result = tastyDebug.inspect('.my-card', { raw: true });
console.log(result.classes);  // ['t3a5f', 't9k2', 'tb71']
console.log(result.rules);    // 5
```

---

### `summary(opts?): Summary`

Returns an overview of all the CSS that Tasty wrote.

```typescript
interface Summary {
  activeClasses: string[];
  unusedClasses: string[]; // classes gc({ force: true }) would delete now
  hotClasses: string[]; // not rendered, but pinned or inside gc.grace — not yet collectable
  totalStyledClasses: string[];

  activeCSSSize: number;
  unusedCSSSize: number;
  globalCSSSize: number;
  rawCSSSize: number;
  keyframesCSSSize: number;
  propertyCSSSize: number;
  totalCSSSize: number;

  activeRuleCount: number;
  unusedRuleCount: number;
  globalRuleCount: number;
  rawRuleCount: number;
  keyframesRuleCount: number;
  propertyRuleCount: number;
  totalRuleCount: number;

  metrics: CacheMetrics | null;
  definedProperties: string[];
  definedKeyframes: { name: string; refCount: number }[];
  chunkBreakdown: ChunkBreakdown;
}
```

```typescript
tastyDebug.summary();
// Output:
//   Active:   42 classes, 186 rules, 12.4KB
//   Unused:   3 classes, 8 rules, 0.5KB
//   Global:   12 rules, 1.1KB
//   @property: 14 rules, 1.4KB
//   Total:    45 classes, 220 rules, 15.4KB
//   Cache:    94.2% hit rate (312 lookups)
// and, when there are any: held classes, raw CSS, keyframes and chunks

// Silent
const s = tastyDebug.summary({ raw: true });
console.log(s.totalRuleCount); // 220
```

---

### `chunks(opts?): ChunkBreakdown`

Returns the number of classes, rules and characters of each chunk.

```typescript
interface ChunkBreakdown {
  byChunk: Record<string, {
    classes: string[];
    cssSize: number;
    ruleCount: number;
  }>;
  totalChunkTypes: number;
  totalClasses: number;
}
```

```typescript
tastyDebug.chunks();
// Output:
//   appearance: 24 cls, 48 rules, 3.2KB
//   font: 18 cls, 18 rules, 1.1KB
//   dimension: 31 cls, 45 rules, 2.4KB
```

Chunk types: `combined`, `appearance`, `font`, `dimension`, `display`, `layout`, `position`, `misc`, `subcomponents`.

---

### `cache(opts?): CacheStatus`

Returns the classes and the [metrics](injector.md#metrics) of the injector. `metrics` is `null` without `devMode`.

```typescript
interface CacheStatus {
  classes: {
    active: string[];
    unused: string[];
    all: string[];
  };
  metrics: CacheMetrics | null;
}
```

```typescript
tastyDebug.cache();
// Output:
//   Active: 42, Unused: 3
//   Hits: 294, Misses: 18, Rate: 94.2%
```

---

### `cleanup(opts?): void`

Deletes the unused styles, the ones that `summary()` reports as unused. It is the same as [`gc({ force: true })`](injector.md#unused-styles).

```typescript
tastyDebug.cleanup();
tastyDebug.cleanup({ root: shadowRoot });
```

---

### `help(): void`

Prints the list of commands.

```typescript
tastyDebug.help();
```

---

### `install(): void`

Sets `window.tastyDebug`.

---

## Shadow DOM Support

Pass the shadow root as `root`:

```typescript
const shadowRoot = host.shadowRoot;
tastyDebug.css('all', { root: shadowRoot });
tastyDebug.inspect('.shadow-component', { root: shadowRoot });
tastyDebug.summary({ root: shadowRoot });
```

The `@property` and `@font-face` rules of a shadow root are in the document. To see them, leave out `root`.

---

## Common Workflows

### Debugging a component's styles

```typescript
// 1. Inspect the element
tastyDebug.inspect('.my-button');

// 2. See CSS for a specific class
tastyDebug.css('t3a5f');

// 3. Compare original vs browser-parsed (dev mode)
tastyDebug.css('t3a5f', { source: true });
```

### Checking cache efficiency

```typescript
const { metrics } = tastyDebug.cache({ raw: true });
if (metrics) {
  const total = metrics.hits + metrics.misses;
  const rate = total > 0 ? ((metrics.hits / total) * 100).toFixed(1) : 0;
  console.log(`Cache hit rate: ${rate}%`);
}
```

### Monitoring CSS growth

```typescript
const s = tastyDebug.summary({ raw: true });
console.log(`Total: ${s.totalRuleCount} rules, ${(s.totalCSSSize / 1024).toFixed(1)}KB`);
console.log(`Active: ${s.activeRuleCount} rules`);
console.log(`Unused: ${s.unusedRuleCount} rules`);
```
