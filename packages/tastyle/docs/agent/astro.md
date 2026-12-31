# Deliver React styles in Astro

Install `@tastyle/astro` if missing. Merge the integration once into `astro.config.mjs`. Keep the existing React renderer. Remove duplicate manual Tasty middleware when switching to the integration.

```js
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import { tastyIntegration } from '@tastyle/astro';

export default defineConfig({
  integrations: [
    react(),
    tastyIntegration({ setup: './src/tasty-setup.mjs' }),
  ],
});
```

- **Configuration** — `setup` is the module that calls `configure()`. Omit it if there is none. It loads on the server and before the first island hydrates, so remove its imports from pages and islands. A `<script>` that uses Tasty still imports it. On a page with any island it loads the style engine at once. [When to import by hand](../ssr.md#import-the-configuration-by-hand)
- **React islands** — Keep the defaults for `client:*` hydration. Middleware collects server CSS across trees. The integration registers rendered classes before hydration.
- **No hydration** — Use `tastyIntegration({ islands: false })` to omit class transfer and the Tasty client script.
- **Prerendered production pages** — Add `css: { mode: 'extract' }` to the integration options for shared and page stylesheets on Astro 5+. Use root-relative or absolute asset URLs. Shared rules load first. On-demand routes still use inline CSS. [Extraction constraints](../ssr.md#build-wide-css-extraction)
- **`security.csp`** — Astro doesn't hash the tags of Tasty, so the page loses its styles. Add a nonce to the policy, or extract the CSS. [How](../ssr.md#csp-nonce-1)
- **`tastyStatic()`** — It needs [the Vite plugin](vite.md), not the integration. To share the configuration, make it the default export of its own module, import it in the `setup` module and pass its path to the plugin as `configFile`.

Build and serve the output. With JavaScript off check the first paint and the head for `data-tastyle-ssr` or loaded CSS links. With islands enabled check an interaction after hydration. For static-only pages check that Tasty emits no class-transfer script. [Manual middleware](../ssr.md#astro) · [CSP](csp.md)
