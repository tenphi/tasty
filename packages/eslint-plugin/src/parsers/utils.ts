import { countOpenParens, scan } from '../tasty-source.js';

/**
 * Split on commas outside parentheses and quotes, so a comma inside a function
 * (`steps(2, start)`, `cubic-bezier(0.5, 0, 0.3, 1)`) stays in its part. Like
 * `split(',')`, the parts joined with `,` give back the input.
 */
export function splitTopLevelCommas(src: string): string[] {
  const parts: string[] = [];
  let start = 0;
  for (const token of scanTokens(src)) {
    if (!token.isComma) continue;
    const comma = token.offset + token.value.length;
    parts.push(src.slice(start, comma));
    start = comma + 1;
  }
  parts.push(src.slice(start));
  return parts;
}

/** What is wrong with the parentheses of a value or a state key, if anything. */
export function checkBracketBalance(src: string): string | null {
  let extra = false;
  const open = countOpenParens(src, () => (extra = true));
  if (extra) return 'Unexpected closing parenthesis';
  return open > 0
    ? 'Unbalanced parentheses: missing closing parenthesis'
    : null;
}

export interface ScannedToken {
  value: string;
  isComma: boolean;
  isSlash: boolean;
  offset: number;
}

/** Split a style value into tokens, as Tasty's `scan()` does. */
export function scanTokens(src: string): ScannedToken[] {
  const tokens: ScannedToken[] = [];
  scan(src, (value, isComma, isSlash, offset) => {
    tokens.push({ value, isComma, isSlash, offset });
  });
  return tokens;
}
