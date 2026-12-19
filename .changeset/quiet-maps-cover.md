---
'@tenphi/tasty': patch
---

A state map without a `''` default no longer drops the other styles its handler reads outside its states. `{ display: 'grid', hide: { compact: true } }` now renders `display: grid` without `compact`, and `{ preset: 't3', fontWeight: { bold: 700 } }` renders the preset without `bold`. Before, such styles needed an explicit `'': false` or `'': null` in the map.
