# Generate CSS in Node

Use `@tenphi/tasty/zero` when a build script should produce a stylesheet for HTML or any framework. Requires Node 20+. This path needs no React, Babel or browser runtime. For `tastyStatic()` calls in application code use the [Babel setup](static.md).

On Node 20.6+ the [CLI](check.md) works without React. To share settings, default-export a plain options object, point `tasty.config.mjs` at it via `setup`, and pass it to `/zero`’s `configure()` in the build. Keep the build script itself out of `setup`.

## Build

Use the build package’s manager. In an empty directory create `package.json` first (`pnpm init`). If Tasty is only a build tool, install it with `pnpm add -D @tenphi/tasty`. Skip installation if already present.

Save as `build-css.mjs` next to the HTML file.

```js
import { writeFileSync } from 'node:fs';
import {
  configure,
  extractConfigProperties,
  extractStylesForSelector,
} from '@tenphi/tasty/zero';

// Optional. Reuse the project's units if provided.
configure({ units: { u: '4px' } });

const tokens = { '#accent': 'oklch(48% 0.15 270)' };
const css = [
  ...extractConfigProperties().map(({ css }) => css),
  extractStylesForSelector(':root', tokens).css,
  extractStylesForSelector('.receipt', {
    padding: '4u',
    border: '#accent',
    radius: '1r',
    opacity: { '': '1', pending: '.6' },
  }).css,
].join('\n');

writeFileSync(new URL('./receipt.css', import.meta.url), css);
```

Run `node build-css.mjs` before serving or copying static files. Link the output in the page head and apply the class in the body.

```html
<link rel="stylesheet" href="./receipt.css">
<article class="receipt">Order 42</article>
<article class="receipt" data-pending>Order 43</article>
```

## Verify

- The file contains `@property` rules, a `:root` definition of `--accent-color` and a `.receipt` rule. With JavaScript off, expect 16px padding, a 1px accent border and 6px corners. Only the receipt with `data-pending` should dim to 60% opacity.
- For existing projects reuse their tokens. Emit the property registrations once per stylesheet. Emit token values explicitly, even when using build configuration.
- Use [viewport or container queries](responsive.md) in selector styles. Pass `units`, `states` and `recipes` together. Each `/zero` `configure()` replaces the previous build config. Keep runtime setup in another process. For merging styles or writing chunked output see the [programmatic API](../tasty-static-setup.md#programmatic-api).
