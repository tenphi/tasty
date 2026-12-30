# Diagnose CSP blocks

Inspect the response policy and the browser violation. Identify the blocked style tag, attribute, stylesheet or hydration script. Keep the app’s policy intact.

## Browser entry

Use the nonce supplied by the app for this response. Configure the browser runtime before generating styles, including side effects of imports.

```ts
import { configure } from '@tastyle/react';

export function startStyles(nonce: string) {
  configure({ nonce });
}
```

Run this before importing a module that renders or injects CSS. Nonces on style elements do not authorize `style` attributes. Inspect the actual HTML when passing dynamic tokens. [Style policy](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/style-src) · [Attributes](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/style-src-attr)

## Server

- Use the application's fresh, unpredictable nonce per response. For [custom SSR](server.md), pass it to the template for the collected style tag and any inline scripts, consistent with the relevant directives.
- Tasty configuration is shared within a module instance. Never rotate `configure({ nonce })` per request in a shared server process. In Next.js, configure the nonce for Server Components too, and render them inside a `TastyRegistry`: on the server, React drops the nonce from the `<style>` tags it moves, so the registry writes them. For [Next.js](next.md) or [Astro](astro.md) check the actual tags from the integration. If request isolation is unavailable, choose a compatible delivery path such as [external CSS](node.md).

Compare two fresh responses. Check the nonce on each tag via the DOM `.nonce` property, load with JavaScript off, then trigger a client-only style. Verify computed styles and the absence of CSP violations in both phases.
