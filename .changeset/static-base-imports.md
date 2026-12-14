---
'@tenphi/tasty': minor
---

`tastyStatic(base, styles)` can extend a base from another file. The Babel plugin finds the base through its import and reads that file when the bundler hasn't transformed it yet, so the build gives the same result in any order. Before, it looked the base up by its variable name among the files transformed so far: the build failed or passed depending on the order, an import under another name never worked, and a same-named style in another file could be merged in silently.

The plugin follows named, default and namespace imports, re-exports and barrel files, relative paths, tsconfig.json or jsconfig.json `paths` and `baseUrl`, package.json `imports` and `exports`, and packages in node_modules, including a `StaticStyle` a package ships compiled. A new `resolve` option covers other aliases. An import it can't follow fails the build with an error that names it.
