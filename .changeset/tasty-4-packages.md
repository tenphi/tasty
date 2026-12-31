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
- In a map of states, `hovered: undefined` is as if you didn't write it, and `null` removes the state of the base. For a state with no value, write `false`. In every style, `''` is no value too, and `true` is the default of the style: `textOverflow: true` is an ellipsis. [All values](https://github.com/tenphi/tasty/blob/main/packages/tastyle/docs/dsl.md#resetting-properties-with-null-and-false)
- In a state, `&` comes before `|`, `^` and the comma, as in JavaScript: `a | b & c` is `a | (b & c)`. The command adds parentheses, so your states keep their meaning, but not in a state that your code joins, such as `` `${state} & open` ``.
- A selector is not a key of a styles object. In place of `'&::before': { … }`, write `Before: { $: '&::before', … }`. In `$`, a space means "inside", as in CSS: for an `h1` with a class, write `h1.active`, not `h1 .active`.
- `paddingTop`, `maxWidth` and the like set only their side or limit. To reset the others too, write `padding: '2x top'` or `width: 'max 10x'`.
- `fill` takes one color: `'#surface+#dark.04'`, not `'#surface #dark.04'` or `'#dark 4%, #surface'`.
- In `transition`, the first time is the duration and the second is the delay: `'fill ease-in 0.1s'` takes 0.1 seconds. `transition: 'fill'` is only the color: for the image, add `image`. In `'border 1s, theme 2s'`, the border takes 2 seconds, but in `'borderTop 1s, theme 2s'`, the top border keeps 1 second: an entry for one property wins over a group.
- In `border: '2bw dashed, #red top'`, the top side is `2bw dashed` too.
- The more exact style wins, in any order: `overflowX` over `overflow`, `alignSelf` over `placeSelf`, a plain CSS property such as `borderRadius` over `radius`, and a logical style such as `inlinePadding` over `padding`. So does a variable that `preset` or `color` also sets, such as `$icon-size`. To drop the `overflowX` of a component that you extend, write `overflowX: null`.
- A number in `lineHeight` is a ratio. Write `'20px'`, not `20`.
- Tasty ignores a state key that it can't read, such as `hovered focused` with no operator or `@media(w < 600)` with no unit, and warns. Tasty 3 could apply the value in other states.
- A word that a style doesn't know gives a warning, not the default of the style. The word `longhand` is gone: write `padding: '2x inherit'`.
- Components are functions: write `useState(() => Button)`, and check code such as `typeof icon === 'function'`.
- Class names and generated names of keyframes are new. Update your snapshots.

These changes are less common:

