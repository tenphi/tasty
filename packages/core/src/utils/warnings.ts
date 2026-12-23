import { isDevEnv } from './is-dev-env';

/** The keys of the warnings given so far. */
const emittedWarnings = new Set<string>();

/**
 * Warns a developer about their code, once for each key. Every such warning
 * goes through here, so all of them follow `isDevEnv()`.
 */
export function warnOnceDev(
  key: string,
  message: string,
  details?: unknown[],
): void {
  if (!isDevEnv() || emittedWarnings.has(key)) return;

  console.warn(`[Tasty] ${message}`, ...(details ?? []));
  // Last, so a console that throws, as in some test setups, throws again from
  // the `catch` below.
  emittedWarnings.add(key);
}

/**
 * `warnOnceDev()` for a warning that `TASTY_DEBUG` doesn't show in production.
 * The body is empty in a production bundle, so Vite and esbuild drop every call
 * with its text. For esbuild, the function can't have a rest parameter. Webpack
 * keeps the texts: it drops only what a check of `process.env.NODE_ENV` at the
 * call guards, and that check throws on a page without a bundler.
 */
export function warnOnceInDevBuild(
  key: string,
  message: string,
  details?: unknown[],
): void {
  try {
    if (process.env.NODE_ENV !== 'production') {
      warnOnceDev(key, message, details);
    }
  } catch {
    // A page without a bundler has no `process`.
    warnOnceDev(key, message, details);
  }
}

/** Forgets the warnings given so far. */
export function resetStyleWarnings(): void {
  emittedWarnings.clear();
}
