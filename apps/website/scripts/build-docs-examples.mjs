// /zero has its own global configuration. Run it outside Astro so a demo's
// units and state aliases cannot replace the ones used by Cookbook.
import { writeFileSync } from 'node:fs';
import { keyboard, scoop } from '../docs/examples/preview.mjs';
import { brands, cart, ledger, notice, wrap } from '../docs/examples/labs.mjs';

const examples = { keyboard, scoop, brands, cart, ledger, notice, wrap };
writeFileSync(
  new URL('../docs/previews.mjs', import.meta.url),
  Object.entries(examples)
    .map(([name, value]) => `export const ${name} = ${JSON.stringify(value)};`)
    .join('\n'),
);
