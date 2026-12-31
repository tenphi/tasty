# AGENTS.md — @tastyle/astro

The Astro integration of Tasty: `tastyIntegration()`, and the middleware that collects the CSS of each page.

Read the [root `AGENTS.md`](../../AGENTS.md) first: its commands, package rules and conventions hold here. For users, it is documented in [ssr.md](../tastyle/docs/ssr.md#astro).

## Entries

| Entry | What it has | Runs in |
| --- | --- | --- |
| `@tastyle/astro` | `tastyIntegration()`, and `tastyMiddleware()` for an app that composes its own | Node |
| `/client` | Reads `window.__TASTY__` on import, and starts again after a navigation of `<ClientRouter />`. The integration adds it to pages with islands | Browser |
| `/middleware`, `/middleware-static`, `/middleware-extract`, `/middleware-extract-static` | One middleware for each combination of options. The integration gives Astro the name, and Astro imports it, so they are entries. No one else needs them | Node |

## Structure

```text
src/
  astro.ts               tastyIntegration() and tastyMiddleware()
  astro-client.ts        /client
  class-list.ts          The script that lists the classes and at-rules of a page
  astro-middleware*.ts   The middleware entries
  astro-extraction.ts    css: { mode: 'extract' }: shared and page CSS files after the build
  setup-module.ts        The option setup: a Vite plugin that loads the app's module
  tasty-dependents.ts    Finds the packages of an app that import Tasty
  fixtures/              The apps that astro-production.test.ts builds
type-tests/              The integration in Astro's own types
```

## Rules

- **No React.** The collector gets its CSS from any component that calls `computeStyles()` during the render, so another framework's islands can use it too.
- **Astro loads the middleware and the pages as separate copies of the modules.** The middleware shares its collector with them through `globalThis`: `registerSSRCollectorGetterGlobal()`.
- **The CSS of the configuration comes with the page, not with a `server:defer` component,** or it would win over the global styles of the page. The middleware knows such a request, and a page that sends one, by Astro's path `/_server-islands/`. Check it with each new major version of Astro.
- **Each document has the CSS of the configuration, once.** A page without styles gets it too, but a partial doesn't. After `Astro.rewrite()`, the middleware runs inside of another run, which finds the tag of the inner one in the HTML.
- **Three places load the module of `setup`,** through a virtual module. The middleware does, because a request for a `server:defer` component loads no page. The `page-ssr` script gives each page the CSS files that the module imports. The `before-hydration` script is for the browser, and only islands ask for it.
- **A build must have one copy of Tasty.** `tastyIntegration()` makes Vite bundle Tasty and each package that imports it, or some components run a second copy, without the app's configuration.
- **Import only what the server needs:** `@tastyle/core/internal/ssr` and `/internal/async-storage`, and only types from the public entries. `/client` loads only the hydration. `pnpm check:build` checks both.

## Tests

- `astro-production.test.ts` builds the fixtures from the source. Astro resolves the `@tastyle/*` names with the `paths` of the nearest `tsconfig.json`, and only for the files its `include` covers. So don't add a `tsconfig.json` to a fixture.
- `pnpm check:apps-compat` builds an Astro app with the packed packages (after `pnpm build`).
