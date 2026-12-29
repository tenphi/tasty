# Target a shadow root

Find the styled node’s DOM root after mounting. Document selectors cannot reach inside a shadow tree. For a widget use the client APIs that take `root`. This example imports `@tastyle/react`, so the host app must provide React 19. `computeStyles` alone also comes [without React](runtime.md).

```ts
import { computeStyles, useGlobalStyles } from '@tastyle/react';

export function styleReceipt(root: ShadowRoot, label: HTMLElement) {
  const { className } = computeStyles({ padding: '1x 2x' }, { root });
  const added = className
    .split(' ')
    .filter((name) => !label.classList.contains(name));
  label.classList.add(...added);

  const options = { root, id: 'receipt-headings' };
  useGlobalStyles('h2', { blockMargin: '1x' }, options);
  return () => {
    label.classList.remove(...added);
    useGlobalStyles('h2', {}, options);
  };
}
```

Pass the root containing `label`. Run the returned cleanup when removing the widget. Apply rules again for each new root, even if the class string is identical.

- A portal into the document needs styles there. Recheck inherited token values at its destination.
- `@property` and `@font-face` go to the document, so a type and its initial value reach the whole page. In a page that is not yours, set `configure({ autoPropertyTypes: false })`. The other rules stay in the root.
- `@root()` gives no value in a shadow root, not even the default. Use a token or a style query, such as `@($schema=dark)`.
- Inspect `root.adoptedStyleSheets` as well as local `<style>` tags. For [diagnostics](debug.md), `getCSSTextForNode(label, { root })` from `@tastyle/react` gives the rules.

Test two roots and a matching heading outside. Clear one root's heading rule. Only that heading should change. [Global slots](globals.md)
