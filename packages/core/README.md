# @tastyle/core

The engine of [Tasty](https://github.com/tenphi/tasty#readme): the style language, its compiler to CSS, the injector and the server collector. It works without React.

A React app installs [`@tastyle/react`](https://www.npmjs.com/package/@tastyle/react), which exports everything from here. List `@tastyle/core` yourself when you:

- style elements without React, with `computeStyles()`. In React Server Components take that function from `@tastyle/react`: the one here has no request cache and returns its CSS on every call;
- publish a package whose type declarations use Tasty: TypeScript writes `import("@tastyle/core")` into them.

The entries under `@tastyle/core/internal` are for the other Tasty packages and can change in any release.

[The documentation](https://github.com/tenphi/tasty/blob/main/packages/tastyle/docs/README.md) covers the style language, the configuration and server rendering. Its examples import from `@tastyle/react`.
