# @tastyle/compiler

Build-time CSS for [Tasty](https://github.com/tenphi/tasty#readme): `tastyStatic()`, the Babel plugin that extracts it, wrappers for Next.js, and an API for build scripts in Node. It is for pages and libraries that need no styling at run time, with or without React.

```sh
npm install -D @tastyle/compiler
```

Leave out `-D` in two cases: in a Next.js app, where `next start` loads the `next.config` that imports this package, and in a library built with `mode: 'inject'`, whose published code imports `@tastyle/compiler/static/inject`.

- [Write static styles](https://github.com/tenphi/tasty/blob/main/packages/tastyle/docs/tasty-static.md)
- [Set up the extraction](https://github.com/tenphi/tasty/blob/main/packages/tastyle/docs/tasty-static-setup.md)
