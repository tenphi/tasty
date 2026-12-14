---
'@tenphi/tasty': patch
---

Agent rules and docs: `tasty(X, …)` passes its styles to `X` as the `styles` prop, so `X` must take one. The harness rule now says so, `ai-agents.md` shows the React Aria case (`tasty({ as: X })`), and the methodology shows how to give your own component a `styles` prop so it can be extended.
