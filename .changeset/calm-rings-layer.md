---
'@tenphi/tasty': patch
---

A state no longer loses to its own `_` floor when an earlier rule has the same selector. Rules that share a selector are merged at the first one's place, which could move a state's rule in front of the floor it overrides: `{ fill: { hovered: '#b' }, padding: { _: '1x', hovered: '2x' } }` kept `padding: 8px` with `hovered`. Such a rule now stays a rule of its own, after the floor. `StyleResult` has a new optional `layer` field for it: code that merges `renderStyles()` rules by selector itself should merge only rules with the same `layer`.

An `outlineOffset` now wins over the offset of the slash syntax in `outline`, as `minWidth` wins over `width: 'min …'` and a side over `inset`: `{ outline: '2px solid #red / 4px', outlineOffset: 0 }` gives `outline-offset: 0px`. Before, the slash offset won and the `outlineOffset` was dropped, so a consumer could not change only the offset of a ring that a component writes as `outline: '… / …'`.
