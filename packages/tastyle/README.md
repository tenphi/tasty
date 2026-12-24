> **`tastyle` is the command line, the documentation and the agent harness of Tasty.** To style a React app, install [`@tastyle/react`](https://www.npmjs.com/package/@tastyle/react), which brings this package with it.

<p align="center">
  <img src="https://tasty.style/tasty.svg" width="128" height="128" alt="Tasty logo" />
</p>

<h1 align="center">Tasty</h1>

<p align="center">
  <strong>CSS ♥ AI. You decide what wins.</strong><br />
  Tasty is an AI-ready, runtime-capable styling engine for design systems.
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@tastyle/react"><img src="https://img.shields.io/npm/v/@tastyle/react.svg" alt="npm version" /></a>
  <a href="https://github.com/tenphi/tasty/actions/workflows/ci.yml"><img src="https://github.com/tenphi/tasty/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI" /></a>
  <a href="https://github.com/tenphi/tasty/blob/main/LICENSE"><img src="https://img.shields.io/github/license/tenphi/tasty" alt="license" /></a>
</p>

---

**[Try the live example](https://tasty.style/#how-it-works) · [Playground](https://tasty.style/playground) · [Docs](https://tasty.style/docs/) · [Set up an agent](#ai-coding-agents)**

## Why Tasty

> Make hover blue at checkout. Keep sold-out flavors red.

A shopper hovers over a sold-out flavor. Which color wins?

**Red.** You decided that when you built the button. With Tasty, a teammate or an AI agent can change just the checkout hover without rewriting the other rules.

Each property can have a **state map**. The last matching state wins. Edit one entry and it keeps its place in the map. Tasty compiles those priorities into mutually exclusive CSS selectors. The browser handles the interaction.

## Installation

**One styling language. Three ways to ship it.** You decide when a style becomes CSS.

| When | Example | How it ships |
| --- | --- | --- |
| At build time | A receipt that works with JavaScript off | [Generate a stylesheet in Node](docs/tasty-static-setup.md#programmatic-api) with `@tastyle/compiler/zero` for any framework or plain HTML. You can also [extract static calls](docs/tasty-static.md) with a bundler. |
| On the server | A customer’s theme chosen for this request | [Stream styles with HTML](docs/ssr.md) in Next.js, Astro or custom React SSR. |
| In the browser | A dashboard people assemble as they work | [Compose React components at runtime](docs/react-api.md). Tasty generates CSS as needed and reuses a class for identical styles. |

Use Node 22+. For a build-only package, run `npm install -D @tastyle/compiler`. The [standalone build](https://tasty.style/docs/node) works without React or Babel.

[Compare approaches](docs/comparison.md) · [Adopt one component](docs/adoption.md) · [Migrate from v3](docs/migration-v4.md) or [from v2](docs/migration-v3.md)

## Quick start

In a React 19 app, install Tasty, its command line and its ESLint plugin.

```sh
npm install @tastyle/react
npm install -D tastyle @tastyle/eslint-plugin
```

Put the base button and its checkout override in `Flavor.tsx`.

```tsx
import { configure, tasty } from '@tastyle/react';

configure({ tokens: { '#blue': 'royalblue', '#danger': 'firebrick' } });

export const Flavor = tasty({
  as: 'button',
  styles: {
    padding: '1x 2x',
    border: '#current',
    radius: '1r',
    fill: {
      _: '#clear',
      ':hover': '#current.08',
      'sold-out': '#danger',
    },
    color: { _: '#current', 'sold-out': '#white' },
  },
});

export const CheckoutFlavor = tasty(Flavor, {
  styles: { fill: { ':hover': '#blue.12' } },
});
```

Render both flavors side by side.

```tsx
<CheckoutFlavor type="button">Pistachio</CheckoutFlavor>
<CheckoutFlavor type="button" disabled mods={{ 'sold-out': true }}>
  Cherry · Sold out
</CheckoutFlavor>
```

Hover each button. Pistachio picks up a 12% blue tint. Cherry stays red even on hover because `'sold-out'` comes last. The original `Flavor` keeps its own hover.

The whole checkout edit is `fill: { ':hover': '#blue.12' }`. **Leave out the default state `_` when you extend a map.** A map with it replaces the inherited one, and the sold-out rule would be lost.

[State maps](docs/dsl.md#extending-vs-replacing-state-maps) · [Design systems](docs/design-system.md)

## Tooling

Add the [Tasty ESLint plugin](https://github.com/tenphi/tasty/tree/main/packages/eslint-plugin#readme) to your ESLint 9+ flat config. Keep your file patterns and TypeScript parser. Starting from scratch? [Set up ESLint for TypeScript](https://tasty.style/docs/install#eslint).

```js
import tasty from '@tastyle/eslint-plugin';

export default [
  // Your existing configs
  tasty.configs.recommended,
];
```

The plugin checks properties, values and state keys. Give it the names from the button so it can also flag a typo like `#dangre`. Put this in `tasty.config.mjs` next to `Flavor.tsx`.

```js
export default {
  setup: './Flavor.tsx',
  tokens: ['#blue', '#danger'],
};
```

Run `npx eslint Flavor.tsx`. In an existing app, point [`setup`](docs/configuration.md#setup-the-module-that-calls-configure) at your [shared configuration](docs/getting-started.md) and list the names it defines.

[Oxlint](https://github.com/tenphi/tasty/blob/main/packages/eslint-plugin/README.md#oxlint) · [Type-aware JSX props](docs/getting-started.md#type-aware-jsx-props) · [VS Code](https://github.com/tenphi/tasty-vscode-extension) · [Inspect generated styles](docs/debug.md) · [Compiler](docs/pipeline.md) · [Injector](docs/injector.md)

## AI coding agents

Give your agent the same job you just tried.

> Change only the checkout hover to a 12% blue tint. Look up our token first. Show me why sold-out flavors stay red and the original button keeps its hover.

The `tastyle` package brings [short, task-specific guides](https://github.com/tenphi/tasty/blob/main/packages/tastyle/docs/llms.txt). Point your agent at `node_modules/tastyle/docs/llms.txt` for offline instructions that match your version.

For automatic discovery, [connect your agent](https://tasty.style/docs/agents) with harnesspm 0.24+. Tasty gives your agent token lookup and CSS inspection. The ESLint plugin adds `tasty-lint:check` for the files it edits.

At the repository root, run `npx -y @harnesspm/cli init`, or `npx harnesspm sync` if you already use harnesspm. Review which packages may run scripts with `npx harnesspm approve`.

Try the checks yourself. The CLI loads your setup, so run it in a project you trust. Give `styles` the merged map to inspect all three branches.

```sh
npx tastyle config tokens '#blue'
npx tastyle styles '{"fill":{"_":"#clear",":hover":"#blue.12","sold-out":"#danger"}}'
npx tastyle config-sync
```

## Move from Tasty 3

`tastyle migrate` moves an app or a UI library to Tasty 4: it renames the packages and the state keys, and lists what is left to you. Run it before you install Tasty 4. The [migration guide](docs/migration-v4.md) has all the steps, and the changes that the command can't find.

```sh
npx tastyle migrate --dry-run # Prints the report and changes nothing
npx tastyle migrate
```

## Glaze

[Glaze](https://github.com/tenphi/glaze) generates palettes for light, dark and high contrast. Use semantic names like `#danger` in the component and supply the palette at the system boundary.

## Performance

Read the [measurements and reproduction steps](docs/runtime-benchmarks.md) for parsing, rendering, injection and browser costs. Measure the path your app ships.

## Browser support

The selector model uses `:is()`, `:where()` and selector lists in `:not()`. For browsers without `@property`, supply [default token values](docs/dsl.md#default-properties) in the stylesheet. Advanced CSS features depend on the target browser.

## License

[MIT](LICENSE)
