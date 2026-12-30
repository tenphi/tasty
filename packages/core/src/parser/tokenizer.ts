/** `offset` is where the token starts in the source. */
type TokenCallback = (
  token: string,
  isComma: boolean,
  isSlash: boolean,
  offset: number,
) => void;

const isWhitespace = (ch: string | undefined): boolean =>
  ch === ' ' || ch === '\n' || ch === '\t' || ch === '\r' || ch === '\f';

/**
 * Read the signs of `src` that are not in quotes, in parentheses or in brackets:
 * commas, slashes, whitespace, and a `)` that closes nothing. One after a `\` is
 * a letter.
 *
 * Returns what closes the text that is still open at the end: a quote, `)`, `]`
 * or a comment. It is empty when nothing is open. A quote stays open at the end
 * of its line, as in CSS.
 */
export function readSigns(
  src: string,
  onSign?: (ch: string, index: number) => void,
): string {
  // The last one that opened comes first.
  let ends = '';

  for (let i = 0; i < src.length; i++) {
    const code = src.charCodeAt(i);
    // Most are letters and digits. Only up to "/" and from "[" to "]" are signs.
    if (code > 93 || (code > 47 && code < 91)) continue;

    const ch = src[i];
    const end = ends[0];

    if (ch === '\\') {
      i++;
    } else if (ch === end) {
      ends = ends.slice(1);
    } else if (end === '"' || end === "'") {
      if (ch === '\n') return end;
    } else if (ch === '"' || ch === "'") {
      ends = ch + ends;
    } else if (ch === '(') {
      ends = ')' + ends;
    } else if (ch === '[') {
      ends = ']' + ends;
    } else if (!end) {
      // In parentheses, it can be the address of a `url()`.
      if (src.startsWith('/*', i) && !src.includes('*/', i + 2)) return '*/';
      onSign?.(ch, i);
    }
  }

  return ends[0] ?? '';
}

/**
 * Split a style value into tokens. The ESLint plugin reads values with it too,
 * so lint and CSS split a value the same way.
 *
 * - Whitespace separates tokens.
 * - A comma ends a group, and a slash with whitespace around it (`a / b`) ends a
 *   part. Any other slash (`center/cover`) stays in its token.
 * - Quoted strings, parentheses and brackets, with everything in them, stay
 *   whole. One that nothing closes takes the rest of the value.
 */
export function scan(src: string, cb: TokenCallback): void {
  let start = 0;

  /** An empty token stands only for the end of a group. */
  const flush = (end: number, isComma: boolean) => {
    if (start < end || isComma) {
      cb(src.slice(start, end), isComma, false, start);
    }
    start = end + 1;
  };

  readSigns(src, (ch, i) => {
    if (ch === ',') {
      flush(i, true);
    } else if (isWhitespace(ch)) {
      flush(i, false);
    } else if (
      ch === '/' &&
      isWhitespace(src[i - 1]) &&
      isWhitespace(src[i + 1])
    ) {
      // The whitespace before it has ended the token.
      start = i + 1;
      cb('', false, true, start);
    }
  });
  flush(src.length, false);
}
