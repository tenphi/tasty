---
'@tastyle/react': major
'@tastyle/core': major
'@tastyle/compiler': major
'@tastyle/astro': major
'tastyle': major
---

Tasty 4 replaces `@tenphi/tasty` with separate packages. The generated CSS and the class names stay the same, unless a line below says otherwise.

- `@tastyle/react` is what an app installs: `tasty()`, the style functions, `configure()` and server rendering, also for Next.js. It brings `tastyle`: the command line, whose command was `tasty`, and the documentation for AI agents.
- `@tastyle/compiler` holds build-time extraction: `static`, `babel-plugin`, `zero`, `zero/next` and `ssr/next-config` keep their paths. It is a development dependency, except in a Next.js app, where `next start` loads the `next.config` that imports it, and in a published library built with `mode: 'inject'`, whose code imports it.
- `@tastyle/astro` is the Astro integration, `@tenphi/tasty/ssr/astro` before.
- `@tastyle/core` is the engine, `@tenphi/tasty/core` before. It works without React. In React Server Components take `computeStyles()` from `@tastyle/react`: the one in core has no request cache and returns its CSS on every call.

Tasty 4 needs React 19 and Node.js 22.

The published types pass a check with `skipLibCheck: false`. `Element` in the types of a component's sub-elements referred to a value instead of the DOM type, and `CSSProperties` extended itself.

A page where the browser denies `localStorage`, such as a sandboxed iframe, no longer fails to load Tasty.

Classes from `tastyStatic()` keep `@starting-style`. The value of an `@starting` state replaced the normal one before.

Development warnings now show in a Vite app, and with any other bundler that puts `NODE_ENV` into the code but gives the page no `process`. Each one is given once. None is given with `NODE_ENV=test`: a test that expects one sets another `NODE_ENV`, or `localStorage.TASTY_DEBUG` to `'true'`.
