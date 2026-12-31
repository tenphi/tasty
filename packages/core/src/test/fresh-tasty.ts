// Transform the core graph during suite collection. On a cold parallel run
// doing this inside the first test can exhaust its timeout mid-configuration.
import '@tastyle/core';

/** Reuse the transforms, but start each configuration with fresh module state. */
export async function freshTasty() {
  vi.resetModules();
  const t = await import('@tastyle/core');
  t.resetConfig();
  return t;
}
