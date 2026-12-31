import { RE_HEX } from '../parser/const';

export function toSnakeCase(str: string): string {
  return str.replace(/[A-Z]/g, (s) => `-${s.toLowerCase()}`);
}

/** A style name without a vendor prefix: `maskSize` for `-webkit-mask-size`. */
export function dropVendorPrefix(name: string): string {
  return name
    .replace(/^-\w+-/, '')
    .replace(/-(\w)/g, (_, letter: string) => letter.toUpperCase());
}

/** The variables that a style sets: the first two by `preset`. */
const SET_BY_STYLE =
  /^(?:(?:\$|--)(?:(bold-font-weight|icon-size)|current-color)|#current)$/;

/**
 * The style names that a name starts with, and `all`, which every other style
 * wins over: `borderTop`, `border` and `all` for `borderTopColor`. A token has
 * none, because each one sets a CSS property of its own. Only for a variable
 * that a style sets too, it is that style: `preset` for `$icon-size`.
 */
export function getShorterNames(name: string): string[] {
  const variable = SET_BY_STYLE.exec(name);
  if (variable) return [variable[1] ? 'preset' : 'color'];

  const words = /^[$#]/.test(name)
    ? []
    : dropVendorPrefix(name).split(/(?=[A-Z])/);

  return words.map((_, i) => words.slice(0, -1 - i).join('') || 'all');
}

/**
 * What a value holds as text: a string, up to the end of the value when nothing
 * closes it, or a `url(` and its address without quotes, which is the one group.
 */
const TEXT = String.raw`"(?:\\[^]|[^"\\]+)*"?|'(?:\\[^]|[^'\\]+)*'?|(?<![\w-])(url\((?:\\[^]|[^"'()\\]+)*)`;

/** A comment, or what {@link TEXT} matches. An escaped quote starts no text. */
const RE_COMMENT_OR_TEXT = new RegExp(
  String.raw`\\[^]|${TEXT}|(\/\*[^]*?\*\/)|\/\*[^]*`,
  'gi',
);

/**
 * Remove CSS comments. One that is never closed stays, and so does what looks
 * like one in a string or in the address of a `url()`.
 */
export function stripComments(src: string): string {
  if (!src.includes('/*')) return src;

  return src.replace(RE_COMMENT_OR_TEXT, (piece, _url, comment) =>
    comment ? '' : piece,
  );
}

/**
 * Normalize a DSL identifier to the CSS custom-property name it emits.
 *
 * CSS custom-property names are case-sensitive, so `$myVar` has to keep its
 * inner case to reference `--myVar`. A leading capital is the one exception:
 * `$Foo` is not a supported way to name a property, so the first character is
 * folded rather than kebab-cased (`--foo`, not `---foo`) and every later
 * character is left alone.
 *
 * A name that starts with a digit reads as a number with a unit in a value
 * (`preset: '2XL'`), so it folds like one: `--2xl`.
 *
 * Every place that turns a `$name` / `#name` identifier into a CSS name goes
 * through this, so authoring a token and referencing it always agree.
 */
export function normalizeDslName(name: string): string {
  if (!name) return name;

  const first = name[0];
  if (first >= '0' && first <= '9') {
    return name.replace(/^\w+/, (word) => word.toLowerCase());
  }

  const lower = first.toLowerCase();

  return lower === first ? name : lower + name.slice(1);
}

/**
 * The pieces of a value that {@link foldDslCase} reads, the first match wins:
 *
 * - a string or the address of a `url()`
 * - `$name`, `$$name`, `#name` or `##name`
 * - `--name`, as in CSS
 * - a number with its unit
 * - a word, escapes included, or a function name with its `(`
 */
const RE_PIECE = new RegExp(
  String.raw`${TEXT}|(\$\$?|##?)([a-z_\u0080-\uffff][\w\-\u0080-\uffff]*)|--[\w-]*|(\d\w*)|(?:\\[^]|[a-z_\u0080-\uffff])(?:\\[^]|[\w\-\u0080-\uffff])*(\()?`,
  'gi',
);

/**
 * Lowercase what the parser reads itself, wherever case means nothing in CSS:
 * function names, units and hex colors.
 *
 * Everything that can be a name in CSS keeps its case: strings, addresses,
 * custom properties and words. A word can also be a keyword, but only the
 * property tells which, so the parser decides per token (see `classify()`).
 *
 * The first letter of a `$name` or `#name` still folds, see
 * {@link normalizeDslName}. A name written out as CSS (`var(--MyVar)`) is kept
 * exactly as written, the way the browser matches it.
 */
export function foldDslCase(src: string): string {
  // Most values are lowercase already.
  if (src.toLowerCase() === src) return src;

  return src.replace(
    RE_PIECE,
    (
      piece: string,
      url?: string,
      sigil?: string,
      name = '',
      number?: string,
      call?: string,
    ) => {
      if (url) return `url(${url.slice(4)}`;

      const isHex = sigil?.[0] === '#' && RE_HEX.test(name.toLowerCase());
      if (isHex || number || call) return piece.toLowerCase();

      return sigil ? sigil + normalizeDslName(name) : piece;
    },
  );
}
