import { checkInDevBuild, warnOnceInDevBuild } from './warnings';

/**
 * The value of a style as its handler gets it. An empty string, or only spaces,
 * is no value, as `false` is. An array isn't one either.
 */
export function dropEmptyValue<T>(styleName: string, value: T): T | false {
  if (typeof value !== 'string') {
    if (!Array.isArray(value)) return value;

    checkInDevBuild(() =>
      warnOnceInDevBuild(
        `array:${styleName}`,
        `"${styleName}" has an array, [${value}], so Tasty ignores it. ` +
          `Write one value, as a string or a number.`,
      ),
    );
    return false;
  }
  if (value.trim()) return value;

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
