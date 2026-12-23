# Apply a class without a new component

Use this when an existing DOM node or a library accepts a class string. For a reusable React component that forwards `className`, consider [wrapping it](props.md).

## Existing DOM node

Importing `@tenphi/tasty/core` directly in the app loads the React peer. For a project without React, use [Node generation](node.md) or [static extraction](static.md). If the peer is installed, apply all generated classes and preserve unrelated ones.

```ts
import { computeStyles } from '@tenphi/tasty/core';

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
import { useStyles } from '@tenphi/tasty';

export function Total() {
  const { className } = useStyles({ padding: '2x' });
  return <output className={className}>€12</output>;
}
```

For [SSR](server.md), check the response includes matching rules. In [Next.js Server Components](next.md), a subsequent `tasty()` render emits queued styles. Outside a DOM or collector, `computeStyles` can return `css` alongside the class. The class alone cannot display those styles. [Global selectors](globals.md) · [Style functions](../react-api.md#style-functions)
