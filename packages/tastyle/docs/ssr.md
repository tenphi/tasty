# Server-Side Rendering (SSR)

Tasty renders on a server with the same components and the same CSS as in the browser. An integration adds what a component can't do by itself: it puts the CSS of a page into the HTML once, and tells the browser which classes and at-rules are already there, so that hydration doesn't write them again.

| Where the HTML comes from | Use |
| --- | --- |
| Next.js App Router | [`TastyRegistry`](#nextjs-app-router) |
| Astro | [`tastyIntegration()`](#astro) |
| Another framework, or your own server | [`runWithCollector()`](#generic-framework-integration) |

## Requirements

| Dependency | Version | For |
| --- | --- | --- |
| `react` | 19 | All of `@tastyle/react` |
| `next` | 15.1 or newer | `@tastyle/react/ssr/next`, with the App Router |
| Node.js | 22 or newer | The server. Astro and `runWithCollector()` need `AsyncLocalStorage` from `node:async_hooks` |

Astro needs a package of its own, `@tastyle/astro`, next to `@astrojs/react`. Its `css: { mode: 'extract' }` needs Astro 5 or newer.

## Pages without Tasty in the browser

Components that render only on the server send their HTML and CSS, and no styling code:

- **Astro without islands:** with `tastyIntegration({ islands: false })`, the page has no JavaScript of Tasty.
- **Next.js Server Components:** the browser gets less than 1 kB, gzipped: `TastyRegistry`, and what keeps an element and its `<style>` tags together. But the module that renders `TastyRegistry` is a client component, so `configure()` in it adds the style engine, 35 to 65 kB. To leave the engine out, [configure only the server](#configure-only-the-server) there.

To be sure, check which JavaScript your page loads. Next.js can also load the code of the pages that it links to.

[`tastyStatic()`](tasty-static.md) extracts the CSS at build time instead, before anything renders. Use it when there is no React, or no server render.

---

## How It Works

```
Server                                  Browser
──────                                  ───────
tasty() renders                         hydrateTastyClasses() reads window.__TASTY__
  └─ computeStyles()                      └─ marks the classes and at-rules as written
       └─ writes to the collector
                                        tasty() renders
After the render:                         └─ computeStyles()
  <style data-tastyle-ssr>                     └─ already there: not written again
  <script> adds to window.__TASTY__
```

On a server, `tasty()`, `computeStyles()` and the [style functions](react-api.md#style-functions) write to a `ServerStyleCollector`, one for each request. In Next.js they find it through React context, from the nearest `TastyRegistry`. In Astro and with `runWithCollector()` they find it through `AsyncLocalStorage`.

---

## Next.js (App Router)

### 1. Create the registry

Create a client component that wraps your tree with `TastyRegistry`:

```tsx
// app/tasty-registry.tsx
'use client';

import { TastyRegistry } from '@tastyle/react/ssr/next';

export default function TastyStyleRegistry({
  children,
}: {
  children: React.ReactNode;
}) {
  return <TastyRegistry>{children}</TastyRegistry>;
}
```

### 2. Add to root layout

Wrap your application in the registry:

```tsx
// app/layout.tsx
import TastyStyleRegistry from './tasty-registry';

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html>
      <body>
        <TastyStyleRegistry>{children}</TastyStyleRegistry>
      </body>
    </html>
  );
}
```

If you call `configure()`, import the module that calls it in both files. Server Components have their own copy of the modules, and need the same states, recipes and units. If a Server Action returns elements, import it in the file of the action too: on a new server, the action can run before the layout loads.

`TastyRegistry` props:

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `children` | `ReactNode` | - | The app |
| `transferCache` | `boolean` | `true` | Sends the class names and the keys of at-rules to the browser. With `false`, the HTML is smaller, but hydration writes the CSS again, and what the server wrote for `useGlobalStyles()`, `useRawCSS()` and a named `useKeyframes()` stays when they change |
| `sharedStylesheet` | `string \| false` | From `withTastyNext()` | The URL of the [shared stylesheet](#optional-shared-globals-stylesheet). `false` keeps the global CSS in the page |

### Configure only the server

A registry that imports the module with `configure()` brings the style engine to every page. The browser needs it only for client components that use Tasty. If many pages have none, load that module in the registry only on the server:

```tsx
// app/tasty-registry.tsx
'use client';

import { TastyRegistry } from '@tastyle/react/ssr/next';

// Next.js leaves this out of the code for the browser.
// eslint-disable-next-line @typescript-eslint/no-require-imports
if (typeof window === 'undefined') require('./tasty-setup');

export default function TastyStyleRegistry({
  children,
}: {
  children: React.ReactNode;
}) {
  return <TastyRegistry>{children}</TastyRegistry>;
}
```

Then add `import './tasty-setup'` to each client component that uses Tasty. Without it, the browser doesn't know your states, units and recipes.

### Optional shared globals stylesheet

Without it, every page has the CSS of your configuration in a `<style>` tag. `withTastyNext()` writes that CSS to one file, which all pages link and the browser caches. The CSS of components and style functions stays in the page.

Put the configuration in a module that only exports it. Don't name it `tasty.config.ts`: the linter reads files with that name as [lists of names](configuration.md#tastyconfigts).

```ts
// app/tasty-config.ts
import type { TastyConfig } from '@tastyle/react';

const config: TastyConfig = {
  tokens: { $gap: '8px', '#brand': 'rebeccapurple' },
  globalStyles: { body: { margin: '0', color: '#brand' } },
  fontFaces: {
    Brand: { src: 'url("/fonts/brand.woff2") format("woff2")' },
  },
};

export default config;
```

Install `@tastyle/compiler`, not as a dev dependency, because `next start` loads the Next.js config too:

```ts
// next.config.ts
import { withTastyNext } from '@tastyle/compiler/ssr/next-config';
import config from './app/tasty-config';

export default withTastyNext({ config })({
  // your Next.js config
});
```

The app must use the same configuration:

```tsx
// app/tasty-registry.tsx
'use client';

import { configure } from '@tastyle/react';
import { TastyRegistry } from '@tastyle/react/ssr/next';
import config from './tasty-config';

configure(config);

export default function TastyStyleRegistry({
  children,
}: {
  children: React.ReactNode;
}) {
  return <TastyRegistry>{children}</TastyRegistry>;
}
```

The file has the built-in and configured `@property` rules, tokens and presets, `@font-face`, `@counter-style`, native CSS `@function` definitions, and `globalStyles`. Configured keyframes referenced by `globalStyles` are included in the file; all other configured keyframes stay lazy and stream only when a route references them.

| Option | Default | Description |
| --- | --- | --- |
| `config` | - | The configuration. It wins over `configFile` |
| `configFile` | - | The path of a module that has it as its default export, from `rootDir`. Needs [`jiti`](https://github.com/unjs/jiti), an optional peer dependency. It isn't a dev dependency here, for the same reason |
| `rootDir` | The current folder | The folder of the Next.js app, when the build runs from another one |
| `outputDir` | `public/_tasty` | Where the file goes |
| `publicPath` | From `outputDir` | The URL of that folder, such as `/assets/tasty`. Required when `outputDir` is not in `public` |
| `enabled` | `true` | `false` writes no file and leaves the Next.js config as it is |

- In `next dev`, there is no file, and the CSS stays in the page. So an edit of the configuration shows after a reload.
- The name of the file has a hash of its content: `tasty.shared.1a2b3c4d5e6f.css`. A Next.js server sends it with a cache time of one year. For a static export, set the cache headers at your host.
- Files of older builds stay in the folder, so pages of the last build work during a deployment. Delete the folder when you don't need them.
- `url()` in this CSS must be absolute, root-relative, a data URL or only a fragment, such as `url(#mask)`. The build fails for a URL relative to the page, such as `url(../fonts/brand.woff2)`.
- If your Next.js config is a function, call the wrapper inside of it: `export default (phase) => withTastyNext({ config })(getConfig(phase))`.

### How it works

- `TastyRegistry` is a client component only because `useServerInsertedHTML` needs one. It still renders on the server, and Server Components can be inside it. The code that only the server needs stays out of the browser.
- It writes the CSS to the stream as `<style data-tastyle-ssr>`, before the HTML that needs it, also for each `<Suspense>` boundary that resolves later. A `<script>` next to it adds the class names to `window.__TASTY__`, and a short key such as `@1kreuzn` for each `@keyframes`, `@font-face`, `@counter-style` and `@function` rule, and for the CSS of each `useGlobalStyles()` and `useRawCSS()` call.
- In the browser, importing `@tastyle/react/ssr/next` reads this list. There is nothing to call.
- Call the style functions and `computeStyles()` while a component renders. At the top of a module, in an event handler or after an `await` there is no registry to find: on the server, `computeStyles()` then returns its CSS as `css`, and the CSS of a style function is lost. They are plain functions, so a condition or a loop is fine. So is the callback of `useMemo()`, if you don't [delete unused styles](react-api.md#computestyles) in the browser.
- The CSS of `configure()` comes first, in a tag of its own, so the rules of a page win over it. With `cacheComponents`, it is in the static shell, and a request adds only the CSS of its own part.
- One registry is enough for an app. If a page has more of them, they write to one collector.
- In `next dev`, an edit of the configuration shows after a reload. After you remove something from it, restart the server. With Turbopack in Next.js 15, restart it after each edit: only the first page that you load then has the new values.

### Using Tasty in Server Components

`tasty()`, `computeStyles()` and all style functions work in Server Components, without `'use client'`. Next.js renders these in a separate module graph, without React context, so their CSS does not reach `TastyRegistry`. It goes into `<style>` tags of the elements instead:

- **A `tasty()` element renders the styles of its own classes**, as `<style href precedence="tasty">`. React [moves these tags to the `<head>`](https://react.dev/reference/react-dom/components/style#special-rendering-behavior), keeps one for each class and leaves it in the page. So an element has its styles wherever it renders: in a `<Suspense>` fallback, in the content that replaces it, and after a navigation. Inside an `<svg>`, React leaves the tags where they are, so every shape repeats its own. Style many shapes as a sub-element of the `<svg>`, not as `tasty()` elements.
- **An element and its tags are one client component.** So another client component can clone the element, with other props, a `ref` or other children, as component libraries do with an `asChild` or `render` prop. The class names of Tasty are in the `className` of the element, so a clone with another `className` has to include them, as these libraries do. The `type` of the element is that component, not the HTML tag. An element that is `as` a Server Component, such as `Link` of Next.js, can't be cloned: it has its tags next to it. Render it in a client component of your own, and pass that one.
- **Pass a value that comes from data through `tokens`**, not `styles`. React never removes a tag that it moved. So a dashboard that sets a new `width` in `styles` on each refresh adds a tag each time, and every refresh takes longer than the one before. New steps in `useKeyframes()` without a `name` do the same. A token is a custom property on the element and needs no new CSS: see [`tokens` prop for dynamic values](methodology.md#tokens-prop-for-dynamic-values).
- **A custom property, a counter style, a CSS function and the font faces of a family have one definition for the whole app**, also in `@property` and the like in `styles`, and when Tasty infers a type. CSS knows them by their name, and the tags stay after a navigation. Give another definition another name.
- **A style function has no element**, so the next `tasty()` element in the tree renders its CSS. That is true of `useStyles()` too. Render one after the call. An extension of a component from a `'use client'` file doesn't do this: that component writes only its own styles. If a `computeStyles()` call comes first, its `css` has these rules: render it.
- **Global rules stay before that element**, in a `<style data-tasty-rsc>`, so the rules of a page leave with it. These are the rules of `useGlobalStyles()`, `useRawCSS()`, `useProperty()` and `useFunction()`, and of `useKeyframes()` and `useCounterStyle()` with a `name`. That element must not be `<html>` or `<body>`, because React reports the tag there: if yours are `tasty()` elements, call the function in a component inside the `<body>`. In the parent, `:first-child` and `+` see that tag. With `cacheComponents`, Next.js keeps the last pages in the document, hidden, and their global rules still apply: begin the selector with a class that only that page has.
- **Call the functions with global rules outside a `<Suspense>` boundary.** A rule is in the page once, where it was first. If that is a fallback, the rule goes away with it, also when the content calls the function again.
- **Configured globals** (tokens, `@property`, `globalStyles`) are not in these tags. They come from `TastyRegistry`, also on a page without client components, or from the `withTastyNext()` shared stylesheet.

### CSP nonce

Call `configure()` with the nonce in the module that renders `TastyRegistry`, and in `app/layout.tsx` for the Server Components:

```tsx
import { configure } from '@tastyle/react';

configure({ nonce: 'your-nonce-value' });
```

Every `<style>`, `<link>` and `<script>` tag that Tasty renders gets it. The nonce belongs to the server process, like the rest of the configuration, not to one request.

With a nonce, the elements need a `TastyRegistry` above them, also in a page without client components. On the server, React leaves the nonce out of a tag that it moves, so the browser would block it. The registry writes these styles instead, in its own `<style data-tastyle-ssr>` tags.

---

## Astro

```bash
pnpm add @tastyle/astro
```

```ts
// astro.config.mjs
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import { tastyIntegration } from '@tastyle/astro';

export default defineConfig({
  integrations: [react(), tastyIntegration()],
});
```

Components need no change:

```astro
---
// src/pages/index.astro
import Card from '../components/Card.tsx';
import Interactive from '../components/Interactive.tsx';
---

<html>
  <body>
    <Card>Static: its CSS is in the head of the page</Card>
    <Interactive client:load>Island: it writes only new CSS</Interactive>
  </body>
</html>
```

If you call `configure()`, name the module that calls it in the option `setup`:

```ts
// astro.config.mjs
export default defineConfig({
  integrations: [
    react(),
    tastyIntegration({ setup: './src/tasty-setup.ts' }),
  ],
});
```

No page and no island has to import that module then. It runs on the server before a page renders, and in the browser before the first island hydrates. The browser doesn't load it on a page without islands. In a few cases, you still [import it by hand](#import-the-configuration-by-hand).

The integration adds a middleware, which collects the CSS of all components of a page into one `<style data-tastyle-ssr>` in its head, after the CSS of the configuration. A page without components has the CSS of the configuration too. All style functions work. For [islands](https://docs.astro.build/en/concepts/islands/), it also sends the class names and the keys of at-rules, and adds a script that reads them before hydration.

The CSS is in the head, so the middleware sends a page when all of it has rendered. Astro's HTML streaming has no effect then. Put a slow part of an on-demand page in a `server:defer` component.

A partial (`export const partial = true`) brings the CSS of the configuration with it, because the page may not have it. If the page has it too, a configured global style then wins over one of the page with an equal selector. Use a more specific selector in the page.

After a navigation with [`<ClientRouter />`](https://docs.astro.build/en/guides/view-transitions/), the browser reads the list of the new page. An island with `transition:persist` writes its styles again in its next render. Until then, it has only the styles that the server rendered for the new page.

`tastyIntegration()` options:

| Option | Default | Description |
| --- | --- | --- |
| `setup` | - | The module that calls `configure()`: a path from the root of the project that starts with `./`, an alias, a module of a package, such as `@acme/ui/tasty-setup`, or a `URL` |
| `islands` | `true` | `false` sends no JavaScript of Tasty. Use it for a site without `client:*` components |
| `css.mode` | `'inline'` | `'extract'` writes the CSS of prerendered pages [to files](#build-wide-css-extraction) |

- `setup` can be the module that [`setup` in `tasty.config.ts`](configuration.md#setup-the-module-that-calls-configure) names, if it calls `configure()`. A list, or a module that only exports the options, works only there.
- [`tastyVite()`](tasty-static-setup.md#vite), which compiles `tastyStatic()`, takes the configuration itself, not this module. To [share one configuration](tasty-static-setup.md#the-build-config), put the object in a module of its own, as its default export. Import it in this module, and pass its path to the plugin as `configFile`.
- In `astro dev`, an edit of the module reloads the page. After you remove something from it, restart the server.

### Import the configuration by hand

Import the module that calls `configure()` before all that uses Tasty:

- **In a `<script>` of a page or a component**, if it uses Tasty. The option `setup` is only for the server and for islands. With `<ClientRouter />`, import `@tastyle/astro/client` there too, or the styles of the script are lost after a navigation.
- **With [your own middleware](#your-own-middleware)**, which has no option `setup`: first in each page or layout, in each `server:defer` component and in the file of each island.
- **In a site where few islands use Tasty**, or where they wait, as with `client:visible`. The option loads the module, and with it the style engine, up to 65 kB gzipped, as soon as a page with any island opens. To avoid that, leave the option out and do the same as with your own middleware. An island that doesn't use Tasty needs no import.

An island without the import looks right at first, because the server rendered it. Styles that it adds later in the browser have none of your states, recipes and units, and a production build shows no message.

### Without the integration

`tasty()` components also work with no setup, which is enough to try Tasty with plain values. Astro renders each component of a page as a React tree of its own, and each tree starts with a `<style>` tag for its elements. So:

- A component that is on the page twice brings its CSS twice.
- The global CSS of your configuration is missing: tokens, `@property`, `globalStyles` and `@font-face`. So are the [default properties](dsl.md#default-properties) of Tasty: `border: true` and `outline: true` draw nothing, and a `transition` with no duration does not animate.
- The CSS of the style functions is missing.

In development, Tasty [warns about it](#server-rendering-without-a-style-collector-warning) once.

### Build-wide CSS extraction

With `css: { mode: 'extract' }`, the build moves the CSS of prerendered pages to files that the browser caches:

```ts
export default defineConfig({
  integrations: [
    react(),
    tastyIntegration({ islands: false, css: { mode: 'extract' } }),
  ],
});
```

- **Files:** what all pages have in common goes to `tasty.shared.<hash>.css`, and the rest of each page to `tasty.page.<hash>.css`, in Astro's `build.assets` folder. The links respect Astro's `base` and `build.assetsPrefix`.
- **Order:** the shared file comes first, so the styles of a page win over it. `useRawCSS()` comes last, so it is always in the file of the page. In the inline mode, a rule that only one page has can come before a shared one. Use shared styles for defaults, and the styles of a page to override them.
- **Other pages:** development, and pages that render on demand, keep the inline `<style>`.
- **URLs in CSS:** use absolute URLs, data URLs, root-relative ones such as `url(/fonts/brand.woff2)`, or only a fragment, such as `url(#mask)`. The build fails for a URL that is relative to the page, because it would point to another place from a file. With a `build.assetsPrefix` on another origin, it fails for a root-relative URL too. Set Astro's `site`, or Tasty takes every absolute prefix for another origin.
- **Styles that change, with files on another origin:** the browser can't delete a rule from such a file. When the styles of `useGlobalStyles()` or `useRawCSS()` change in an island, the new ones win, but what only the old ones set stays. Set the same properties each time.

### Your own middleware

To combine Tasty with other middleware, use `tastyMiddleware()` in place of the integration:

```ts
// src/middleware.ts
import { sequence } from 'astro:middleware';
import { tastyMiddleware } from '@tastyle/astro';

export const onRequest = sequence(tastyMiddleware(), myOtherMiddleware);
```

- For islands, import `@tastyle/astro/client` in each of them. For a site without islands, use `tastyMiddleware({ transferCache: false })`, which sends no class names.
- List `@tastyle/react` in the app itself, even if only a linked workspace package imports it. Otherwise the build bundles a second copy of Tasty for that package, and the middleware doesn't see its configuration. `tastyIntegration()` needs no such care.
- `tastyMiddleware()` can't extract CSS to files.

### CSP nonce

Call `configure({ nonce: '...' })` in the module that you name in `setup`. The `<style>` and `<script>` tags get it, and the links of the extraction too.

Astro's own option [`security.csp`](https://docs.astro.build/en/reference/configuration-reference/#securitycsp), or `experimental.csp` in Astro 5, allows inline tags by their hash. It doesn't know the tags of Tasty, so the page loses their styles. Do one of these:

- Add the nonce to the policy, as `'nonce-...'` next to `'self'`, in `resources` of both `styleDirective` and `scriptDirective`.
- In a prerendered site without islands, set `islands: false` and `css: { mode: 'extract' }`. The CSS is in files then, and needs no nonce.

Neither allows `style` attributes, which the `tokens` prop writes.

---

## Generic Framework Integration

Create a collector for each request, and render inside `runWithCollector()`:

```tsx
// ── Server ──────────────────────────────────────────────
import {
  createServerStyleCollector,
  runWithCollector,
} from '@tastyle/react/ssr';
import { renderToString } from 'react-dom/server';

const collector = createServerStyleCollector();

const html = runWithCollector(collector, () => renderToString(<App />));

const css = collector.getCSS();
const classNames = collector.getRenderedClassNames();

// Embed in your HTML template:
const fullHtml = `<!DOCTYPE html>
  <html>
    <head>
      <style data-tastyle-ssr>${css}</style>
      <script>(window.__TASTY__=window.__TASTY__||[]).push(...${JSON.stringify(classNames)})</script>
    </head>
    <body>
      <div id="root">${html}</div>
    </body>
  </html>
`;
```

```tsx
// ── Client ──────────────────────────────────────────────
import { hydrateTastyClasses } from '@tastyle/react/ssr/client';
import { hydrateRoot } from 'react-dom/client';

hydrateTastyClasses(); // reads window.__TASTY__
hydrateRoot(document.getElementById('root')!, <App />);
```

These names need no escaping. If you use a [CSP nonce](configuration.md#options), add it to each `<style>` and `<script>` tag, here and in the examples below.

In a module that the browser loads too, import from `@tastyle/react/ssr/client`, which has no server code. `@tastyle/react/ssr` also works in a browser bundle, but `runWithCollector()` throws there.

The render must run inside `runWithCollector()`, or the collector stays empty. `render()` of Svelte does nothing until you read its `body` or `await` it, so do that inside too: `runWithCollector(collector, () => render(App).body)`.

### Streaming SSR

`flushCSS()` and `getRenderedClassNames()` return only what is new since their last call. Write both before each part of the page, or a `<Suspense>` boundary that resolves early shows without its styles:

```tsx
import { Writable } from 'node:stream';
import { renderToPipeableStream } from 'react-dom/server';

const collector = createServerStyleCollector();

const writeStyles = () => {
  const css = collector.flushCSS();
  // The script moves the tag to the head. When the HTML doesn't match what the
  // browser renders, React empties the root, and a tag inside is lost.
  if (css) {
    res.write(
      `<style data-tastyle-ssr>${css}</style><script>document.head.append(document.currentScript.previousSibling)</script>`,
    );
  }

  const classNames = collector.getRenderedClassNames();
  if (classNames.length) {
    res.write(
      `<script>(window.__TASTY__=window.__TASTY__||[]).push(...${JSON.stringify(classNames)})</script>`,
    );
  }
};

// React writes a part of the page at once, but in several chunks, and a chunk
// can end inside of a tag. So collect the chunks, and write them together.
const chunks: Buffer[] = [];
const writePart = () => {
  writeStyles();
  for (const chunk of chunks.splice(0)) res.write(chunk);
};
const body = new Writable({
  write(chunk, _encoding, done) {
    if (chunks.push(chunk) === 1) setImmediate(writePart);
    done();
  },
  final(done) {
    writePart();
    res.end('</div></body></html>');
    done();
  },
});

runWithCollector(collector, () => {
  const { pipe } = renderToPipeableStream(<App />, {
    onShellReady() {
      res.write('<!DOCTYPE html><html><head>');
      writeStyles();
      res.write('</head><body><div id="root">');
      pipe(body);
    },
  });
});
```

Here, the server writes `<html>`. If React renders it, as in React Router, the first part begins with `<!DOCTYPE html>`, and a tag before that puts the page in quirks mode. So call only `pipe(body)` in `onShellReady()` and `res.end()` in `final()`, and write the first tags before `</head>`:

```tsx
let isFirst = true;
const writePart = () => {
  // The last `setImmediate()` runs after `res.end()`, and has nothing to write.
  if (!chunks.length) return;

  const html = Buffer.concat(chunks.splice(0)).toString();
  const index = isFirst ? html.indexOf('</head>') : 0;
  isFirst = false;

  res.write(html.slice(0, index));
  writeStyles();
  res.write(html.slice(index));
};
```

In `app/entry.server.tsx` of React Router, `res` is the `PassThrough` stream of the response. In the browser, call `hydrateTastyClasses()` in `app/entry.client.tsx`.

---

## API Reference

### Entry points

| Entry | What it has |
| --- | --- |
| `@tastyle/react/ssr` | `ServerStyleCollector`, `createServerStyleCollector()`, `runWithCollector()`, `getSSRCollector()`, `hydrateTastyClasses()`, and the types `ServerStyleArtifact` and `ServerStyleArtifactKind` |
| `@tastyle/react/ssr/client` | `hydrateTastyClasses()` |
| `@tastyle/react/ssr/next` | `TastyRegistry`. In the browser, importing it reads `window.__TASTY__` |
| `@tastyle/compiler/ssr/next-config` | `withTastyNext()` |
| `@tastyle/astro` | `tastyIntegration()`, `tastyMiddleware()` |
| `@tastyle/astro/client` | Nothing to call: importing it reads `window.__TASTY__` |

`@tastyle/astro/middleware` and the entries that begin with that name are for Astro, which loads the one that `tastyIntegration()` chooses. Don't import them.

### `ServerStyleCollector`

Collects the CSS of one request. Create it with `createServerStyleCollector(namePrefix?)`. The `namePrefix` is for the class names of this collector, in place of the [configured one](configuration.md#name-prefix).

| Method | Description |
| --- | --- |
| `getCSS()` | All the CSS, as the text of a `<style>` tag |
| `flushCSS()` | The CSS that is new since the last call, for streaming |
| `getRenderedClassNames()` | What is new since the last call: the class names, and a key that starts with `@` for each at-rule except `@property`, and for the CSS of each `useGlobalStyles()` and `useRawCSS()` call. Push each batch to `window.__TASTY__` |
| `getArtifacts()` | The same rules as `getCSS()`, as a list of objects with an `id`, an `order`, a `kind` and the `css`. A `kind` is `property`, `font-face`, `counter-style`, `function`, `raw`, `global`, `chunk` or `keyframes` |

Tasty calls the methods that add CSS. An integration of your own seldom needs them:

| Method | Description |
| --- | --- |
| `allocateClassName(cacheKey)` | Returns `{ className, isNewAllocation }`. A key always gives the same class name, on the server and in the browser |
| `collectChunk(cacheKey, className, rules)` | The rules of a class. Once for each key |
| `collectKeyframes(name, css)` | A `@keyframes` rule. A different one with the same name replaces it, with a warning in development |
| `collectProperty(name, css)` | A `@property` rule, by its CSS name, such as `--gap`. The first one stays |
| `collectPropertyTypes(rules)` | A `@property` rule for each custom property whose type a value in `rules` shows. A definition [wins over it](dsl.md#properties-property). Nothing with `autoPropertyTypes: false` |
| `collectFontFace(key, css)` | A `@font-face` rule. Once for each key |
| `collectCounterStyle(name, css, options?)` | A `@counter-style` rule. The first one stays, and a different one gives a warning in development. With `{ weak: true }`, as for `configure()`, it gives way to another one |
| `collectFunction(name, css, options?)` | A CSS `@function` rule, in the same way |
| `collectGlobalStyles(key, css, replace?)` | The CSS of `useGlobalStyles()`. The first one with a key stays, unless `replace` is on: then the last one does |
| `collectRawCSS(key, css, replace?)` | The CSS of `useRawCSS()`, in the same way. It comes last, and its `@import` rules come first |
| `collectInternals(options?)` | The styles of `configure()`: `@property`, the `:root` tokens and presets, `@font-face`, `@counter-style`, `@function` and `globalStyles`. Once for each request, with the first style. `{ defer: true }` waits for that style, or until the CSS is read |

### `runWithCollector(collector, fn)`

Runs `fn` and returns what it returns. Everything that renders in `fn`, also after an `await`, writes its CSS to `collector`. It throws where there is no `AsyncLocalStorage`, such as in a browser.

### `hydrateTastyClasses(classes?)`

Marks the names from `getRenderedClassNames()` as written, so that the browser doesn't write their CSS again. Without an argument, it reads `window.__TASTY__`. Call it before `hydrateRoot()`.

---

## Troubleshooting

### Styles flash on page load (FOUC)

The HTML has no CSS. Check that the root layout has `TastyRegistry` (Next.js), or that the Astro config has `tastyIntegration()`.

### Hydration mismatch warnings

A class name is a hash of the styles, and the names that `useKeyframes()` and `useCounterStyle()` generate are hashes of the rule. So the order of rendering doesn't change them, but the configuration does. If they differ, the server and the browser don't configure Tasty in the same way: call the same `configure()` on both, with the same `namePrefix`, `recipes`, `units`, `handlers`, and the `propHandlers` and `baseStyleProps` of [plugins](plugins.md).

It is safe to pass the full configuration on both sides: global CSS that the server wrote is not written again.

### Styles duplicated after hydration

- **All classes are written again.** The browser didn't get the class names. In a setup of your own, call `hydrateTastyClasses()` before `hydrateRoot()`, and check the script: `push(...classNames)` adds each name, and `push(classNames)` adds one list that matches no class. In Astro with your own middleware, import `@tastyle/astro/client` in the islands.
- **The global CSS of `configure()` is written again.** Tasty skips it when the page has a `<style>` or `<link>` with the attribute `data-tastyle-ssr`. Add the attribute to your own tag.
- **A second `<style>` element is normal.** It has the styles that only the browser rendered, and `useRawCSS()` has one of its own, after all others. The first one also has the client components' own copy of a rule that a Server Component defines under a name you chose, such as `@font-face`, because another rule with that name can come after the one from the server. Don't remove the server's tags after hydration, nor the `<style data-precedence="tasty">` tags of [Server Components](#using-tasty-in-server-components): the browser doesn't write the classes again that are there before its first style.

### `runWithCollector() needs AsyncLocalStorage`

It runs in a browser bundle, or in a server runtime without `node:async_hooks`. Call it on the server. In the browser, call `hydrateTastyClasses()`.

### "Server rendering without a style collector" warning

Tasty rendered on a server, and found no collector: the Next.js or Astro integration is missing, or a style function ran outside the render of a component. Only the CSS of `tasty()` elements arrives, in inline `<style>` tags. Configured globals (tokens, the default `@property` set, `globalStyles`, `@font-face`) and the CSS of the style functions are not emitted, and `useId()` in a client component gives other ids on the server than in the browser. Add the integration for your framework.
