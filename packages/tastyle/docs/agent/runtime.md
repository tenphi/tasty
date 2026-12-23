# Apply a class without a new component

Use this when an existing DOM node or a library accepts a class string. For a reusable React component that forwards `className`, consider [wrapping it](props.md).

## Existing DOM node

Add `@tastyle/core` to the app. It works without React. Apply all generated classes and preserve unrelated ones. In React Server Components take `computeStyles` from `@tastyle/react`: the one in core repeats CSS there, because it cannot tell one request from another. To generate CSS before the app runs, use [Node generation](node.md) or [static extraction](static.md).

```ts
import { computeStyles } from '@tastyle/core';

export function markReceipt(node: HTMLElement) {
  const { className } = computeStyles({
    padding: '2x',
    radius: '1r',
    border: '#current',
  });
  node.classList.add(...className.split(' '));
}
```

For [shadow roots](roots.md), supply the target explicitly. Call it after setup when the node is ready. Tasty injects the CSS and tracks usage in the DOM. Avoid saving generated hashes as permanent identifiers. Check the padding and border in a browser.

## React

Call `useStyles` during render. It uses the registry when present and can also find the request collector under `runWithCollector`.

```tsx
import { useStyles } from '@tastyle/react';

export function Total() {
  const { className } = useStyles({ padding: '2x' });
  return <output className={className}>€12</output>;
}
```

For [SSR](server.md), check the response includes matching rules. In [Next.js Server Components](next.md), a subsequent `tasty()` render emits queued styles. Outside a DOM or collector, `computeStyles` can return `css` alongside the class. The class alone cannot display those styles. [Global selectors](globals.md) · [Style functions](../react-api.md#style-functions)
