---
'@tenphi/tasty': patch
---

Docs: when a part should be its own `tasty()` component instead of a sub-element. A part with its own interactive states and many styles (an input box, a button, an option), or one in a portal (a popover), gets its own component and a `<part>Styles` prop, which `tasty(Component, …)` merges like `styles`. Methodology, Building a Design System and the AI agents' rules say so.
