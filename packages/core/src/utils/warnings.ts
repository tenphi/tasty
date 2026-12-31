import { isDevEnv } from './is-dev-env';

/** The keys of the warnings given so far. */
const emittedWarnings = new Set<string>();

let isQuiet = false;

/** Runs code that reads what can still change, such as the configuration. */
export function withoutWarnings<T>(read: () => T): T {
  isQuiet = true;
  try {
    return read();
  } finally {
    isQuiet = false;
  }
}

/**
 * Warns a developer about their code, once for each key. Every such warning
 * goes through here, so all of them follow `isDevEnv()`.
 */
export function warnOnceDev(
  key: string,
  message: string,
  details?: unknown[],
): void {
  if (isQuiet || !isDevEnv() || emittedWarnings.has(key)) return;

  console.warn(`[Tasty] ${message}`, ...(details ?? []));
  // Last, so a console that throws, as in some test setups, throws again from
  // the `catch` below.
  emittedWarnings.add(key);
}

/**
 * Whether a server that loads Tasty without a bundler runs in production. Each
 * read of `process.env` costs Node time, and a new style has some 20 checks, so
 * this is read once. The checks below still name `process.env.NODE_ENV`: that is
 * what a bundler replaces to drop them.
 */
const isProductionServer =
  typeof process !== 'undefined' && process.env?.NODE_ENV === 'production';

type WarningHandler = typeof warnOnceDev;

let warningHandler: WarningHandler = warnOnceDev;

/**
 * Sets what takes the warnings about styles, in place of the console: the lint
 * rules report them, and a test can read them. Returns a function that restores
 * the previous handler.
 */
export function setStyleWarningHandler(handler: WarningHandler): () => void {
  const previous = warningHandler;
  warningHandler = handler;
  return () => {
    warningHandler = previous;
  };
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
    if (!isProductionServer && process.env.NODE_ENV !== 'production') {
      warningHandler(key, message, details);
    }
  } catch {
    // A page without a bundler has no `process`.
    warningHandler(key, message, details);
  }
}

/**
 * Runs a check that can end in a warning, and returns what it returns. For a
 * check with a cost of its own: Vite and esbuild drop the whole call from a
 * production bundle, as they do with `warnOnceInDevBuild()`. Also for a text
 * with a condition or a call in it, which esbuild keeps otherwise.
 *
 * esbuild keeps every function and constant that has a name, also one that only
 * a dropped call uses. So the body of such a function is in here too, and only
 * an empty function stays.
 */
export function checkInDevBuild<T>(check: () => T): T | undefined {
  try {
    if (!isProductionServer && process.env.NODE_ENV !== 'production') {
      return check();
    }
  } catch {
    return check();
  }
  return undefined;
}

/**
 * `checkInDevBuild()` for a check whose warnings all go through this file. It
 * doesn't run where they are off, such as in tests.
 */
export function checkInDevEnv(check: () => void): void {
  try {
    if (
      !isProductionServer &&
      process.env.NODE_ENV !== 'production' &&
      isDevEnv()
    ) {
      check();
    }
  } catch {
    if (isDevEnv()) check();
  }
}

/**
 * Warns that a page has only one of two different rules with one name. Takes
 * the CSS of a rule, or its start up to the name.
 */
export function warnNameConflict(
  css: string,
  kept: 'first' | 'last' | 'configured',
): void {
  const rule = css.split(/[({]/, 1)[0].trimEnd();
  warnOnceInDevBuild(
    `name-conflict:${rule}`,
    `There are two different "${rule}" rules, and the ${kept} one applies to ` +
      'the whole page. Give each its own name.',
  );
}

/** Forgets the warnings given so far. */
export function resetStyleWarnings(): void {
  emittedWarnings.clear();
}
