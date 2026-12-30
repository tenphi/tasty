/**
 * Fast string hash (FNV-1a, 32 bits) for class names and deduplication keys.
 * Not cryptographic.
 *
 * `@tenphi/tasty` 3 uses djb2, so a style has another class name there, and both
 * can run on one page. In djb2, `2rem` and `40em` also have the same hash.
 */
export function hashString(str: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash = Math.imul(hash ^ str.charCodeAt(i), 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

/**
 * What stands for an at-rule next to the class names, in the list of what the
 * server wrote and in the `href` of a `<style>`. A class name has no `@`.
 */
export const hashAtRule = (css: string): string => `@${hashString(css)}`;
