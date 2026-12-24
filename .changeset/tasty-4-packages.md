---
'@tastyle/react': major
'@tastyle/core': major
'@tastyle/compiler': major
'@tastyle/astro': major
'tastyle': major
---

Tasty 4 has new packages, clearer state keys and fewer old forms. Most of the generated CSS is the same as in `@tenphi/tasty` 3. Tasty 3 and 4 can run on one page, so a large project can move in parts.

**To upgrade, follow the [migration guide](https://github.com/tenphi/tasty/blob/main/packages/tastyle/docs/migration-v4.md).** Run `npx tastyle migrate` before you install Tasty 4. It renames the packages and the state keys, and lists most of what is left to you.

**The packages**

- `@tastyle/react` is what a React app installs, also for server rendering and Next.js.
- `@tastyle/compiler` extracts CSS at build time: `tastyStatic()`, the Babel plugin and the Next.js wrappers.
- `@tastyle/astro` is the Astro integration.
- `@tastyle/core` is the engine. It works without React.
- `tastyle` has the command line, whose command was `tasty`, and the documentation. `@tastyle/react` brings it.

**You need** React 19 and Node.js 22. A Next.js app needs Next.js 15.1, or 15.3 to extract CSS with Turbopack.

**What to change in your code**

- In a state map, `_` is the default state, and `__` applies under every state. They were `''` and `_`. The command renames them, but not in code that reads the keys.
- `fill` takes one color: `'#surface+#dark.04'`, not `'#surface #dark.04'` or `'#dark 4%, #surface'`.
- Components are functions: write `useState(() => Button)`, and check code that calls any function it gets.
- `background` no longer removes the other `background*` styles.
- `transition: 'fill'` is only the color. For the image, add `image`.
- A longhand wins over its shorthand in any order, such as `overflowX` over `overflow`. To drop an inherited one, write `overflowX: null`.
- URLs, strings and names keep their capitals. `url(/img/Hero.PNG)` no longer loads `hero.png`.
- A number in `lineHeight` is a ratio. Write `'20px'`, not `20`.
- A keyframes step is an object: `{ opacity: 0 }`, not `'opacity: 0'`.
- `useProperty()` and `'@property'` take `'$size'`, not `'--size'`.
- A custom handler for several styles needs `defineHandler()`. One for `fill` no longer replaces `image` and the `background*` styles.
- `configure()` does nothing after `useGlobalStyles()` or `injectGlobal()`. It throws an error for a preset with the name `normal`.
- `withTastyZero()` gives the CSS to Next.js. Remove `output` and `public/tasty.css`, and start each path in `url()` from the root. A page gets the rules of the files it uses.
- `tastyStatic()` stops the build when a key is a variable.
- HTML that your own server writes needs `data-tastyle-ssr`, not `data-tasty-ssr`.
- Class names and generated names of keyframes are different, also in snapshots.
- Old options and internal exports are gone: [what to use instead](https://github.com/tenphi/tasty/blob/main/packages/tastyle/docs/migration-v4.md#removed-exports-and-options).

**What gets better**

- **Server Components in Next.js** keep their styles when a `<Suspense>` fallback or another page had them first. A client component can clone them (`asChild`). A page with only Server Components has your tokens and global styles. It loads less than 1 kB of Tasty, not 48 kB, if you [configure only the server](https://github.com/tenphi/tasty/blob/main/packages/tastyle/docs/ssr.md#configure-only-the-server).
- **Style functions in Next.js**, such as `useGlobalStyles()`, no longer write to the page of another request.
- **`withTastyZero()`** no longer loses rules, and `tastyStatic()` works in every file of the Pages Router.
- **Hydration:** the server and the browser write the same `@property` rules and generated names, and keep the same one of two rules with one name.
- **Values that did nothing now work:** `inherit` and the like in every style, `fill: 'none'`, `border: 1`, `transition: 'maxHeight 200ms'`, `[title='a"b']`, and capitals in keywords and in your own functions and units.
- **Class names:** two different styles no longer get one class, as `width: '2rem'` and `width: '40em'` did.
- **`tastyStatic()`** keeps `@starting` values, `'@property'` rules and every call with the same selector. It takes `as const` and `satisfies Styles`, and you can import it under another name.
- **Shadow DOM:** states of the host work, custom properties can transition, and a root keeps its styles while its host is out of the page.
- **React Aria:** a function as `className` works in a component with `styles`.
- **Types** pass with `skipLibCheck: false`, and a library can publish types made of any documented function.
- **Development warnings** also show in Vite apps.
- **Smaller fixes:** Tasty loads where the browser denies `localStorage`, as in a sandboxed iframe. A state with the value `undefined` no longer changes other elements. `@starting` can have the value of `__`. `animationName` finds keyframes such as `Reverse`. `qaVal={0}` works, and `tastyDebug.css('global')` logs its CSS.
