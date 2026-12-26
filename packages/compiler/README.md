# @tastyle/compiler

Build-time CSS for [Tasty](https://github.com/tenphi/tasty#readme): `tastyStatic()`, the plugins for Vite, Next.js and Babel that extract it, and an API for build scripts in Node. It is for pages and libraries that need no styling at run time, with or without React.

```sh
npm install -D @tastyle/compiler
```

```ts
import { tastyStatic } from '@tastyle/compiler/static';

const card = tastyStatic({ padding: '4x', radius: '1r', fill: '#white' });

document.querySelector('#card')!.className = card.className;
```

The plugin replaces the call with its class names, and puts the CSS in a file. In Vite:

```ts
// vite.config.ts
import { tastyVite } from '@tastyle/compiler/zero/vite';
import { defineConfig } from 'vite';

export default defineConfig({ plugins: [tastyVite()] });
```

Babel itself, and `jiti` for a config file, are peer dependencies: [what to install for your setup](https://github.com/tenphi/tasty/blob/main/packages/tastyle/docs/tasty-static-setup.md#requirements).

Leave out `-D` in two cases: in a Next.js app, where `next start` loads the `next.config` that imports this package, and in a library built with `mode: 'inject'`, whose published code imports `@tastyle/compiler/static/inject`.

- [Write static styles](https://github.com/tenphi/tasty/blob/main/packages/tastyle/docs/tasty-static.md)
- [Set up the extraction](https://github.com/tenphi/tasty/blob/main/packages/tastyle/docs/tasty-static-setup.md)
