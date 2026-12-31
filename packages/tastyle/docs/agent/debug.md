# Inspect a style that compiles but looks wrong

Reproduce the exact state and viewport. Select the failing DOM node. For a sub-element inspect its styled root too. Compare the effective [merged map](override.md) with the browser.

```ts
import { getCSSTextForNode } from '@tastyle/react';

export function inspectFill(node: HTMLElement) {
  const computed = getComputedStyle(node);
  return {
    className: node.className,
    css: getCSSTextForNode(node),
    accent: computed.getPropertyValue('--accent-color'),
    fill: computed.backgroundColor,
  };
}
```

Use a temporary development probe. Replace the token and CSS property with the ones involved. `css` has the rules of every state, also of those that are off, and the rules of all descendants. For a sub-element alone it is empty: pass its styled root. For hydrated classes it is empty too. Check the original `data-tastyle-ssr` and `data-precedence="tasty"` stylesheets or the response before concluding a rule is missing.

1. **Class missing** — Check that the component forwards `className`, or `styles` for a Tasty extension. For [static CSS](static.md) inspect the transformed file.
2. **Selector misses** — A state that is off matches nothing, so its rule is not among the matched ones. Compare real attributes, parent relationship, pseudo-class and active queries. Check higher-priority exclusions. A portal changes ancestry.
3. **Rule matches but loses** — Inspect the winning declaration, inline overrides and CSS order in DevTools. Check that the custom property resolves on this node. A rule without your property had a value that the browser can't read.
4. **Only the first response fails** — Compare [SSR output](hydrate.md). `getCSSTextForNode()` needs a DOM. Use the collector on the server.

Retest with the state on and off, then remove the probe. For shadow roots pass `{ root }` as the second argument. [Debugging styles](../debug.md)
