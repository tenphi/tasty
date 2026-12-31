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
 * An escape outside of quotes. The space after a number is a part of it, so in
 * `\32  b` one more has to stay.
 */
const RE_ESCAPE = /^\\(?:[\da-f]{1,6}[ \t\n\r\f]*|[^\n\r\f])/i;

/** What is before a `(` when an address can be after it. */
const RE_URL = /(?:^|[^\w-])url$|\\(?:[\da-f]+[ \t\n\r\f]*|.)[url]*$/i;
/** The same for each browser. Not `u\72l(`, and nobody writes `→url(`. */
const RE_PLAIN_URL = /(?:^|(?<!\\[\da-f]*)[ \t\n\r\f,/:()"'])url$/i;

/** An address, with the `)` that ends it, or the quote of one in quotes. */
const RE_ADDRESS =
  /^(?:[ \t\n\r\f]*["']|[^\\"'()]*(?:\\[^\n\r\f][^\\"'()]*)*\))/;

/** Where the match of `pattern` at `index` ends, or 0. */
function matchEnd(pattern: RegExp, src: string, index: number): number {
  const match = pattern.exec(src.slice(index));
  return match ? index + match[0].length : 0;
}

/**
 * Read the signs of `src` that are not in quotes, in parentheses or in brackets:
 * commas, slashes, semicolons, braces, whitespace, and a `)` that closes
 * nothing. One after a `\` is a letter.
 *
 * Returns what makes the browser read `src` together with the CSS after it, or
 * nothing. A value can come from a user of the app, so this has to see what CSS
 * sees. It is what closes the text that is still open at the end: a quote, `)`,
 * `]` or a comment. Or it is the sign itself: a `{`, a `\` that escapes nothing,
 * the `(` of a `url()` whose address needs quotes, and without `onSign` also a
 * `;` or a `}`. A quote stays open at the end of its line, as in CSS.
 */
export function readSigns(
  src: string,
  onSign?: (ch: string, index: number) => void,
): string {
  // The last one that opened comes first.
  let ends = '';

  for (let i = 0; i < src.length; i++) {
    const code = src.charCodeAt(i);
    // Most are letters and digits. The signs are up to "/", ";", from "[" to "]",
    // "{" and "}".
    if (
      (code > 47 && code < 91 && code !== 59) ||
      (code > 93 && code !== 123 && code !== 125)
    ) {
      continue;
    }

    const ch = src[i];
    const end = ends[0];

    if (end === '"' || end === "'") {
      if (ch === '\\') i++;
      else if (ch === end) ends = ends.slice(1);
      else if (ch === '\n' || ch === '\r' || ch === '\f') return end;
    } else if (ch === '\\') {
      i = matchEnd(RE_ESCAPE, src, i) - 1;
      if (i < 0) return ch;
    } else if (ch === end) {
      ends = ends.slice(1);
    } else if (ch === '"' || ch === "'") {
      ends = ch + ends;
    } else if (ch === '(') {
      // `\000075` with a line break after it, and `rl`, has 11 signs.
      const name = src.slice(Math.max(0, i - 12), i);
      let next = -1;
      if (RE_URL.test(name)) {
        next = RE_PLAIN_URL.test(name) ? matchEnd(RE_ADDRESS, src, i + 1) : 0;
      }
      // Each level is read by itself, and too many of them overflow the stack.
      if (!next || ends[99]) return ch;
      if (src[next - 1] === ')') i = next - 1;
      else ends = ')' + ends;
    } else if (ch === '[') {
      ends = ']' + ends;
    } else if (ch === '{') {
      return ch;
    } else if (ch === '/' && src[i + 1] === '*') {
      i = src.indexOf('*/', i + 2) + 1;
      if (!i) return '*/';
    } else if (!end) {
      if (onSign) onSign(ch, i);
      else if (ch === ';' || ch === '}') return ch;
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
