# Extend the style language

Check existing properties and [recipes](system.md) first. Add a handler when a new style should emit declarations. Use `propHandlers` for component props, which static extraction cannot process.

```ts
import { configure, defineHandler, parseStyle } from '@tastyle/react';
import type { TastyPlugin } from '@tastyle/react';

const receiptPlugin = {
  name: 'receipt',
  units: { step: '4px' },
  handlers: {
    stripe: defineHandler(['stripe'], ({ stripe }) => {
      if (!stripe) return;
      const width = parseStyle(String(stripe)).output;
      return { 'border-inline-start': `${width} solid currentcolor` };
    }),
  },
} satisfies TastyPlugin;

configure({ plugins: [receiptPlugin] });
```

- Register before generating styles. Later plugins win on conflicts. Direct options in the same call take precedence. Share definitions with [build configuration](static.md) when applicable.
- Handlers receive state-resolved, unparsed values. Parse DSL units before returning CSS. Use `reads` for dependencies owned by another handler. A handler for a built-in style removes the built-in one from **all** of its names. To extend it, pass on its `handles` and `reads`, and call it for the rest. [Example](../plugins.md#replacing-a-built-in-handler)
- For value syntax choose `functions`. A bare key defines a parser function. A `$$` key defines a CSS `@function`.
- Register `stripe` in `styles` and `step` in `units` in the lint config. [Add types](types.md).

With the setup loaded run `pnpm exec tastyle styles '{"stripe":"2step"}'`. Expect an 8px inline-start border. Check both directions and the absence of a stripe when omitted.
