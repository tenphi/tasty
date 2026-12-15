---
'@tenphi/tasty': patch
---

`tasty({ theme })` now sets a default `theme` mod and renders `data-theme`, instead of a raw `theme` attribute; the instance's `theme`, `mods` and mod props go on top. The `className` and `style` options, meant for a third-party library that targets a class or needs inline styles, are no longer dropped: the option's class comes before the instance's, and its style merges under the instance's. In `tasty(Base, { … })`, an instance `theme`, `className` or `style` left `undefined` keeps the option's.
