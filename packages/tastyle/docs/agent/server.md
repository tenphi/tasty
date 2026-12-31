# Serve React styles on the first response

Determine who renders the tree. Load matching setup on server and client before styles run. Keep each collector scoped to one request.

## Framework integration

- **Next.js App Router** — Wrap the app in `TastyRegistry` from `@tastyle/react/ssr/next` through a client wrapper in the root layout. [Registry and server components](next.md)
- **Astro** — With `@astrojs/react` install `@tastyle/astro` and add its `tastyIntegration()` to the integrations. It handles island hydration by default. [Modes](astro.md)
- Both integrations handle class registration. Use the manual path below only for a custom renderer.

## Custom React renderer

On Node 22+ with `AsyncLocalStorage`, render inside the collector scope. Both `tasty()` and [`useStyles()`](runtime.md#react) find the active request collector.

```tsx
import { renderToString } from 'react-dom/server';
import type { ReactElement } from 'react';
import { createServerStyleCollector, runWithCollector } from '@tastyle/react/ssr';

export function renderPage(app: ReactElement) {
  const collector = createServerStyleCollector();
  const html = runWithCollector(collector, () => renderToString(app));
  return {
    html,
    css: collector.getCSS(),
    classes: collector.getRenderedClassNames(),
  };
}
```

Use the framework’s serializer to send `classes` as page data. Put `css` in a `<style data-tastyle-ssr>` in the head and `html` inside the mount node. Apply the project’s [CSP nonce](csp.md) where required.

```tsx
import type { ReactElement } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { hydrateTastyClasses } from '@tastyle/react/ssr/client';

export function start(root: HTMLElement, app: ReactElement, classes: string[]) {
  hydrateTastyClasses(classes);
  return hydrateRoot(root, app);
}
```

For [streaming](../ssr.md#streaming-ssr), flush new CSS with `flushCSS()` and send each new batch of names. When React renders `<html>` itself, as in React Router, put the first batch before its `</head>`. `getRenderedClassNames()` consumes that batch. It has the class names and, for each at-rule, a key that starts with `@`: send both.

Test two requests with different components, then load with JavaScript off and on. Expect styled HTML, isolated classes and no duplicate rules on hydration. [Diagnose failures](hydrate.md)
