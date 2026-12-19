---
'@tenphi/tasty': patch
---

A state map without a `''` default no longer drops the other styles its handler reads outside its states. `{ display: 'grid', hide: { compact: true } }` now renders `display: grid` without `compact`, and `{ preset: 't3', fontWeight: { bold: 700 } }` renders the preset without `bold`. Before, such styles needed an explicit `'': false` or `'': null` in the map.

A `_` floor now stays under its own states when another style of the same handler has a state map: `{ minWidth: { _: '10px', alpha: '30px' }, maxWidth: { '': '20px', beta: '40px' } }` gives `min-width: 30px` with `alpha` and `beta`, not the floor's `10px`.

A state with a `null` value over a `_` floor now leaves the style to the floor also when the handler reads other styles, as it does for a style on its own: `{ display: 'grid', hide: { _: true, shown: null } }` stays hidden with `shown` (use `shown: false` to show it). Before, the handler ran without the style there and could override the floor.

Styles with several state maps of compound keys on one handler render faster: a map with a `''` default beside another one could take seconds.
