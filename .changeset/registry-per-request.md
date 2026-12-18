---
'@tenphi/tasty': patch
---

Fix `tasty()` under concurrent streamed requests with Next.js `TastyRegistry`: an element now collects into its own request's registry, which it reads from React context on the server, as `useStyles()` does. Before, it used the registry created last, so a request could stream without its own CSS. Also, `runWithCollector()` now wins over a `TastyRegistry` rendered earlier in the same module graph. The standalone style functions (`useGlobalStyles()`, `useKeyframes()`, …) still use the registry created last.
