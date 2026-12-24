# Wire Next.js App Router

Identify runtime `tasty()` components and build-time `tastyStatic()` calls separately. A project can use both.

## Runtime

Import the same [setup](setup.md) from the root layout and this client module before rendering. Keep setup safe for both environments. Next.js loads Server Components in a separate module graph.

```tsx
// app/registry.tsx
'use client';

import './tasty-setup';
import { TastyRegistry } from '@tastyle/react/ssr/next';
import type { ReactNode } from 'react';

export function Registry({ children }: { children: ReactNode }) {
  return <TastyRegistry>{children}</TastyRegistry>;
}
```

```tsx
// app/layout.tsx
import './tasty-setup';
import { Registry } from './registry';
import type { ReactNode } from 'react';

export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="en"><body><Registry>{children}</Registry></body></html>;
}
```

If many pages have no client component with Tasty, [configure only the server](../ssr.md#configure-only-the-server) in the registry: its setup import loads the style engine on every page. Preserve existing providers. The registry streams client-component CSS and globals. In Server Components each `tasty()` element brings its own styles, and React moves them to `<style data-precedence="tasty">` in the head for good, so pass values from data via [`tokens`](tokens.md), not `styles`. Don't pass a `tasty()` element that is `as` a Server Component, such as `Link`, to an `asChild` or `render` prop: it comes with its `<style>` tags as siblings. A standalone style call in that graph needs a subsequent `tasty()` render to emit its CSS. Call the ones with global rules, such as `useGlobalStyles()`, outside a Suspense boundary. For shared globals see [`withTastyNext`](../ssr.md#optional-shared-globals-stylesheet).

## Static extraction

For `tastyStatic` use [`withTastyZero`](../tasty-static-setup.md#nextjs) from `@tastyle/compiler/zero/next`. It writes no CSS file: Next.js bundles the CSS with each page, so add no import for it. Install `@tastyle/compiler` in `dependencies`: `next start` loads `next.config` too. Check Babel peers and `babel-loader`. For Turbopack use serializable options and a file-based config with `jiti` when needed.

Run a production build. Check a server component and a client component before JavaScript, then hydrate, navigate and trigger a new style. [Hydration checks](hydrate.md) · [CSP](csp.md)
