---
'@tenphi/eslint-plugin-tasty': patch
---

`settings.tasty.typeAwareJSX` asks TypeScript about a JSX prop only when its value would be reported, so a file whose values are valid never builds the program, and it compares other files' timestamps at most once a second instead of before every file. A missing TypeScript or tsconfig now shows up the first time a value would be reported, and another file's change within a second.
