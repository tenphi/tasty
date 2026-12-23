/**
 * Whether development warnings and debug information are on: outside
 * production and tests, or where `localStorage.TASTY_DEBUG` is `'true'`.
 */
export function isDevEnv(): boolean {
  // Inside `try`: where storage is denied, such as in a sandboxed iframe, the
  // browser throws on reading `window.localStorage` itself.
  try {
    if (
      typeof window !== 'undefined' &&
      window.localStorage?.getItem('TASTY_DEBUG')?.toLowerCase() === 'true'
    ) {
      return true;
    }
  } catch {
    // No storage, so only NODE_ENV decides.
  }

  // Spelled out, so that a bundler puts the value in: its page has no `process`.
  // Reading it throws on a page without a bundler.
  try {
    const mode = process.env.NODE_ENV;
    return mode !== 'test' && mode !== 'production';
  } catch {
    return false;
  }
}
