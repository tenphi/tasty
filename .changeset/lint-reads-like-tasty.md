---
'@tenphi/eslint-plugin-tasty': patch
---

The plugin now reads values, state keys and `tasty.config` with Tasty's own code, so lint and Tasty split a style the same way. A few reports change: `contrast-color()` is a known color function; `contrast-color()`, `gray()` and `device-cmyk()` are reported in a property that takes no color; the rest of a state key after nested parentheses is checked, so the typo in `:nth-child(2n+1 of :is(.a)) | :hovr` is found; and a quote or an attribute bracket that is never closed inside a pseudo-class function, such as `:is([title="a)`, is reported.
