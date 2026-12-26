# Animate a repeating state

For a single change of state use a [transition](motion.md). For multiple steps define `@keyframes` alongside the property that uses it. Keep the resting state visible.

```tsx
import { tasty } from '@tastyle/react';

export const SyncDot = tasty({
  as: 'span',
  styles: {
    display: 'inline-block',
    '@keyframes': {
      syncPulse: {
        '0%, 100%': { opacity: '1' },
        '50%': { opacity: '.45' },
      },
    },
    animation: {
      _: 'none',
      pending: 'syncPulse 1.2s ease-in-out infinite',
      '@media(prefers-reduced-motion: reduce)': 'none',
    },
  },
});
```

Render `<SyncDot mods={{ pending: true }}>Syncing</SyncDot>`. Verify opacity varies. Clear `pending` or enable reduced motion. In either case check `animation-name: none` and a readable label. Keep the motion branch last so it also wins during pending.

- Write each step as a styles object. A step written as a CSS string is ignored.
- Names are case-sensitive. Tasty rewrites a local name and its references together. Inspect the emitted name instead of copying a hash.
- Share steps via `configure({ keyframes })`. Local definitions win. For an imperative rule [`useKeyframes`](../react-api.md#usekeyframes) returns the resolved name. If its steps change, give each owner a distinct stable `name`.
- For missing rules check the reference in `animation` or `animationName` and the [target root](roots.md). [Resolution](../dsl.md#keyframes)
