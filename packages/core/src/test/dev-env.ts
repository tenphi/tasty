/**
 * Turns development warnings on and off in a browser test.
 *
 * `isDevEnv()` reads `process.env.NODE_ENV`, and Vite puts `"test"` in its
 * place in the code for the browser, so `vi.stubEnv()` does not reach it. The
 * `TASTY_DEBUG` flag does. In a Node test, stub `NODE_ENV`.
 */

const FLAG = 'TASTY_DEBUG';

/** Turn on Tasty's dev-only `console.warn` diagnostics. */
export function enableDevWarnings(): void {
  localStorage.setItem(FLAG, 'true');
}

/** Restore the default (warnings off). Safe to call when never enabled. */
export function disableDevWarnings(): void {
  localStorage.removeItem(FLAG);
}
