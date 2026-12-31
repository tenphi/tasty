export enum Bucket {
  Color,
  Value,
  Mod,
  /**
   * A custom-property reference whose name ends with `-color`, e.g.
   * `$brand-color`. The suffix is the only hint the parser has, so the reference
   * is filed as a color *and* as a value: a color slot finds it, and so does a
   * handler reading `values` — otherwise `padding: '$brand-color'` would find no
   * value and silently emit its default instead.
   */
  ColorValue,
}

/** What `classify()` makes of one token. */
export interface ClassifiedToken {
  bucket: Bucket;
  /** The CSS of the token, as its bucket holds it. */
  processed: string;
  /** The same as `all` and `output` hold it, when that differs. */
  written?: string;
  /** For a dropped token: its group has no meaning without it. */
  isBroken?: boolean;
}

/**
 * A part within a group, representing a slash-separated segment.
 * For example, in `'2px solid #red / 4px'`, there are two parts:
 * - Part 0: `2px solid #red`
 * - Part 1: `4px`
 *
 * A word can be a keyword, which CSS reads in any case, or a name, which keeps
 * its case. `mods`, `values` and `colors` hold words in lower case, to compare
 * with keywords. `all` and `output` hold them as they were written.
 */
export interface StyleDetailsPart {
  mods: string[];
  values: string[];
  colors: string[];
  /** Every token, in order. */
  all: string[];
  /** The CSS of the part: `all`, joined with spaces. */
  output: string;
}

/**
 * A group of style details, representing a comma-separated segment.
 * It has the tokens of all its parts together, for the handlers that don't care
 * about slashes, and each part on its own in `parts`.
 */
export interface StyleDetails {
  input: string;
  output: string;
  /** The mods of all parts */
  mods: string[];
  /** The values of all parts */
  values: string[];
  /** The colors of all parts */
  colors: string[];
  /** All tokens of all parts */
  all: string[];
  /** Slash-separated parts within this group */
  parts: StyleDetailsPart[];
}

export interface ProcessedStyle {
  output: string;
  groups: StyleDetails[];
}

export type UnitHandler = (scalar: number) => string;

export interface ParserOptions {
  functions?: Record<string, (parsed: StyleDetails[]) => string>;
  units?: Record<string, string | UnitHandler>;
  cacheSize?: number;
}

export const makeEmptyPart = (): StyleDetailsPart => ({
  mods: [],
  values: [],
  colors: [],
  all: [],
  output: '',
});

export const makeEmptyDetails = (): StyleDetails => ({
  input: '',
  output: '',
  mods: [],
  values: [],
  colors: [],
  all: [],
  parts: [],
});
