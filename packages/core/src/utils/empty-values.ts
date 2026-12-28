import { warnOnceInDevBuild } from './warnings';

/**
 * The value of a style as its handler gets it. An empty string, or only spaces,
 * is no value, as `false` is.
 */
export function dropEmptyValue<T>(styleName: string, value: T): T | false {
  if (typeof value !== 'string' || value.trim()) return value;

  if (styleName === 'content') {
    warnOnceInDevBuild(
      'empty-content',
      `"content" has an empty string, which is no value. For an empty box, ` +
        `write content: '""'.`,
    );
  }
  return false;
}

/**
 * Whether what a handler returns for a CSS property is a value. CSS has no
 * booleans: a style without a default passes `true` on.
 */
export function isDeclarationValue(value: unknown): boolean {
  return value != null && value !== '' && typeof value !== 'boolean';
}
