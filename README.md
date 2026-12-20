<p align="center">
  <img src="https://tasty.style/tasty.svg" width="128" height="128" alt="Tasty logo" />
</p>

<h1 align="center">Tasty</h1>

<p align="center">
  <strong>A styling engine for design systems.</strong><br />
  Give people and AI agents the same rules for changing a component.
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@tenphi/tasty"><img src="https://img.shields.io/npm/v/@tenphi/tasty.svg" alt="npm version" /></a>
  <a href="https://github.com/tenphi/tasty/actions/workflows/ci.yml"><img src="https://github.com/tenphi/tasty/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI" /></a>
  <a href="https://github.com/tenphi/tasty/blob/main/LICENSE"><img src="https://img.shields.io/github/license/tenphi/tasty" alt="license" /></a>
</p>

---

**[Try the Playground](https://tasty.style/playground#button) · [Read the docs](https://tasty.style/docs/) · [Set up an agent](#ai-coding-agents)**

## Why Tasty

“Make hover blue at checkout. Keep sold-out flavors red.”

One line of CSS would do it. The hard part is knowing which other rules that line can beat. Tasty keeps the decision next to the property. Read each **state map** from top to bottom. The last matching state wins.

## Quick start

In a React app with Node 20+ and React 18 or 19, run `npm install @tenphi/tasty`. Put this in `Flavor.tsx`.

```tsx
import { configure, tasty } from '@tenphi/tasty';

configure({ tokens: { '#blue': 'royalblue', '#danger': 'firebrick' } });

export const Flavor = tasty({
  as: 'button',
  styles: {
    padding: '1x 2x',
    border: '#current',
    radius: '1r',
    fill: {
      '': '#clear',
      ':hover': '#current.08',
      'sold-out': '#danger',
    },
    color: { '': '#current', 'sold-out': '#white' },
  },
});

export const CheckoutFlavor = tasty(Flavor, {
  styles: { fill: { ':hover': '#blue.12' } },
});
```

```tsx
<CheckoutFlavor type="button">Pistachio</CheckoutFlavor>
<CheckoutFlavor type="button" disabled mods={{ 'sold-out': true }}>
  Cherry · Sold out
</CheckoutFlavor>
```

Hover each button. Pistachio picks up a 12% blue tint. Cherry stays red. The original `Flavor` keeps its own hover.

The checkout change is just `fill: { ':hover': '#blue.12' }`. It updates the existing branch in place. Adding a default `''` to that override would **replace the map** and lose the sold-out rule. Tasty compiles the decisions into mutually exclusive selectors. The browser handles the hover.

In an existing app, put the tokens in the shared setup. The color names above belong to the example. [State maps](docs/dsl.md#extending-vs-replacing-state-maps) · [Component API](docs/react-api.md) · [Design systems](docs/design-system.md)

## Installation

Choose where to generate the CSS.

| Project | Start here | What reaches the browser |
| --- | --- | --- |
| React components | [Runtime setup](docs/getting-started.md) | Component classes and styles generated as needed |
| HTML or any framework | [Generate CSS in Node](docs/tasty-static-setup.md#programmatic-api) with `@tenphi/tasty/zero` | A stylesheet. The build needs neither React nor Babel. |
| Static calls in source files | [Build-time extraction](docs/tasty-static.md) | Precomputed classes and a CSS asset in file mode |
| Next.js, Astro or custom React SSR | [Server rendering](docs/ssr.md) | Styled HTML, with class registration for hydrated components |

For build-only use, install with `npm install -D @tenphi/tasty`. [Compare approaches](docs/comparison.md) · [Adopt one component](docs/adoption.md) · [Migrate from v2](docs/migration-v3.md)

## AI coding agents

The package installs its own instructions for agents: `node_modules/@tenphi/tasty/docs/llms.txt` links to short task guides for the installed version. Point your agent at that file, or let harnesspm do it (below). A useful first request is “Change checkout hover to blue. Show me what happens to sold-out flavors and the original button.”

You and the agent check a project with the same commands:

```sh
npx @tenphi/tasty config tokens '#blue'
npx @tenphi/tasty styles '{"fill":{"":"#clear",":hover":"#blue.12","sold-out":"#danger"}}'
npx @tenphi/tasty config-sync
```

Point `setup` in [the project config](docs/configuration.md#setup-the-module-that-calls-configure) at the module that defines your vocabulary. Give the CLI the merged map to inspect all branches. It runs project code, so review the setup first.

For automatic discovery, install `@harnesspm/cli` 0.24+ as a dev dependency and run `npx harnesspm init` once. In an existing harness run `npx harnesspm sync`. You review script access before the agent can use `harnesspm run tasty:config`, `tasty:styles` and `tasty:config-sync`. The installed guides also work offline. [Set up an agent](https://tasty.style/docs/agents)

## Tooling

- [ESLint and Oxlint](https://github.com/tenphi/eslint-plugin-tasty) check property names, tokens and states. [VS Code](https://github.com/tenphi/tasty-vscode-extension) offers completions.
- [Inspect generated styles](docs/debug.md) or follow a declaration through the [compiler](docs/pipeline.md) and [injector](docs/injector.md).

### Glaze

[Glaze](https://github.com/tenphi/glaze) generates palettes for light, dark and high contrast. Use semantic names like `#danger` in the component and supply the palette at the system boundary.

## Performance

Read the [measurements and reproduction steps](docs/runtime-benchmarks.md) for parsing, rendering, injection and browser costs. Measure the path your app ships.

## Browser support

The selector model uses `:is()`, `:where()` and selector lists in `:not()`. For browsers without `@property`, supply [default token values](docs/dsl.md#default-properties) in the stylesheet. Advanced CSS features depend on the target browser.

## License

[MIT](LICENSE)
