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
  tasty.tsx             tasty(): the factory of components, and its types
  base-props.ts         The props of every tasty() component
  request-cache.ts      The cache of one request, from React.cache, and computeStyles() bound to it
  batch-provider.tsx    TastyBatchProvider: when batched styles reach the page
  hooks/                useStyles(), and the style functions: names, overloads and docs for the ones in core
  ssr/                  The registry for Next.js, the context it uses, and core's entries exported again
  utils/                Helpers for components
  test/                 The setup of the browser tests
type-tests/             Code that must compile, or must fail to compile
harness/                Brings the harness of tastyle to the apps that list only this package
```

## Rules

- **No hooks, except where React has them.** `tasty()` and the style functions work in Server Components, where React has no `useContext`, `createContext` or `useInsertionEffect`. Despite their names, the style functions are plain functions. Only `useStyles()` and `tasty()` read a context, the one of `TastyRegistry`, and only if the React build can.
- **Read such a function as `React.useContext`, from the default import.** A named import stops the whole entry from loading in Server Components. `pnpm check:build` loads it there.
- **Take `computeStyles()` from `src/request-cache.ts`**, not from `@tastyle/core`. The one in core doesn't know the request, so in Server Components it returns the same CSS on every call.
- **No client-only cache on the server.** `tasty()` keeps class names between renders in the browser only. On the server each request must collect its own CSS.
- **`tastyle` is a dependency that no file imports.** It is there for its command, documentation and harness.
- **A new public type or export** changes `tests/__snapshots__/public-api.md`, and what core exports, this package exports too.

## Tests

- Most tests render in the browser. The ones for the server and for Server Components run in Node: every `*.test.ts` outside `hooks/`.
- `type-tests/augmented/` extends Tasty's types, as an app does, so it is a program of its own.
- `pnpm check:react-compat` runs the packed package with the oldest and the newest supported React. `pnpm check:apps-compat` builds small apps with it, in Astro and in the oldest and the newest supported Next.js too. Both need `pnpm build` first.
- A change to `tasty.tsx` needs `pnpm bench:compare --suites overhead,interaction,tree`.
