---
'@tenphi/tasty': patch
---

State maps with several width or height ranges now render one range per rule. The ranges a rule skips were written as negations (`@container (not (width >= 480px)) and (not (width >= 640px))`, then `(not (width >= 640px)) and (width >= 480px)`); they now merge with the rule's other bounds on that dimension: `(width < 480px)`, then `(480px <= width < 640px)`. A negated bound with nothing to merge with, and a negated range with two bounds, stay as they are. Two fixes come with it: of two equal bounds, the exclusive one wins (`w >= 600px` and `w > 600px` is `w > 600px`), and a media range that matches one width (`600px <= width <= 600px`) is no longer dropped as empty.

The agent rules (`ai-agents.md`) now say to give a repeated condition a local alias, such as `'@wide': '@(w >= 640px)'` in `styles`.
