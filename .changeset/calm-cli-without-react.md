---
'@tenphi/tasty': patch
---

The `tasty` commands (`config`, `styles`, `config-sync`) now run where React is not installed, such as a project that only uses `@tenphi/tasty/zero`. A setup module that imports `@tenphi/tasty` there gets a short error that suggests `@tenphi/tasty/core`, and every load failure exits with 2, so `config-sync` no longer reports it as drift (1).
