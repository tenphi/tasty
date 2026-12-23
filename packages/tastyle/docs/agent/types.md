# Register component and design-system types

Start with inference. `modProps` value lists, `variants` and `elements` type the [component API](props.md). Register shared names in a declaration file included by the consuming tsconfig.

```ts
// tasty.d.ts
import '@tastyle/react';

declare module '@tastyle/react' {
  interface TastyNamedColors {
    accent: true;
  }
  interface TastyPresetNames {
    price: true;
  }
  interface TastyThemeNames {
    night: true;
  }
  interface StylesInterface {
    stripe?: string;
  }
}
```

- Keep the top-level import so the declaration augments the package. Omit interfaces that do not apply. Use bare color names here and `#accent` in the lint config.
- The first three interfaces supply suggestions. Other strings can still compile. [Lint](lint.md) validates configured names, including recipes, aliases, units and value tokens.
- For a [custom style](plugin.md) register the plain value type. Tasty adds state maps. The declaration alone emits no CSS.
- `TastyCustomProps` types props handled by `propHandlers`. `TastyBaseStylePropNames` types names exposed via `baseStyleProps`. [Registration table](../configuration.md#registering-your-names-and-extensions)

Run the consumer typecheck. If suggestions are missing, check file inclusion with `pnpm exec tsc --listFilesOnly` from that package and verify imports resolve to the augmented package. For a library, check a packed consumer too.
