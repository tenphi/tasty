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
 * Split a style value into tokens. The ESLint plugin reads values with it too,
 * so lint and CSS split a value the same way.
 *
 * - Whitespace separates tokens.
 * - A comma ends a group, and a slash with whitespace around it (`a / b`) ends a
 *   part. Any other slash (`center/cover`) stays in its token.
 * - Quoted strings and parentheses, with everything in them, stay whole.
 */
export function scan(src: string, cb: TokenCallback): void {
  let depth = 0;
  let inQuote: string | 0 = 0;
  let start = 0;
  let i = 0;
  // Track if we just saw a standalone slash separator (whitespace before, whitespace after)
  let pendingSlash = false;

  const flush = (isComma: boolean, isSlash: boolean) => {
    // If we have a pending slash, emit the part break
    const actualSlash = isSlash || pendingSlash;
    pendingSlash = false;

    if (start < i) {
      cb(src.slice(start, i), isComma, actualSlash, start);
    } else if (isComma) {
      cb('', true, false, i); // empty token followed by comma => group break.
    } else if (actualSlash) {
      cb('', false, true, i); // empty token followed by slash => part break.
    }
    start = i + 1;
  };

  for (; i < src.length; i++) {
    const ch = src[i];

    // quote mode
    if (inQuote) {
      if (ch === '\\') i++;
      else if (ch === inQuote) inQuote = 0;
      continue;
    }
    if (ch === '"' || ch === "'") {
      inQuote = ch;
      continue;
    }

    // Parenthesis tracking keeps separators inside any function together.
    if (ch === '(') {
      depth++;
      continue;
    }
    if (ch === ')') {
      if (depth) depth--;
      continue;
    }

    if (!depth) {
      if (ch === ',') {
        flush(true, false);
        continue;
      }
      // Slash is only a separator when surrounded by whitespace (e.g., "a / b")
      // This preserves CSS patterns like "center/cover" as single tokens
      if (ch === '/') {
        const prevIsWhitespace = isWhitespace(src[i - 1]);
        const nextIsWhitespace = isWhitespace(src[i + 1]);
        if (prevIsWhitespace && nextIsWhitespace) {
          // Already flushed by whitespace before, mark pending slash
          pendingSlash = true;
          start = i + 1; // skip the slash character
          continue;
        }
        // Not surrounded by whitespace - treat as part of token
        continue;
      }
      if (isWhitespace(ch)) {
        flush(false, false);
        continue;
      }
    }
  }
  flush(false, false); // tail
}

/**
 * How many parentheses of `src` stay open at its end. Quoted ones don't count,
 * and one that closes nothing is ignored after `onExtraClose` gets its index.
 */
export function countOpenParens(
  src: string,
  onExtraClose?: (index: number) => void,
): number {
  let depth = 0;
  let inQuote: string | 0 = 0;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];

    if (inQuote) {
      if (ch === '\\') i++;
      else if (ch === inQuote) inQuote = 0;
    } else if (ch === '"' || ch === "'") {
      inQuote = ch;
    } else if (ch === '(') {
      depth++;
    } else if (ch === ')') {
      if (depth) depth--;
      else onExtraClose?.(i);
    }
  }
  return depth;
}
