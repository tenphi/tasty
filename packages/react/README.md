# @tastyle/react

Tasty for React: a styling engine for design systems. Each style property can hold a map of states, and the last state that matches wins.

```sh
npm install @tastyle/react
```

```tsx
import { tasty } from '@tastyle/react';

const Button = tasty({
  as: 'button',
  styles: {
    padding: '1x 2x',
    radius: '1r',
    fill: { '': '#clear', ':hover': '#black.10', disabled: '#clear' },
  },
});
```

It works in the browser, on the server and in React Server Components, and needs React 19.

- [Getting started](https://github.com/tenphi/tasty/blob/main/packages/tastyle/docs/getting-started.md)
- [All the documentation](https://github.com/tenphi/tasty/blob/main/packages/tastyle/docs/README.md), which this package installs with [`tastyle`](https://www.npmjs.com/package/tastyle)
- [Changelog](https://github.com/tenphi/tasty/releases)
