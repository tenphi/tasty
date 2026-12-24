# Diagnose server rendering and hydration

Save the original response and compare it with the live DOM. Identify the [integration](server.md). Check a production build on a cold request.

## First paint has no styles

Disable JavaScript. Match a rendered class against the response CSS and linked stylesheets. If absent, check the registry or middleware wraps this route. For generic SSR, verify creation of one collector per request, render inside its scope and delivery of the collected CSS. Check CSP errors if rules arrive but do not apply.

## Class names differ

Compare the server and first client render with identical inputs. Check installed versions, setup import order, `namePrefix`, units, recipes, plugin order and initial props. Resolved styles determine class hashes, and the steps or descriptors the names that `useKeyframes()` and `useCounterStyle()` generate.

## Classes match but rules are duplicated

- Ensure the server CSS is marked `data-tastyle-ssr`, or `data-precedence="tasty"` for Server Components, and remains loaded. A separate client stylesheet for new rules is expected. Compare the same selector and declaration.
- For a custom renderer import `hydrateTastyClasses` from `@tastyle/react/ssr/client`. Call `hydrateTastyClasses(classes)` before `hydrateRoot`. Without arguments it reads `window.__TASTY__`. Check each streamed batch was sent once.
- For Astro with manual middleware check `@tastyle/astro/client` runs before island hydration. Framework-managed registration should run only once.

## Collector warnings

For [`useStyles`](runtime.md#react) under `runWithCollector`, verify the component renders inside the request scope and its class appears in `getCSS()`. For “Server rendering without a style collector”, check whether the intended path is server-only inline CSS or collected SSR. If `AsyncLocalStorage` is unavailable, check the runtime and keep the server entry out of browser code. [Troubleshooting](../ssr.md#troubleshooting)

Reload with JavaScript. Compare computed styles before and after hydration and trigger a client-only update. Verify pre-rendered rules remain active and new styles work.
