/**
 * Every keyword an `animation` shorthand item can hold besides its name: the
 * values of the other longhands, plus the CSS-wide keywords.
 */
const NON_NAME_KEYWORDS = new Set(
  'none initial inherit unset revert revert-layer auto normal running paused reverse alternate alternate-reverse forwards backwards both infinite ease linear ease-in ease-out ease-in-out step-start step-end'.split(
    ' ',
  ),
);

/** An identifier that can name keyframes — not a number, string or function. */
const RE_NAME = /^(?:--|-?[a-zA-Z_\u0080-￿])[\w\-\u0080-￿]*$/;

function isName(token: string): boolean {
  return RE_NAME.test(token) && !NON_NAME_KEYWORDS.has(token.toLowerCase());
}

/**
 * The keyframes names in an `animation` / `animation-name` list, one for each
 * item that has a name.
 *
 * Items split at top-level commas only, and a function is one token: the comma
 * and the `end` in `steps(4, end)` belong to the timing function, not to a new
 * item or a name.
 */
export function scanAnimationNames(value: string): string[] {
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
    if (!found && isName(token)) {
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
