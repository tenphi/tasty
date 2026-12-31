# Style markup outside your component tree

Use a selector when the app owns the container but another tool produces the markup. Scope it to that container. For a component you control, prefer [parts](parts.md).

## Stable rules

Merge selectors into the existing setup before the first style runs. Tasty emits configured globals on first use. Check the [rendering path](setup.md) if the page has no Tasty components.

```ts
import { configure } from '@tastyle/react';

configure({
  globalStyles: {
    '.receipt h2, .receipt h3': { blockMargin: '2x 1x' },
  },
});
```

## Temporary rules in the browser

```ts
import { useGlobalStyles } from '@tastyle/react';

export function setPrintPreview(active: boolean) {
  useGlobalStyles(
    '.receipt',
    active ? { padding: '3x', border: '#current' } : {},
    { id: 'receipt-preview' },
  );
}
```

`useGlobalStyles` is a plain function, not a React hook: an event handler can call it too. One `id` owns one slot per [root](roots.md). With no ID the selector owns it. Reuse the ID to replace the rule. Pass `{}` to clear it on close or unmount. Independent owners need distinct IDs. On a server, calls without an ID never replace each other, and `{}` clears nothing.

Toggle twice. Expect the headings to keep their margins, preview styles to disappear on close and other sections to stay unchanged. For prewritten CSS, [`useRawCSS`](../react-api.md#userawcss) without an ID keeps rules permanently.
