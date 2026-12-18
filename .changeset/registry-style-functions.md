---
'@tenphi/tasty': patch
---

Fix the standalone style functions (`useGlobalStyles()`, `useKeyframes()`, `useRawCSS()`, …) under concurrent streamed requests with Next.js `TastyRegistry`: their CSS now reaches the registry of the request that called them. The registry binds its collector to its request through `AsyncLocalStorage`, which Next.js provides (Node 20.16+ also lends it through `process.getBuiltinModule()`). Without it, they still use the registry created last.
