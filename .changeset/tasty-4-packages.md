---
'@tastyle/react': major
'@tastyle/core': major
'@tastyle/compiler': major
'@tastyle/astro': major
'tastyle': major
---

Tasty 4 has new package names and clearer state keys. Most of the generated CSS is the same as in `@tenphi/tasty` 3. Tasty 3 and 4 can run on one page, so a large project can move in parts.

**To upgrade, follow the [migration guide](https://github.com/tenphi/tasty/blob/main/packages/tastyle/docs/migration-v4.md).** Run `npx tastyle migrate` before you install Tasty 4. It renames the packages and the state keys, rewrites the styles that Tasty 4 reads in another way, and lists most of the other places to change. Then run the linter, and look at the warnings in development.

**The packages**

- `@tastyle/react` is for React apps, also with server rendering and Next.js.
- `@tastyle/compiler` extracts CSS at build time: `tastyStatic()`, the plugins for Vite and Babel, and the Next.js wrappers.
- `@tastyle/astro` is the Astro integration.
- `@tastyle/core` is the engine. It works without React.
- `tastyle` has the documentation and the command `tastyle`, which was `tasty`. It comes with `@tastyle/react`.

**You need** React 19 and Node.js 22. A Next.js app needs Next.js 15.1, or 15.3 to extract CSS with Turbopack.

**What to change in your code**

- The default state is `_`, not `''`: `fill: { _: '#white', hovered: '#gray' }`. The key for a value that always applies is `__`, not `_`. The command renames both, but not in code that reads the keys.
- In a state, `&` comes before `|`, `^` and the comma, as in JavaScript: `a | b & c` is `a | (b & c)`. The command adds parentheses, so your states keep their meaning, but not in a state that your code joins, such as `` `${state} & open` ``.
- Tasty ignores a state key that it can't read, such as `hovered focused` with no operator or `@media(w < 600)` with no unit, and warns. Tasty 3 could apply the value in other states. An alias can't have a name of Tasty or CSS, such as `@layer`.
- In a map of states, `hovered: undefined` is as if you didn't write it, and `null` removes the state of the base. For a state with no value, write `false`. In every style, `''` is no value too. [All values](https://github.com/tenphi/tasty/blob/main/packages/tastyle/docs/dsl.md#resetting-properties-with-null-and-false)
- A selector is not a key of a styles object. In place of `'&::before': { … }`, write `Before: { $: '&::before', … }`. In `$`, a space means "inside", as in CSS: for an `h1` with a class, write `h1.active`, not `h1 .active`.
- Sub-elements inside sub-elements, and the recipes in one `recipe`, merge by the same rules as all styles: a map without `_` extends the one before it.
- `paddingTop`, `maxWidth` and the like set only their side or limit. To reset the others too, write `padding: '2x top'` or `width: 'max 10x'`.
- A word that a style doesn't know gives a warning, not the default of the style. The word `longhand` is gone: write `padding: '2x inherit'`.
- In `transition`, the first time is the duration and the second is the delay: `'fill ease-in 0.1s'` takes 0.1 seconds. In `border: '2bw dashed, #red top'`, the top side is `2bw dashed` too.
- `fill` takes one color: `'#surface+#dark.04'`, not `'#surface #dark.04'` or `'#dark 4%, #surface'`.
- Components are functions: write `useState(() => Button)`, and check code such as `typeof icon === 'function'`.
- `background` no longer removes the other `background*` styles.
- `transition: 'fill'` is only the color. For the image, add `image`.
- A style wins over the one that its name starts with, in any order: `overflowX` over `overflow`. To drop the `overflowX` of a base component, write `overflowX: null`.
- In the same way, a plain CSS property and a logical style win over the style that also sets them: `borderRadius` over `radius`, `inlinePadding` over `padding`.
- URLs, strings and names keep their capitals. `url(/img/Hero.PNG)` no longer loads `hero.png`.
- A number in `lineHeight` is a ratio. Write `'20px'`, not `20`.
- A keyframes step is an object: `{ opacity: 0 }`, not `'opacity: 0'`.
- `useProperty()` and `'@property'` take `'$size'`, not `'--size'`.
- A custom handler for several styles needs `defineHandler()`. One for `fill` no longer replaces `image` and the `background*` styles.
- Call `configure()` before `useGlobalStyles()` and `injectGlobal()`. No preset can have the name `normal`.
- With `withTastyZero()`, remove the option `output` and the file `public/tasty.css`, and start each path in `url()` from the root. A page gets only the rules of the files it uses.
- `tastyStatic()` stops the build when a key is a variable, or when the file in `configFile` has no default export.
- HTML that your own server writes needs the attribute `data-tastyle-ssr`, not `data-tasty-ssr`.
- Class names and generated names of keyframes are new. Update your snapshots.
- Some options and exports are gone: [what to use instead](https://github.com/tenphi/tasty/blob/main/packages/tastyle/docs/migration-v4.md#removed-exports-and-options).

**What gets better**

- **Server Components in Next.js** keep their styles when a `<Suspense>` fallback or another page had them first, and their state on `router.refresh()`. A client component can clone them (`asChild`). A page with only Server Components loads less than 1 kB of Tasty, not 48 kB, if you [configure only the server](https://github.com/tenphi/tasty/blob/main/packages/tastyle/docs/ssr.md#configure-only-the-server).
- **Style functions in Next.js**, such as `useGlobalStyles()`, no longer write to the page of another request.
- **`withTastyZero()`** no longer loses rules, and `tastyStatic()` works in every file of the Pages Router. In `next dev --webpack`, an edit of the config shows without a restart.
- **Hydration:** the server and the browser write the same `@property` rules and generated names. When two rules have one name, both keep the same rule.
- **Values that did nothing now work:** `inherit` and `unset` in every style, `fill: 'none'`, `border: 1`, `transition: 'maxHeight 200ms'`, `[title='a"b']`, and capitals in keywords and in your own functions and units.
- **More CSS in the values:** `outline: 'auto'`, `radius: '1r / 2r'`, `border: 'thin'`, `padding: '2x inherit'`, tokens such as `$2xl`, and the states `@media(print)` and `@($size=2x)`.
- **Class names:** two different styles no longer get one class, as `width: '2rem'` and `width: '40em'` did.
- **States about one value:** no rule is lost when a map has `size=big` and `size^=b`, or `@($gap=0px)` and `@($gap)`. `[data-size=""]` and `size` are two states, not one.
- **`tastyStatic()`** keeps `@starting` values, `'@property'` rules and every call with the same selector. A file with a base you extend keeps its other rules. It takes `as const` and `satisfies Styles`, and you can import it under another name.
- **`tastyVite()`** is a new plugin for `tastyStatic()` in Vite and Astro. A build has all the rules, and an edit of a style or of the config shows without a restart.
- **Builds with only the Babel plugin** warn when a bundler can lose rules. In every build with `tastyStatic()`, an error points at the value that is not static.
- **`'@property'`** in a style and `useProperty()` win over a type that Tasty guessed from a value.
- **A token that refers to another one**, as in `$a: '$b'`, gets its type from the styles and the keyframes of the same element. The names and the order of components no longer decide.
- **Astro:** islands keep their styles after a navigation with `<ClientRouter />`. With `tastyIntegration({ setup: './src/tasty-setup.ts' })`, no page and no island has to import the module that calls `configure()`, and what you add or change in it shows in `astro dev` without a restart. A `server:defer` component no longer resets the page's `useGlobalStyles()` to your configuration when it arrives.
- **Shadow DOM:** states of the host work, custom properties can transition, and a root keeps its styles while its host is out of the page.
- **React Aria:** a function as `className` works together with `styles`.
- **Types** pass with `skipLibCheck: false`, and a library can publish types made of any documented function.
- **Colors that CSS can't read**, such as `#dark/50` or `white+#dark.04`, are left out with a warning. A second color in a style that takes one, such as `color`, gives a warning too.
- **Development warnings** also show in Vite apps. The server warns about two `useGlobalStyles()` calls with one selector, because the browser keeps only the last one.
- **Smaller fixes:** Tasty loads where `localStorage` is blocked, as in a sandboxed iframe. A state with the value `undefined` no longer changes other elements. An `@starting` value can equal the `__` value. `animationName` finds keyframes with a name such as `Reverse`. `qaVal={0}` works. An opacity works on every replace token that holds a color, and on a color name with `_`. `content` takes functions and strings with no space between them, such as `counter(a)"."counter(b)`. `shadow` takes a `$name-color`, and `border` and `outline` take one before the width. After `destroy()`, global styles come back too. On a page with a CSP nonce, client components keep their styles after a navigation. With the polyfill for functions, each component gets its own `'@function'`.
