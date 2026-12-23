---
'@tenphi/tasty': patch
---

The published types pass a check with `skipLibCheck: false`. `Element` in the types of a component's sub-elements referred to a value instead of the DOM type, and `CSSProperties` extended itself.
