# AGENTS.md — @tastyle/react

`tasty()` and the style functions for React 19. It is the one package a React app installs, so it exports all of `@tastyle/core` and brings the command line, the documentation and the agent harness of `tastyle`.

Read the [root `AGENTS.md`](../../AGENTS.md) first: its commands, package rules and conventions hold here. [What a framework package does](../core/AGENTS.md#what-a-framework-package-does) explains what this one takes from core.

## Entries

| Entry | What it has | Runs in |
| --- | --- | --- |
| `@tastyle/react` | `tasty()`, `useStyles()`, the style functions, `TastyBatchProvider`, and everything from `@tastyle/core` | Browser, Node, Server Components |
| `/ssr`, `/ssr/client` | The same as in `@tastyle/core`, for an app that lists only this package | Node, browser |
| `/ssr/next` | `TastyRegistry` for the App Router of Next.js | Browser, Node |
| `/tasty.config` | The names Tasty itself defines, for the linter and the editor | Build |

## Structure

```text
src/
  tasty.tsx             tasty(): makes the components, and has their types. What they render comes from component/ in core
  base-props.ts         The props of every tasty() component
  request-scope.ts      How core finds the collector and the cache of the request, and computeStyles() bound to it
  inline-styles.ts      The <style> tags of tasty() elements in Server Components
  styled-element.ts     An element with those tags, the one file of Server Components that the browser loads
  nonce-style.ts        What replaces a tag on a page with a nonce, which then loads this file too
  batch-provider.tsx    TastyBatchProvider: when batched styles reach the page
  hooks/                useStyles(), and the style functions: names, overloads and docs for the ones in core
  ssr/                  The registry for Next.js, the context it uses, and core's entries exported again
  utils/                Helpers for components
  test/                 The setup of the browser tests
type-tests/             Code that must compile, or must fail to compile
harness/                Brings the harness of tastyle to the apps that list only this package
```

## Rules

- **No hooks in `tasty()` and the style functions.** Despite their names, the style functions are plain functions: they work in Server Components, in a condition and in a loop. They find the `TastyRegistry` of the request with `use()`, which allows that, in `ssr/context.ts`.
- **Read `createContext`, `useContext` and `useInsertionEffect` from the default import**, as in `React.createContext()`. The React build for Server Components doesn't have them, so a named import stops the whole entry from loading there. `pnpm check:build` loads it there.
- **Pass `requestScope` from `src/request-scope.ts` to core**, or take `computeStyles()` from there, not from `@tastyle/core`. The one in core doesn't know the request: in Server Components it returns the same CSS on every call, and below `TastyRegistry` it misses the collector.
- **What doesn't need React goes in core.** `tasty.tsx` makes the components, and [`component/`](../core/src/component) in core decides what they render, for every framework.
- **`tastyle` is a dependency that no file imports.** It is there for its command, documentation and harness.
- **A new public type or export** changes `tests/__snapshots__/public-api.md`, and what core exports, this package exports too.

## Tests

- Most tests render in the browser. The ones for the server and for Server Components run in Node: every `*.test.ts` outside `hooks/`.
- `type-tests/augmented/` extends Tasty's types, as an app does, so it is a program of its own.
- `pnpm check:react-compat` runs the packed package with the oldest and the newest supported React. `pnpm check:apps-compat` builds small apps with it, in Astro and in the oldest and the newest supported Next.js too. Both need `pnpm build` first.
- `component-cases*.test.*` render [the cases that every framework shares](../core/AGENTS.md#tests).
- A change to `tasty.tsx`, or to `component/` in core, needs `pnpm bench:compare --suites overhead,interaction,tree`.
