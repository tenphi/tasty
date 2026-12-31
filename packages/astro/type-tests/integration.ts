import type { AstroIntegration } from 'astro';

import { tastyIntegration } from '../src/astro';

// The hooks are typed without Astro, so check them against its own types.
export const integration: AstroIntegration = tastyIntegration();