- URLs, strings and names keep their capitals. `url(/img/Hero.PNG)` no longer loads `hero.png`.
- Sub-elements inside sub-elements, and the recipes in one `recipe`, merge by the same rules as all styles: a map without `_` extends the one before it. In `tastyStatic(base, styles)`, a `recipe` replaces that of the base.
- `background` no longer removes the other `background*` styles.
- A keyframes step is an object: `{ opacity: 0 }`, not `'opacity: 0'`.
- `useProperty()` and `'@property'` take `'$size'`, not `'--size'`.
- An alias can't have a name of Tasty or CSS, such as `@layer`, and no preset can have the name `normal`.
- Call `configure()` before `useGlobalStyles()` and `injectGlobal()`.
- `useRawCSS()` and `injectRawCSS()` win over every other rule of the same weight. A rule of a component weighs as much as two classes. With an `id`, an empty string removes the CSS.
- When the styles of a `useGlobalStyles()` call change, or of `useRawCSS()` with an `id`, they keep their place on the page. They no longer win over a later call that sets the same style.
- A custom handler for several styles needs `defineHandler()`. One for `fill` no longer replaces `image` and the `background*` styles.
- With `withTastyZero()`, remove the option `output` and the file `public/tasty.css`, and start each path in `url()` from the root. A page gets only the rules of the files it uses.
- `tastyStatic()` stops the build when a key is a variable, or when the file in `configFile` has no default export.
- HTML that your own server writes needs the attribute `data-tastyle-ssr`, not `data-tasty-ssr`.
- `tastyDebug`, its types and `configure({ devMode })` are gone. To see CSS, use the browser's DevTools, `getCSSTextForNode(element)` or `tastyle styles`: [why a style looks wrong](https://github.com/tenphi/tasty/blob/main/packages/tastyle/docs/debug.md).
- Some options and exports are gone: [what to use instead](https://github.com/tenphi/tasty/blob/main/packages/tastyle/docs/migration-v4.md#removed-exports-and-options).

**What gets better on a server**

- **Server Components** keep their styles when a `<Suspense>` fallback or another page had them first, and their state on `router.refresh()`. A client component can clone them (`asChild`). A page with only Server Components loads less than 1 kB of Tasty, not 48 kB, if you [configure only the server](https://github.com/tenphi/tasty/blob/main/packages/tastyle/docs/ssr.md#configure-only-the-server).
- **`tasty({ as: Image })`** with `next/image`, or another client component from a CommonJS file, no longer throws in a Server Component.
- **Style functions**, such as `useGlobalStyles()`, no longer write to the page of another request.
- **`cacheComponents` in Next.js:** the page has the CSS of `configure()` once, not three times, so it no longer wins over the global styles of the page.
- **`withTastyNext()`:** an edit of the configuration shows in `next dev` without a restart.
- **The Next.js wrappers** take and return the `NextConfig` type of your version, so a typed `next.config.ts` compiles. A config that is a function or a promise gives an error. Before, it was lost.
- **Hydration:**
  - The server and the browser write the same `@property` rules and generated names. When two rules have one name, both keep the same one.
  - The browser no longer writes the global styles and the at-rules of client components again, so a font that can't be cached doesn't load twice.
  - When `useGlobalStyles()`, `useRawCSS()` with an `id` or a named `useKeyframes()` changes, what the server wrote for it goes away.
- **Raw CSS** comes last on the server too, so a `body { margin: 0 }` no longer moves the page after it loads. An `@import` works in each `useRawCSS()` call.
- **Your tokens and global styles** are on the page also when the server rendered only raw CSS, and in Astro also when it rendered no component.
- **Global styles for a list** with a pseudo-element that a browser doesn't know, such as `'input::-moz-range-thumb, input::-webkit-slider-thumb'`, work on a page from a server and with `tastyStatic()` too.
- **Astro:**
  - With `tastyIntegration({ setup: './src/tasty-setup.ts' })`, no page and no island has to import the module that calls `configure()`.
  - Islands keep their styles after a navigation with `<ClientRouter />`.
  - A page without a `<head>` keeps its doctype first, so the browser doesn't render it in quirks mode.
  - A `server:defer` component no longer resets the page's `useGlobalStyles()` to your configuration when it arrives.
  - A page keeps its `Astro.response.statusText`.
  - With `css: { mode: 'extract' }`, a large site builds faster, and thousands of pages no longer stop the build with "too many open files".
  - The first page that you open in `astro dev` after an install no longer gets two copies of Tasty, also with the Cloudflare adapter.
- **An SVG with its own `<style>`** in a data URL no longer ends the CSS of the page.
- **With a CSP nonce**, all components keep their styles after a navigation and when the content of a `<Suspense>` boundary arrives. In Next.js, the styles of Server Components need a `TastyRegistry` above them then.

**What gets better at build time**

- **`tastyVite()`** is a new plugin for `tastyStatic()` in Vite and Astro.
- **`tastyStatic()`** keeps `@starting` values, `'@property'` rules and every call with the same selector. It writes the rules of a class in the order that a component has, takes `as const` and `satisfies Styles`, and works in every file of the Pages Router. An error points at the value that is not static. A base can come from a path alias such as `#/*`, and the `output` of the Babel plugin can be in a folder such as `src/.styles`.
- **A counter style or a function of a component** wins over the one with the same name in the configuration, whichever file comes later.
- **A URL that is only a fragment**, such as `filter: 'url(#goo)'`, no longer stops a build that extracts CSS in Astro or Next.js.
- **`withTastyZero()`:**
  - It no longer loses rules, nor the default value next to a state such as `@media(600px <= w < 1200px)`.
  - When you edit a base, the files that extend it get its new styles, also in a build that keeps `.next/cache`.
  - Turbopack compiles the app again when you correct a mistake in the `configFile`, install a missing package such as `jiti`, or update Tasty. Before, the error or the old CSS stayed until you deleted `.next`.
  - A generic arrow function `<T>(value: T) => …` or a cast `<Type>value` in a `.ts` file no longer stops the build.
  - With Turbopack in Next.js 15, it no longer runs Babel on every package, which made builds slow or fail. It keeps a Turbopack rule that you have for the same files.
  - With webpack, a rule of another wrapper that uses `babel-loader` no longer keeps your calls from being compiled.

**What gets better in styles**

- **Values that did nothing work now:** `inherit` and `unset` for one side, as in `paddingTop`, `fill: 'none'`, `border: 1`, `gridTemplate: 3`, `gap` in keyframes, and capitals in keywords and in your own functions and units. `transition` takes the name of every style, such as `maxHeight` and `svgFill`.
- **Replace tokens** can have several parts, as in `$ring: '0 0 0 1bw #focus'`, and a custom unit can use tokens and other units.
- **`units` can change a unit of CSS**, such as `px` to `rem`, and tokens such as `$gap` keep their built-in values.
- **A hex color as an `initialValue`** in `'@property'`, `useProperty()` and `configure({ properties })` works. Browsers ignored the rule, so the property could not animate.
- **A type with several options** in a `@function`, such as `'<number> | <percentage>'`, works. Browsers ignored the function. The functions polyfill inlines a fallback with parentheses, such as `($size, $gap)`, and a default that uses another parameter.
- **Color tokens** can have the value of another property, `'#brand': '$app-brand'`, or one with `if()` or `attr()`. `'#line': '#added'` refers to the token `#added`. Before, it was an invalid hex color.
- **A style handler** can return a selector list in `$`, such as `'&::before, &::after'`. Before, only the first one belonged to the element.
- **Empty parts of a value stay**, as in `var(--ring,)` and `borderImage: 'url(a.png) 30 / / 1x'`.
- **Numbers with an exponent**, which JavaScript writes for what is left of a sum: `` `${top}px 2x` `` keeps both values when `top` is `5.5e-17`, and `5.5e-17x` is a length.
- **A value from a user of your app**, such as an address in `url()`, can no longer end its CSS rule and add rules to the page.
- **`height: 'stretch'`** works in Firefox 146 and later.
- **More CSS in the values:** `outline: 'auto'`, `radius: '1r / 2r'`, `border: 'thin'`, `padding: '2x inherit'`, tokens such as `$2xl`, and the states `@media(print)`, `@($size=2x)` and `[title='a"b']`.
- **At-rules in more places:** `@keyframes`, `@property` and the others work in the styles of a sub-element, also from a recipe, and a variant can replace the ones of the component.
- **No mixed-up styles:** a map with `size=big` and `size^=b`, or `@($gap=0px)` and `@($gap)`, loses no rule. `[data-size=""]` and `size` are two states. A map with `:is(a) & hovered` keeps its default value. `width: '2rem'` and `width: '40em'` get two classes.
- **Container queries without a name:** `@($compact)` and `@(w < 600px)` in one map each take their nearest container, not the nearest one that has both.
- **An element without the container** of a query keeps its other states: `hovered` or `@(panel, w < 40x)` applies next to a `@(card, w < 40x)` with the same value, and the default next to `hovered & @(card, w < 40x)`. It also keeps `display: 'flex'` next to `hide: { '@(card, w < 40x)': true }`.
- **Types of custom properties:**
  - `'@property'` and `useProperty()` win over a type that Tasty guessed from a value.
  - A property with values of different types, or with `auto` or `none` next to a length, has no type, so `$h: { _: '0px', open: 'none' }` works. That is also true when the server renders one of two components, and only the browser the other.
  - A value such as `1em` or `light-dark()` has no type, so in a preset or a token it follows the element that uses it. So does a token that refers to it, in any component.
  - A token that refers to another one, as in `$a: '$b'`, gets its type from the styles and the keyframes of the same element, not from the order of components.
- **Global styles:** a map with `@root()` works in `useGlobalStyles('html .card', …)`, and in `'.compact .card'` with the class on `<html>`. It gave no value there, not even the default. With an `id`, `useGlobalStyles()` follows a selector that changes while the styles stay the same.
- **Shadow DOM:** states of the host work, custom properties can transition, and a root keeps its styles while its host is out of the page.

**What gets better in components and tools**

- **Default props:** a component takes a default for the style props, mod props and token props that it lists, as in `tasty({ modProps: ['size'], size: 'large' })`, and for a prop of a `propHandlers` plugin. Before, it became an attribute. In an extension, `styles`, `mods` and `tokens` win over such a default now: `<Title styles={{ preset: 'h2' }} />` for `tasty(Text, { preset: 'h1' })`.
- **A component in `as` with a `variant` of its own**, such as a button of MUI, gets that prop when you define no `variants`. Before, Tasty dropped it. The same for a custom element, and for a mod prop with the name `variant`.
- **React Aria:** a function as `className` works together with `styles`, and one as `style` with `tokens`.
- **TypeScript:**
  - The types pass with `skipLibCheck: false`, and a library can publish types made of any documented function.
  - The types that a library publishes are much shorter for a component that extends another one. Before, TypeScript stopped with an error after six or seven steps.
  - With TypeScript 5 and 6, the first component takes less than a second to check, not about 10, so an editor suggests its props at once.
  - Ten or more components that extend each other, or a hundred names in `TastyNamedColors`, no longer make the check slow or stop it with an error. For each of these names, an editor suggests the opacities `.10` to `.90`. The others still work.
  - A generic component in `as`, such as the `Button` of Mantine or React Bootstrap, takes its props. Before, each of them was an error.
  - `<Card.Title>` is an error when `Card` has no `elements`. Before, it only failed when it rendered. To add a component to another one, use `Object.assign(Card, { Title })`.
  - A list of components, as in `[Small, Large].map((Text) => <Text />)`, type-checks. Before, it took up to a minute and gave an error.
  - A component from `tasty(Base, …)` fits the type `FunctionComponent<Props>` of React.
  - A list in `modProps` needs no `as const`.
  - A recipe in `configure()` takes `@keyframes` and the other at-rules.
  - A component whose props are a union, such as `Accordion.Root` of Radix or a calendar with modes, keeps them in `tasty({ as })`: `collapsible` was an error.
- **Batching:** with `batchInjection: true`, a render that React throws away no longer lets a later layout effect measure an element without its styles. The warning about a missing provider doesn't show when the provider is only further down.
- **Collection of unused styles** no longer takes the styles of a component that is about to come back, as in a `<Suspense>` boundary. `cleanup()` deletes only what an earlier call found unused too.
- **`getCSSTextForNode()`** returns the right rules in jsdom with `forceTextInjection`. Without that option, a shadow root in jsdom gets its styles too.
- **`dispose()`** of `inject()` and `keyframes()` works once, so a second call no longer releases the styles of another caller.
- **Warnings in development** also show in Vite apps. There are new ones:
  - for a quote or a bracket that is not closed. Tasty drops the value, because it would break the CSS after it.
  - for a color that CSS can't read, such as `#dark/50`, `rgb(#dark / .5)` or `'surface'` in the `tokens` prop, for a channel of `okhsl()` that is no number, and for a second color where a style takes one.
  - for more parts than a style takes, such as `align: 'start end'` or `fontSize: '14px / 20px'`.
  - for the name of a property in place of its value, such as `fill: '##purple'`.
  - for `sf` in `minmax()`, where the browser can read only `fr`.
  - for a definition of a property that browsers ignore, such as one with a token in `initialValue`.
  - for keys such as `h1` or `WebkitMask`, which are no styles, and for a size in `font`.
  - for two `useGlobalStyles()` calls with one selector on the server.
- **`tastyle styles`** knows the arguments and variables of a `@function`. With `jiti`, the module in `setup` can have JSX. The commands end when that module leaves a timer running.
- **Restricted pages:** Tasty loads where `localStorage` is blocked, as in a sandboxed iframe.
