---
'@tenphi/tasty': patch
---

State maps with many `|` and `^` keys no longer produce huge selectors or freeze the page. Six keys like `(a ^ b) & (c | d)` gave 337 KB of selectors, and now give 3 KB. Styles with fewer combinations keep the same CSS.
