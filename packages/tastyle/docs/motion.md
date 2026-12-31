# Motion

A toast should catch your eye once. A progress indicator may repeat for a minute. Choose a transition or keyframes, then decide what stays visible with reduced motion.

## 1. Transitions

`transition` takes Tasty's semantic names, each covering the CSS properties a Tasty style sets:

```tsx
const Button = tasty({
  styles: {
    fill: { _: '#accent', ':hover': '#accent-hover' },
    outline: { _: '#clear', ':focus-visible': '1ow #focus' },
    transition: 'fill, outline',
  },
});
```

- **Names:** `fill` for the background color, `image` for a background image, `color`, `border`, `radius`, `shadow`, `outline`, `opacity`, `translate`, `rotate`, `scale`, `width`, `height`, `inset`, `preset`, and `theme` for every color, border and shadow at once. Write `'fill'`, not `'background-color'`. [All names](styles.md#transition)
- **Timing:** leave the duration out. Each name then uses its own token, such as `$fill-transition`, or else `$transition`, which is `80ms` until the project's tokens set it. Give a duration only as a token: `'opacity $slow-transition'`.
- **Easing and delay:** `'fill ease-out'`, `'opacity $transition ease-in 50ms'`. The first time is always the duration, so a delay needs a duration before it.
- **The linter** reports a CSS property name that has a semantic one (`tasty/valid-transition`) and a raw duration such as `0.2s` (`tasty/no-raw-transition-duration`).

## 2. Animations

Declare keyframes in the styles of the component, and run them with the CSS `animation` shorthand:

```tsx
const Spinner = tasty({
  styles: {
    '@keyframes': {
      spin: { from: { rotate: '0deg' }, to: { rotate: '360deg' } },
    },
    animation: 'spin $spin-duration linear infinite',
  },
});
```

- Tasty renames local keyframes (`spin` becomes `spin-6kq49h`), so the name works only in the component that declares it. Keyframes for the whole app go in the config. [Keyframes](dsl.md#keyframes)
- Take the duration from a token. `tasty/no-raw-motion-duration` reports a raw one, when the project turns that rule on.
- To change one part of an animation in a state, set its longhand (`animationDuration`, `animationPlayState`): the shorthand resets the parts it leaves out. [`animation`](styles.md#animation)

## 3. Entering and leaving

- **An element that appears**, such as a toast, animates from its `@starting` values: `opacity: { _: '1', '@starting': '0' }` with `transition: 'opacity'`. [`@starting`](dsl.md#starting--entry-animation)
- **A React Aria overlay** (`Popover`, `Modal`, `Tooltip`) sets `entering` while it opens and `exiting` while it closes, and stays mounted until its transitions and animations end:

```tsx
import { Popover as AriaPopover } from 'react-aria-components';
import { tasty } from '@tastyle/react';

const Popover = tasty({
  as: AriaPopover,
  styles: {
    opacity: { _: '1', 'entering | exiting': '0' },
    translate: { _: '0', 'entering | exiting': '0 -.5x' },
    transition: 'opacity, translate',
  },
});
```

## 4. Reduced motion

- **For the whole app**, give the timing tokens a reduced-motion state in the config. Every transition without its own duration follows:

```tsx
import { configure } from '@tastyle/react';

configure({
  tokens: {
    $transition: {
      _: '120ms',
      '@media(prefers-reduced-motion: reduce)': '0s',
    },
  },
});
```

- **For one style**, turn it off with a state: `transition: { _: 'fill, translate', '@media(prefers-reduced-motion: reduce)': 'none' }`, and the same for `animation`. A project often names that state, as `@reduced-motion`; `tasty:config` lists its aliases.
- **Keep the change, drop the movement.** A reduced-motion state can keep `opacity` and drop `translate` and `scale`.
