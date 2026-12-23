# Set up Tasty

Work in the consuming package. Check `package.json`, lockfile, app entry, build scripts and nearest `tasty.config.*`. Follow its package manager. Examples use pnpm.

## Choose a path

- A standalone stylesheet for any framework → [Node generation](node.md).
- Existing `tastyStatic()` calls → [static extraction](static.md). Verify the generated CSS loads.
- Existing DOM nodes with the React peer installed → [runtime classes](runtime.md).
- React on the server → [Next.js, Astro or custom SSR](server.md). Check the first response and hydration.
- React in the browser → steps below.

## React runtime

1. **Existing project** — Trace the module calling `configure()` and the component library’s imports. Reuse that setup and the project’s token names. If a package already supplies them, skip to verification.
2. **Fresh project** — With Node 20+ and React 18 or 19, run `pnpm add @tenphi/tasty` and `pnpm add -D tastyle`, the command line. Import the setup module before any module that generates styles. Keep it loadable in Node for the tools.

```js
// src/tasty-setup.mjs
import { configure } from '@tenphi/tasty';

configure({ tokens: { '#accent': 'oklch(48% 0.15 270)' } });
```

```tsx
// src/Receipt.tsx
import './tasty-setup.mjs';
import { tasty } from '@tenphi/tasty';

export const Receipt = tasty({
  as: 'article',
  styles: { padding: '2x', border: '#accent' },
});
```

3. **Tooling** — Point the package’s validation config at the setup module. Merge with existing lists. The app still needs its own setup import.

```js
// tasty.config.mjs
export default {
  setup: './src/tasty-setup.mjs',
  tokens: ['#accent'],
};
```

[Set up lint](lint.md#first-install) · [Register types](types.md) · [Connect agent tools](tools.md)

## Verify

Run `pnpm exec tastyle config tokens '#accent'` and `pnpm exec tastyle config-sync` for this example. Render `<Receipt>Order 42</Receipt>` and check for a solid accent border. Run project lint, types and build. [Diagnose failures or use harnesspm](check.md)
