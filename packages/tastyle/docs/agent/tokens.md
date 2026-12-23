# Pass dynamic values and scope colors

Choose by lifetime. For a finite condition use a state map. For a changing number or color keep `styles` static and supply a token per instance.

```tsx
import { tasty } from '@tastyle/react';

const Track = tasty({
  styles: {
    height: '1x',
    fill: '#current.08',
    Bar: { width: '$progress', height: '100%', fill: '#current' },
  },
  elements: { Bar: 'div' },
});

export function Progress({ percent }: { percent: number }) {
  const value = Math.max(0, Math.min(100, percent));
  return (
    <Track
      role="progressbar"
      aria-label="Order progress"
      aria-valuenow={value}
      tokens={{ $progress: `${value}%` }}
    >
      <Track.Bar />
    </Track>
  );
}
```

- `$progress` sets `--progress`. A `#name` token sets `--name-color`. The `tokens` prop accepts single values. Put conditions in `styles` or the [shared setup](system.md).
- For a local brand, pass semantic color tokens on its root. They inherit through the DOM. Forward them to [portals](parts.md).
- `theme="night"` sets `data-theme` on that element. Match it with `theme=night` there. Use `@root(theme=night)` only for an attribute on the document root. Check the project’s actual mode selector.
- Use `replaceTokens` only for parse-time substitution. It bakes the value into CSS.

Render two tracks. Update one from 25 to 75. Its fill width and accessible value should change together, with the same classes and the other instance unchanged.
