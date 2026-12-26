# @tastyle/astro

The Astro integration of [Tasty](https://github.com/tenphi/tasty#readme). It collects the CSS of each page on the server, hydrates React islands, and can extract the CSS of prerendered pages to files.

```sh
npm install @tastyle/astro @tastyle/react
```

```js
// astro.config.mjs
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import { tastyIntegration } from '@tastyle/astro';

export default defineConfig({
  integrations: [react(), tastyIntegration()],
});
```

If you call `configure()`, name the module that calls it: `tastyIntegration({ config: './src/tasty-config.ts' })`. No page and no island has to import it then.

[Astro in the documentation](https://github.com/tenphi/tasty/blob/main/packages/tastyle/docs/ssr.md#astro)
