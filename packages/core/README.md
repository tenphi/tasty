# @tastyle/core

The engine of [Tasty](https://github.com/tenphi/tasty#readme): the style language, its compiler to CSS, the injector and the server collector. It works without React.

A React app installs [`@tastyle/react`](https://www.npmjs.com/package/@tastyle/react), which exports everything from here. List `@tastyle/core` yourself, in the same version, when you:

- style elements without React, with `computeStyles()`. In React Server Components take that function from `@tastyle/react`: the one here has no request cache and returns its CSS on every call;
- publish types that use Tasty, such as those of `tasty()` components. With npm, Yarn or another install that puts all packages in one folder, TypeScript writes `import("@tastyle/core")` into them. List it where you list `@tastyle/react`, not only in `devDependencies`: a bundler can copy the types of a development dependency into your package;
- use pnpm and `preserveSymlinks` in `tsconfig.json`. TypeScript can't find core behind `@tastyle/react` then, and reports errors such as `Module '"@tastyle/react"' has no exported member 'CONTAINER_STYLES'`.

Without React, `computeStyles()` writes the CSS to the page and gives you the class name:

```ts
import { computeStyles } from '@tastyle/core';

const { className } = computeStyles({
  padding: '2x',
  radius: '1r',
  fill: { _: '#white', ':hover': '#black.10' },
});

document.querySelector('#card')!.className = className;
```

On a server, wrap the render in `runWithCollector()` of `@tastyle/core/ssr`, as in the [generic integration](https://github.com/tenphi/tasty/blob/main/packages/tastyle/docs/ssr.md#generic-framework-integration).

The entries under `@tastyle/core/internal` are for the other Tasty packages and can change in any release.

[The documentation](https://github.com/tenphi/tasty/blob/main/packages/tastyle/docs/README.md) covers the style language, the configuration and server rendering. Its examples import from `@tastyle/react`.
