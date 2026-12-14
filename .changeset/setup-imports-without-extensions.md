---
'@tenphi/tasty': patch
---

The harness tools (`tasty:config`, `tasty:styles`, `tasty:config-sync`) load the `setup` module with jiti when they can find it, as they load `tasty.config`, so it can import local files without extensions, as bundler projects do. Without jiti, Node's `import()` loads it as before.
