---
'@tenphi/tasty': patch
---

`borderTop`, `borderRight`, `borderBottom` and `borderLeft` now apply over a `border` state map in every state. The `border` handler handles them, as `inset` handles `top` and `padding` handles `paddingTop`, and writes each side after `border` in each state's rule. Before, a side was a separate rule between the state rules, so it lost to the states whose rule came after it. A side used alone gives the same CSS as before. A custom handler that replaces `border` now leaves the four sides without a handler, and Tasty warns about it in development: list them in the handler's definition and delegate through `styleHandlers.border`.
