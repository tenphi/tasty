# Animate entry and respect reduced motion

For a newly displayed element use `@starting`. Keep the final appearance as the default so content stays visible even when the browser ignores the entry rule.

```tsx
import { tasty } from '@tastyle/react';

const Notice = tasty({
  as: 'p',
  styles: {
    opacity: { _: '1', '@starting': '0' },
    translate: { _: '0', '@starting': '0 .5x' },
    transition: {
      _: 'opacity, translate',
      '@media(prefers-reduced-motion: reduce)': 'none',
    },
  },
});
```

- Use Tasty transition names: `fill` for the background color, `image` for the background image. Omit durations to use theme timing. Check project motion aliases before repeating a media query.
- `@starting` supplies the initial frame. To animate an exit, use a behavior that keeps the element mounted through the transition. [Overlay example](../motion.md#3-entering-and-leaving)
- A keyframe animation is independent. Give `animation` its own reduced-motion branch with `'none'`. [Keyframes](keyframes.md)

Set the motion preference before mounting each time.

```tsx
<Notice>Order saved</Notice>
```

Test both settings. In a supporting browser with normal timing, verify a transition settles at full opacity and zero offset. With reduced motion expect the same final state immediately and no transition. [Theme timing](../motion.md#4-reduced-motion)
