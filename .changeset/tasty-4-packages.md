---
'@tastyle/react': major
'@tastyle/core': major
'@tastyle/compiler': major
'@tastyle/astro': major
'tastyle': major
---

Tasty 4 replaces `@tenphi/tasty` with separate packages. The generated CSS stays the same, unless a line below says otherwise.

- `@tastyle/react` is what an app installs: `tasty()`, the style functions, `configure()` and server rendering, also for Next.js. It brings `tastyle`: the command line, whose command was `tasty`, and the documentation for AI agents.
- `@tastyle/compiler` holds build-time extraction: `static`, `babel-plugin`, `zero`, `zero/next` and `ssr/next-config` keep their paths. It is a development dependency, except in a Next.js app, where `next start` loads the `next.config` that imports it, and in a published library built with `mode: 'inject'`, whose code imports it.
- `@tastyle/astro` is the Astro integration, `@tenphi/tasty/ssr/astro` before.
- `@tastyle/core` is the engine, `@tenphi/tasty/core` before. It works without React. In React Server Components take `computeStyles()` from `@tastyle/react`: the one in core has no request cache and returns its CSS on every call. A library that publishes types lists core next to `@tastyle/react`, and so does a project that uses pnpm and `preserveSymlinks` in `tsconfig.json`: [the README of core](https://github.com/tenphi/tasty/blob/main/packages/core/README.md) says why.

`npx tastyle migrate` moves an app or a library from Tasty 3: it renames the packages and the state keys, and lists what is left to change by hand.

Tasty 4 needs React 19 and Node.js 22, and in a Next.js app Next.js 15.1.

- Components are functions that take `ref` as a prop, no longer `forwardRef()` objects. `typeof Button` is `'function'`, so code that calls every function it gets as a prop has to look for components first. The type is `TastyFunctionComponent` instead of `ForwardRefExoticComponent`. It fits where `FunctionComponent` or `ComponentType` is asked for.
- A component in React state needs a function around it: `useState(() => Button)` and `setIcon(() => Icon)`. React calls a function that `useState()` or its setter gets.
- A component in `tasty(Component)` or `as` gets a `ref` prop only when a ref is set. It was `null` before.
- Prop handlers see `ref` among the props and can return another one.
- The `displayName` of `tasty({ as: Link })` names the component, `TastyComponent(Link)`. It was `TastyComponent([object Object])` before.

In Next.js, `useGlobalStyles()`, `useRawCSS()`, `computeStyles()` and the other style functions find the `TastyRegistry` of their own request. Below an async Server Component they could write their CSS to the page of another request. `useStyles()` is a plain function now, like the others.

`useKeyframes()` and `useCounterStyle()` without a `name` generate one from the content, the same on the server and in the browser. It was a number in the order of the calls, so with two `TastyRegistry` on a page an element could play the wrong animation, and React could report attributes that don't match. A `name` you give always stays, also in `keyframes()`: another name with the same steps no longer takes its place. `allocateKeyframeName()` and `allocateCounterStyleName()` of `ServerStyleCollector` are gone.

When two rules with different content have one name, the page has the last `@keyframes`, and the first `@counter-style` or `@function`, in server rendering and in Server Components too. Before, the server rendered the first keyframes and the last of the others, so the page changed on hydration. A warning in development names the rule.

A factory with deps in `useKeyframes()` with a `name`, or in `useRawCSS()` with an `id`, no longer runs when the deps for that name are equal, in every render. Before, only the browser skipped it, so the server could send the CSS of a second factory that the page never ran.

In Server Components, content keeps its styles when something else had the same component first: a `<Suspense>` fallback, a root `not-found` page, which Next.js sends with every page, or a page that the user left. `tasty()` renders `<style href precedence="tasty">`, which React moves to the `<head>` and keeps there, in place of a `<style data-tasty-rsc>` before the element. The keyframes, counter styles and font faces of the style functions go there too, unless you gave them a `name`. The global rules of the style functions, and every rule with a configured `nonce`, stay in the `<style data-tasty-rsc>`.

An element of a Server Component also keeps its state on `router.refresh()` when another element above it comes or goes, and a client component that clones it (`asChild`, `render`) gets one element. Before, both failed for the first element with some styles. An element that is `as` a Server Component, such as `Link` of Next.js, can never be cloned now: render it in a client component. It worked before when another element had the same styles first. The `type` of an element in the payload is a component of Tasty, not the HTML tag. A client component without a `TastyRegistry` hydrates without an error and keeps its styles.

React never removes the moved tags. Pass values that come from data through `tokens`, not `styles`, or a page that refreshes often gets a tag for each new value and slows down.

The published types pass a check with `skipLibCheck: false`. `Element` in the types of a component's sub-elements referred to a value instead of the DOM type, and `CSSProperties` extended itself.

A page where the browser denies `localStorage`, such as a sandboxed iframe, no longer fails to load Tasty.

Classes from `tastyStatic()` keep `@starting-style`. The value of an `@starting` state replaced the normal one before.

Two `tastyStatic()` styles with the same `animation` and other steps in `@keyframes` get two classes. They had one, so both played the last animation.

`tastyStatic()` writes the rule for a property that a style defines under `'@property'`. Before, the definition only stopped Tasty from registering the property by its value.

A property that both `configure({ properties })` and a style or `useProperty()` define has the configured definition everywhere, and so have the built-in ones, such as `$gap`. Before, the server used the other one, and so did the browser when a style or keyframes with it came first. Only `tastyStatic()` always had the configured one. A warning in development names the property. Without a configured definition, the first one stays, on the server too, where a type that Tasty inferred could change it.

In a Next.js app, `withTastyZero()` no longer loses rules of `tastyStatic()`. All compiled files shared `public/tasty.css`. Turbopack compiles files in several processes, and each one wrote only the rules that it knew. Next.js could read the file before the last rules were in it, also with webpack. A build with a kept `.next/cache` had old rules, or failed when the file was gone. Now each compiled file imports its own CSS, and nothing is written to your project:

- Remove `output` from the options of `withTastyZero()`. Delete `public/tasty.css` and its line in `.gitignore`.
- A page gets the rules of the files it uses, not of the whole app. Import a file with rules for every page in the root layout.
- Next.js orders the rules as it orders the CSS files that your files import. Before, the order was the one in which the files were compiled, so it could change with each build. When two files have a rule for the same selector, both apply. Before, only one of them stayed.
- In `url()`, write a path from the root: `url(/hero.png)`. A relative path started in `public/`, and now stops the build.

In the Pages Router, any file can now call `tastyStatic()`. Before, Next.js stopped with "Global CSS cannot be imported from files other than your Custom `<App>`".

A change to a `.json` or CommonJS file in `configDeps` now reaches the CSS. Before, you had to restart the dev server.

The server writes every `@property` rule that the browser writes. It left out the ones in `useGlobalStyles()` and `configure({ globalStyles })`, and the types that values show in keyframes, tokens and global styles, so a property could start to transition only after hydration. This is for `TastyRegistry`, Astro, Server Components and the stylesheet of `withTastyNext()`. The CSS of a server grows by one short rule for each token of `configure()` whose value shows a type. The browser read `'@property'` in global styles as a value, and guessed the type instead of taking yours. `tastyStatic()` does all of it too, and registers a type from keyframes only when a style animates them. There, and in Server Components, a type that a configured token shows wins over `'@property'` in a style. `configure({ autoPropertyTypes: false })` turns the guesses off everywhere.

After hydration, a style that only the client renders no longer registers a property of the server's CSS again with another type or initial value, which changed the elements that use it. If your server writes the page itself, check two things that the documentation of server rendering had wrong: the script with the class names adds each name, `push(...classNames)`, and the server's `<style>` tags stay in the page.

Development warnings now show in a Vite app, and with any other bundler that puts `NODE_ENV` into the code but gives the page no `process`. Each one is given once. None is given with `NODE_ENV=test`: a test that expects one sets another `NODE_ENV`, or `localStorage.TASTY_DEBUG` to `'true'`.

Tasty 4 and `@tenphi/tasty` 3 can run on one page, so an app can move while a library in it still uses 3. Each has its own configuration, its own styles and its own names:

- Class names have another hash. In 3, `width: '2rem'` and `width: '40em'` had one name, so the second element got the CSS of the first. Names from `tastyStatic()` have 8 digits, not 6, so two styles of a large app no longer get one name by chance.
- Generated names of keyframes start with `tkf`, not `tk`, and those of counter styles with `tcs`, not `tc`. With `namePrefix`, its value replaces the `t`.
- The attribute on server-rendered styles is `data-tastyle-ssr`, not `data-tasty-ssr`. A server template that you write yourself needs it too, or the client writes the global CSS again. The other attributes, such as `data-tasty` and `data-element`, stay.

In development, a page with two copies of `@tastyle/core` gets a warning: `configure()` reaches only one of them.

The two reserved keys of a state map have new names. `_` is the default state, which applies when no other state does. It was `''`. `__` is the fallback floor, which always applies, under every other state. It was `_`.

```js
fill: { _: '#surface', hovered: '#surface-2' }, // was { '': … }
inset: { __: 'auto', '@(scroll-state(stuck: top))': '0 auto auto' }, // was { _: … }
```

- `npx tastyle migrate` renames both in your code.
- All of 4.x still reads a map with a `''` as Tasty 3 did, also the `_` next to it. In development, the page gets one warning, which shows the first such style. If the style comes from a package, update the package. Until then, override it with `mergeStyles()`, not with a spread: in `{ ...map, _: '#text' }`, a `''` in `map` makes the `_` a floor.
- The types reject `''` in styles, tokens, presets and style props, and the error names the command. A map that is typed as `Record<string, string>` still passes.
- A `_` without a `''` next to it is a default now, with no warning: Tasty can't know that it was a floor. In `{ _: '20px', wide: null }`, nothing applies in the state `wide` anymore. An override such as `{ _: '1x' }` replaces the map below it. Before, it extended it.
- When `mergeStyles()` merges a state map, the result has the new keys. Read `map._`, not `map['']`.

`fill` is one color, and so is `backgroundColor`. Two colors, with a space or a comma between them, give no background, and a warning in development. `tasty/prefer-fill-mix` in the ESLint plugin finds them.

- Instead of `'#surface #dark.04'`, write `'#surface+#dark.04'`.
- Instead of `'#dark 4%, #surface'`, write `'#surface+#dark.04'` too. For any other mix, write `color-mix()`, such as `'color-mix(in srgb, #dark $weight, #surface)'`.
- An image gives no background and a warning too. Browsers always rejected it there. Write it in `image`.

`fill: 'none'` is a transparent background. It gave `background-color: none`, which browsers reject, so an element kept its other background, such as the grey of a `<button>`.

`background`, `backgroundColor`, `backgroundImage` and the other `background*` styles are plain CSS:

- `background` no longer removes the other `background*` styles of the element. It still wins over `fill` and `image`.
- A custom handler for `fill`, `image` or a `background*` style replaces only the styles it lists. One that extends the built-in `fill` handles `styleHandlers.fill.handles` and needs `{ reads: styleHandlers.fill.reads }` too, or `fill` no longer gives way to `backgroundColor` and `background`. One that lists the `background*` styles itself has to write their CSS: `styleHandlers.fill()` gives none for them.

A style whose name starts with the name of another style on the element wins over it, in every state and in any order: `overflowX` over `overflow`, `borderTopColor` over `borderTop` and `border`, `textDecorationThickness` over `textDecoration`. Before, the winner could depend on which component the page rendered first, and a shorthand that changes in a state could reset the longhand there.

- An extension that sets only the shorthand keeps the longhands of its base. To drop one, set it to `null`: `{ overflow: 'hidden', overflowX: null }`.
- That is also so in global styles and in the styles of a sub-element, where the last one won.
- The names don't show every pair that sets the same thing, such as `borderColor` and `borderTopColor`, or `radius` and `borderRadius`. These give the same result on every page too, but the winner can change with the states. Write one style for both.
- Two sub-elements with the same styles in another order now have different classes.
- Elements with such a longhand get other class names. An element with `all` or `grid` gets one class for all its styles.

`transition: 'fill'` is `background-color` alone. For the image, add `image`. Next to `theme`, `fill` now keeps its own timing.

URLs, strings and names keep the case you write: `url(/img/Hero.PNG)`, `content: '"Hello World"'`, `containerName: 'Card'`, `preset: 'myHeading'`. They were lowercased before. A name must now have the same case in every place that uses it, such as `gridArea` and `gridTemplateAreas`. A keyword can keep its case too, such as `currentColor` in `boxShadow`. It means the same, but a snapshot of the CSS can change. A `/* … */` in a string or a URL stays too.

Parse functions and units can have capitals in their names: `configure({ functions: { toRem } })` makes `toRem(24)` work. So can presets and color tokens that start with a digit, such as `2XL`. In CSS, such a name is in lower case up to its first hyphen: `$2XL` is `--2xl` now, not `--2XL`. Change `var(--2XL)` and `var(--2XL-font-size)` in your own CSS. A capital at the start, as in `$Kind`, is lower case in `@property`, `@function` and `@($Kind=…)` too, as it was in values: `--kind`.

An attribute state can have a quote in its value: `[title='a"b']` or `[title="a\"b"]`. Both gave a selector that browsers reject, so the style had no value at all.

A state with the value `undefined`, such as `hovered: isWide ? '2x' : undefined`, no longer changes other elements. Tasty gave one class to a map with it and to the same map without the state, so on hover both had what the first one on the page had.

`qaVal={0}` gives `data-qaval="0"` on a component, as it did on a sub-element. It gave no attribute, or the value of the `qaVal` option.

A component in `as` that takes a function as `className`, as React Aria's do, gets a function that adds the generated classes to what yours returns. With `styles`, it got the source text of your function as its class. On a tag, or from a Server Component to a client component, React now reports the function, as it does without Tasty. The `className` option takes a function too, and its class now stays when an instance passes a function, as it did next to a text.

Every style takes its keywords in any case. `outline: 'Inherit'`, `gap: 'Normal'` and a `gap` next to `display: 'Grid'` now give the CSS they give in lower case. A keyword also works when it has a comment next to it or comes from `replaceTokens`.

`inherit`, `initial`, `unset`, `revert` and `revert-layer` work in every style. `textOverflow: 'inherit'` and a color token such as `'#accent': 'inherit'` gave no CSS. `font: 'inherit'`, `paddingTop: 'inherit'` and `margin: '1x, inherit top'` gave CSS that browsers reject. `border: 'inherit top'` changed all four sides.

`animationName` finds `@keyframes` whose name is a keyword of the `animation` shorthand, such as `Reverse` or `Infinite`. In `animation` such a word stays a keyword.

Styles in a shadow root (the `root` option) have these fixes:

- `renderStyles(styles, ':host')` writes the states of the host as `:host([disabled])`. It wrote `:host[disabled]`, which never matches. `:host([size=large])` takes states too. `:has(Icon)` looks into the shadow tree, in browsers with `:host:has()`: Chrome 131 and Safari 27, but not Firefox yet.
- `@property` and `@font-face` go to the document, because not every browser reads them in a shadow root. So a custom property from a shadow root can transition, and its type and initial value are for the whole page. They can change a page that uses the same name: `var(--icon, 40px)` no longer takes its fallback. In a page that is not yours, set `configure({ autoPropertyTypes: false })`.
- A root keeps its styles while its host is out of the page, and an iframe keeps them too. Before, the cleanup of unused styles removed them. A root that is gone no longer stays in memory.
- A class that the server wrote for the page is written in a shadow root too.

`useGlobalStyles()` and `injectGlobal()` write the tokens and global styles of `configure()` first, as a server does, so your rules win over them. The types of `configure({ properties })` now also win when the first style of the page has local `@keyframes` that set the property. After such a call, `configure()` does nothing and gives a warning in development, as after any other style.

Options and forms that 3.x had deprecated are gone, and a few that had a better one beside them:

- `configure({ colorSpace })`, which had no effect, and the `ColorSpace` type.
- `funcs` in `tasty.config`, the old name of `functions`. Rename the list.
- A property is named by its token: `$name` for `--name`, `#name` for the color `--name-color`. This is for `useProperty()`, `property()`, `isPropertyDefined()`, the `@property` style and `configure({ properties })`. Another name, such as `--name` or `name`, registers nothing and gives a warning in development.
- A custom handler is a function, or `defineHandler(names, function)`. A list, such as `[['gap', 'padding'], fn]`, is an error. `propHandlers` still take lists.
- `gc.touchInterval` counts renders now, as its documentation says, and not each class of a render.
- `setGlobalPredefinedStates()`. Use `configure({ states })`.
- The `labelable` option of `filterBaseProps()`, which had no effect.
- A keyframes step is a styles object. Instead of the CSS string `{ from: 'opacity: 0' }`, write `{ from: { opacity: 0 } }`. A string is ignored, with a warning in development.
- The types `StyleUsage`, `ParsedAdvancedState` and `AtRuleContext`, which nothing used, and the `states` option of `createInjector()`, which had no effect.

`@tastyle/react` and `@tastyle/core` export what apps, UI libraries and plugins need. The other exports of `@tenphi/tasty` are gone. Most were internal, such as `SheetManager` and `CHUNK_NAMES`, and have no replacement. For the rest:

- **The configuration:** `inspectConfig()` has what `getGlobalPredefinedStates()`, `getGlobalPredefinedTokens()`, `getGlobalRecipes()`, `getGlobalKeyframes()`, `getGlobalFontFaces()`, `getGlobalCounterStyles()`, `getGlobalFunctions()`, `getNamePrefix()` and `CUSTOM_UNITS` gave: `states`, `replaceTokens`, `recipes`, `keyframes`, `fontFaces`, `counterStyles`, `cssFunctions`, `namePrefix` and `units`. A part that nothing defines is empty, not `null`. `cssFunctions` has the definitions by name. It was a list of names.
- **Values:** `parseStyle(value)` replaces `StyleParser` and `getGlobalParser()`. `parseColor('#name.5').color` replaces `color('name', 0.5)`, and `parseColor(value).color` replaces `resolveFunctionColor(value)`: it gives other colors as they are, not `null`. `hexToRgb()`, `strToRgb()` and the other color converters have no replacement.
- **Color functions:** `okhslPlugin()` and `okhstPlugin()` replace `okhslFunction` and `okhstFunction`.
- **The injector:** `tastyDebug.cache({ raw: true }).metrics` replaces `injector.instance.getMetrics()`. Functions such as `inject()` and `cleanup()` replace most of its other methods. For `getUnusedClasses()`, read `tastyDebug.cache({ raw: true }).classes.unused`, and for `getCSSTextForClasses()`, call `tastyDebug.css(classNames, { raw: true })`.
- **Your own components:** the `tokens` prop replaces `processTokens()`. Call `computeStyles()` in every render, in place of `touch()`.
- **Tests:** `resetConfig()` replaces `resetStyleBatch()`. It also drops the writes that `batchInjection` has queued, and now the state aliases and the units too, which reached the next test before. Set `forceTextInjection` yourself, in place of `isTestEnvironment()`.
- **A server collector:** `runWithCollector(collector, () => computeStyles(styles))` replaces the `ssrCollector` option of `computeStyles()`.
- **`computeStyles(styles, { stableStyles })`:** leave the option out. It only saved time on the server, and `tasty()` still does the same by itself.
- **Types:** `FunctionOptions` and `PropertyOptions` replace `UseFunctionOptions` and `UsePropertyOptions`. For `InnerStyleProps`, `BlockInnerStyleProps` and `BlockOuterStyleProps`, write `Pick<Styles, (typeof INNER_STYLES)[number]>` with the list you need.
- **`tastyStatic()`:** `@tastyle/compiler/static` exports only this function and its types. The Babel plugin removes the import, so compiled code that called `mergeStyles()` from there failed. Extend a style with `tastyStatic(base, styles)`.

A UI library can publish types that come from any documented function. TypeScript stopped with TS2742 or TS4023 when a library exported something made of `useKeyframes()`, `useGlobalStyles()`, `injectGlobal()` or `withTastyZero()`, because the types of their options and results had no public name. Each one is exported now, such as `KeyframesOptions` and `GlobalInjectResult`.
