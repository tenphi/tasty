import { CSS_WIDE_KEYWORDS } from '../parser/const';

/** The values of the other longhands, which an `animation` item can hold. */
const LONGHAND_KEYWORDS = new Set(
  'auto normal running paused reverse alternate alternate-reverse forwards backwards both infinite ease linear ease-in ease-out ease-in-out step-start step-end'.split(
    ' ',
  ),
);

/** An identifier that can name keyframes — not a number, string or function. */
const RE_NAME = /^(?:--|-?[a-zA-Z_\u0080-￿])[\w\-\u0080-￿]*$/;

/**
 * Whether a word can't name keyframes in `animation` or `animation-name`.
 * `Reverse` is a direction in `animation`, and a name in `animation-name`.
 */
export function isAnimationKeyword(property: string, word: string): boolean {
  const keyword = word.toLowerCase();
  return (
    keyword === 'none' ||
    CSS_WIDE_KEYWORDS.has(keyword) ||
    (property === 'animation' && LONGHAND_KEYWORDS.has(keyword))
  );
}

/**
 * The keyframes names in the list of `animation` or `animation-name`, one for
 * each item that has a name.
 *
 * Items split at top-level commas only, and a function is one token: the comma
 * and the `end` in `steps(4, end)` belong to the timing function, not to a new
 * item or a name.
 */
export function scanAnimationNames(property: string, value: string): string[] {
  const names: string[] = [];
  let found = false;
  let start = -1;
  let depth = 0;
  let quote = '';

  const endToken = (end: number) => {
    if (start === -1) return;
    const token = value.slice(start, end);
    start = -1;

    // The first name of an item is its name.
    if (!found && RE_NAME.test(token) && !isAnimationKeyword(property, token)) {
      names.push(token);
      found = true;
    }
  };

  for (let i = 0; i < value.length; i++) {
    const ch = value[i];

    if (quote) {
      if (ch === '\\') i++;
      else if (ch === quote) quote = '';
      continue;
    }

    if (depth === 0 && (ch === ',' || /\s/.test(ch))) {
      endToken(i);
      if (ch === ',') found = false;
      continue;
    }

    if (start === -1) start = i;

    if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '\\') i++;
    else if (ch === '(') depth++;
    else if (ch === ')' && depth > 0) depth--;
  }

  endToken(value.length);

  return names;
}
