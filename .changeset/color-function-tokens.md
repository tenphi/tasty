---
'@tenphi/tasty': patch
---

Tokens inside a color function now resolve in `color` and in custom colors, as they do in `fill` and `border`: `color: 'oklch(from #border l c 257)'`, `'#trace': 'rgb(0 0 0 / $alpha)'`. Before, the raw `#border` reached the CSS and the browser dropped the declaration.
