---
'@tastyle/astro': patch
---

CSS extraction in Astro reads the `site` option. Before, an `assetsPrefix` on the site's own origin counted as another origin, and the build rejected root-relative URLs such as `url(/images/icon.svg)`. `tastyIntegration()` also matches the `AstroIntegration` type.
