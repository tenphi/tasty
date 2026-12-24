# Inspect a style that compiles but looks wrong

Reproduce the exact state and viewport. Select the failing DOM node. For a sub-element inspect its styled root too. Compare the effective [merged map](override.md) with the browser.

```ts
import { tastyDebug } from '@tastyle/react';

export function inspectFill(node: HTMLElement) {
  const { classes, css } = tastyDebug.inspect(node, { raw: true });
  const computed = getComputedStyle(node);
  return {
    classes,
    css,
    accent: computed.getPropertyValue('--accent-color'),
    fill: computed.backgroundColor,
  };
}
```

Use a temporary development probe. Replace the token and CSS property with the ones involved. For hydrated classes, `css` can be empty here. Check the original `data-tastyle-ssr` and `data-precedence="tasty"` stylesheets or the response before concluding a rule is missing.

1. **Class missing** — Check that the component forwards `className`, or `styles` for a Tasty extension. For [static CSS](static.md) inspect the transformed file.
2. **Selector misses** — Compare real attributes, parent relationship, pseudo-class and active queries. Check higher-priority exclusions. A portal changes ancestry.
3. **Rule matches but loses** — Inspect the winning declaration, inline overrides and CSS order in DevTools. Check that the custom property resolves on this node.
4. **Only the first response fails** — Compare [SSR output](hydrate.md). Debug methods need a DOM. Use the collector on the server.

Retest with the state on and off, then remove the probe. For shadow roots pass the target root in the options. [Inspector](../debug.md#inspecttarget-opts-inspectresult)
