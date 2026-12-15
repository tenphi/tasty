---
'@tenphi/tasty': patch
---

An instance prop passed as `undefined` now keeps the option of the same name, in both `tasty({ … })` and `tasty(Base, { … })`, as React's `defaultProps` did and as `styles`, `mods`, `tokens`, `theme`, `className` and `style` already do. A wrapper forwarding `type={props.type}` to `tasty({ as: 'button', type: 'submit' })` keeps `type="submit"` while its own `type` is unset. `null` still clears the option.
