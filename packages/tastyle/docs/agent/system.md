# Change shared design tokens and styles

Run `pnpm exec tastyle config` in the target package. Check themes, plugins and affected consumers first.

## Runtime

Merge entries into the existing setup before styles run.

```js
// src/tasty-setup.mjs
import { configure } from '@tastyle/react';

configure({
  tokens: { '#accent': 'oklch(48% 0.15 270)', '$inset': '2x' },
  states: { '@roomy': '@(w >= 640px)' },
  presets: {
    price: { fontSize: '1rem', lineHeight: '1.4', fontWeight: '600' },
  },
  recipes: {
    receipt: { border: '#accent', padding: '$inset', radius: '1r' },
  },
});
```

- Use `tokens` props for instance overrides.
- Keep conditions [local](responsive.md) until shared.
- Presets group typography. Recipes bundle flat styles. Compose recipes at the call site. Omit nested recipes and sub-elements.
- For new properties or units see [extensions](plugin.md).

## Validation

List names for lint. Import the setup separately in the app.

```js
// tasty.config.mjs
export default {
  setup: './src/tasty-setup.mjs',
  tokens: ['#accent', '$inset'],
  states: ['@roomy'],
  presets: ['price'],
  recipes: ['receipt'],
};
```

Run `pnpm exec tastyle config-sync` per package. Check skipped lists and inspect output.

```sh
pnpm exec tastyle styles '{"recipe":"receipt","preset":"price","display":"flex","gap":{"_":"1x","@roomy":"2x"}}'
```

Check for `var(--inset)`, `var(--accent-color)`, price font tokens and a 640px container query. Lint and render. [Resolve drift](check.md#config-drift)
