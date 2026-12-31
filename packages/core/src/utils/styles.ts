import { CSS_WIDE_KEYWORDS, RE_ANY_VALUE_FUNC, RE_HEX } from '../parser/const';
import { StyleParser } from '../parser/parser';
import { registerDefaultFunctions } from '../plugins/defaults';

import type { ProcessedStyle, StyleDetails } from '../parser/types';

import { isColorKeyword } from './color-math';
import { parseAlphaMix } from './color-space';
import { checkInDevBuild, checkInDevEnv, warnOnceInDevBuild } from './warnings';

export type StyleValue<T = string> = T | boolean | number | null | undefined;

/**
 * Normalize a color token value.
 * - Boolean `true` is converted to `'transparent'`
 * - Boolean `false` returns `null` (signals the token should be skipped)
 * - Other values are returned as-is
 *
 * @param value - The raw token value
 * @returns Normalized value or null if the token should be skipped
 */
export function normalizeColorTokenValue<T>(
  value: T | boolean,
): T | 'transparent' | null {
  if (value === true) {
    return 'transparent';
  }
  if (value === false) {
    return null;
  }
  return value as T;
}

/**
 * Makes `''`, the default state of Tasty 3, an error. The type is the text that
 * TypeScript prints.
 */
export interface NoOldDefaultState {
  ''?: 'The default state is `_`, not an empty string. Run `npx tastyle migrate` on your code. If the style comes from a package, update the package.';
}

/** The state keys with a fixed meaning. */
export interface ReservedStates<V> extends NoOldDefaultState {
  /** The default state: applies when no other state of the map does. */
  _?: V;
  /** The fallback floor: always applies, under every other state of the map. */
  __?: V;
}

/**
 * Values by state. `undefined` is as if the state was not written, `null` is no
 * such state, and `false` is a state in which nothing applies.
 */
export type StateMap<V> = Record<string, V> & ReservedStates<V>;

export type StyleValueStateMap<T = string> = StateMap<
  StyleValue<T> | '@inherit'
>;

/**
 * Combined type for style values that can be either a direct value or a state map.
 * Use this for component props that accept style values.
 */
export type StylePropValue<T = string> = StyleValue<T> | StyleValueStateMap<T>;

/**
 * One dependency value as a style handler receives it: already resolved for a
 * single state, but still the **raw authored DSL string** (`'2x'`, `'#purple.5'`).
 * Handlers parse it themselves via {@link parseStyle} / {@link parseColor}.
 */
export type ResolvedStyleValue = StyleValue<string>;

/**
 * The dependency map a handler receives — one resolved value per style name it
 * handles or reads.
 */
export type StyleHandlerProps<TDeps extends string = string> = Partial<
  Record<TDeps, ResolvedStyleValue>
>;

/**
 * One set of CSS declarations returned by a style handler.
 *
 * Keys are **kebab-case** CSS property names (`'background-color'`, not
 * `backgroundColor`) or `--custom-property` names. Values are stringified, so
 * numbers are accepted. `$` is reserved as a selector suffix.
 */
export type CSSMap = {
  /** Selector suffix (or suffixes) these declarations apply to, e.g. `'& > *'`. */
  $?: string | string[];
} & Record<string, string | number | (string | number)[] | undefined>;

export type StyleHandlerResult = CSSMap | CSSMap[] | null | void;

export type RawStyleHandler<TProps extends object = StyleHandlerProps> = (
  props: TProps,
) => StyleHandlerResult;

/**
 * The style names a handler receives. It runs when any of them is present in a
 * styles object. No name is in both lists.
 */
export interface StyleHandlerNames<
  THandles extends readonly string[] = readonly string[],
  TReads extends readonly string[] = readonly string[],
> {
  /** The names it handles. Each style name has one handler. */
  readonly handles: THandles;
  /**
   * The names it only reads to decide its output, such as `gap` reading
   * `display`. Another handler handles them, and replacing that handler leaves
   * this one in place.
   */
  readonly reads: TReads;
}

/** A finished handler, as `defineHandler()` returns it. */
export type StyleHandler<TProps extends object = StyleHandlerProps> =
  RawStyleHandler<TProps> & StyleHandlerNames;

/**
 * The handler type used by the registry (`STYLE_HANDLER_MAP`), with parameter
 * variance erased.
 *
 * Handlers declare narrow, hand-written dependency types — `({ fill }: { fill?:
 * string }) => …` — which under `strictFunctionTypes` are not assignable to a
 * wider parameter type. The registry stores handlers of many different dependency
 * shapes together, so it needs the erased form. Prefer {@link StyleHandler} (or
 * {@link defineHandler}) when writing a handler; this type is for code that
 * inspects the registry.
 */
export type AnyStyleHandler = ((
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  props: any,
) => StyleHandlerResult) &
  StyleHandlerNames;

/**
 * What `handlers` of configure() and of a plugin take:
 * - a plain function, which handles its key name
 * - a handler from {@link defineHandler}, which handles and reads the names it
 *   declares, or a built-in one from `styleHandlers`
 */
export type StyleHandlerDefinition<TDeps extends string = string> =
  RawStyleHandler<StyleHandlerProps<TDeps>>;

export interface ParsedColor {
  color?: string;
  name?: string;
  opacity?: number;
}

export type StyleMap = Record<string, StyleValue | StyleValueStateMap>;

// Precompiled regex patterns for parseColor optimization
// Match var(--name-color...) and extract the name, regardless of fallbacks.
// Anchored: a reference inside a color function is an *argument* of that color,
// not the color's own name — `color-mix(in oklab, var(--purple-color) 50%, …)`
// is not named `purple`.
const COLOR_VAR_PATTERN = /^var\(--([a-z0-9-]+)-color[,)]/;
/** The alpha of a color function, after a slash or as the fourth value. */
const ALPHA_PATTERN =
  /^(?:rgb|hsl|hwb|(?:ok)?l(?:ab|ch)|color\().*(?:\/|(?:,[^,]+){2},)\s*([\d.]+)(%?)\)$/;
/** A color function and nothing after it. A function in it can have no other. */
const RE_COLOR_CALL =
  /^(?:rgba?\(|hsla?\(|(?:ok)?lch\(|var\(--[a-z0-9-]+-color(?=[,)]))(?:[^()]|\([^()]*\))*\)(?:\s*!important)?$/;
/**
 * Something in a color function that only the parser can resolve: a `#token`, a
 * `$prop`, or a nested function other than `var()` and `calc()`, which can be
 * one of Tasty's own (`okhsl()`) or a custom one.
 */
const RE_NEEDS_PARSER = /[#$]|[^\w-](?!(?:var|calc)\()[\w-]+\(/i;

function isSimpleColorFast(val: string): boolean {
  const c0 = val.charCodeAt(0);

  if (c0 !== 35 && RE_NEEDS_PARSER.test(val)) return false;

  // Cheap first-character dispatch for the shapes that have one. A miss must
  // fall through rather than answer `false`: the color keywords start with
  // every letter these cases claim — `red`, `hotpink`, `lime`, `orange`,
  // `violet`, `coral`, `teal`, `Highlight` — and each one is a color too.
  switch (c0) {
    case 35: // '#'
      // `#added` is a token: no hex color has five digits.
      return RE_HEX.test(val.slice(1).toLowerCase());
    case 104: // 'h'
    case 108: // 'l'
    case 111: // 'o'
    case 114: // 'r'
    case 118: // 'v'
      if (RE_COLOR_CALL.test(val)) return true;
      break;
    case 99: // 'c'
      if (val === 'currentColor' || val === 'currentcolor') return true;
      break;
    case 116: // 't'
      if (val === 'transparent') return true;
      break;
  }

  // A named or system color passes through as authored, case included.
  return isColorKeyword(val);
}

export const CUSTOM_UNITS = {
  r: '6px',
  cr: '10px',
  bw: '1px',
  ow: '3px',
  x: '8px',
  sf: function sf(num: number) {
    return `minmax(0, ${num}fr)`;
  },
};

export const DIRECTIONS = ['top', 'right', 'bottom', 'left'];

// Lazy-initialized to break the circular dependency:
// parser.ts → classify.ts → utils/styles.ts → parser.ts
let __tastyParser: StyleParser | null = null;

function getOrCreateParser(): StyleParser {
  if (!__tastyParser) {
    __tastyParser = new StyleParser({ units: CUSTOM_UNITS });
    __tastyParser.setFunctions(__tastyParseFunctions);
    // Register built-in color functions (okhsl/okhst) as ordinary parse
    // functions. Done lazily here so zero-config usage works regardless of
    // module initialization order or tree-shaking.
    registerDefaultFunctions();
  }
  return __tastyParser;
}

// Registry for user-provided custom functions that the parser can call.
// It is updated through the `customFunc` helper exported below and through
// `configure()`. Built-in color functions (okhsl/okhst) are registered lazily
// by `registerDefaultFunctions()` rather than seeded here, so they go through
// the exact same path as any third-party plugin.
const __tastyParseFunctions: Record<
  string,
  (groups: StyleDetails[]) => string
> = {};

/**
 * Register a parse-time function.
 *
 * @internal Use `configure({ functions })`. This bypasses the configuration lock
 * and is kept only for the lazy default-function bootstrap and the `@function`
 * polyfill, both of which must register after `configure()` has run.
 */
export function customFunction(
  name: string,
  fn: (groups: StyleDetails[]) => string,
) {
  __tastyParseFunctions[name] = fn;
  getOrCreateParser().setFunctions(__tastyParseFunctions);
}

/**
 * Reset parse functions back to the built-in set (okhsl/okhst).
 *
 * @internal Called by `resetConfig()`.
 */
export function resetGlobalParseFunctions(): void {
  for (const key of Object.keys(__tastyParseFunctions)) {
    delete __tastyParseFunctions[key];
  }
  // Re-register the default color functions so they survive a config reset.
  registerDefaultFunctions();
  getOrCreateParser().setFunctions(__tastyParseFunctions);
}

/**
 * Get the global StyleParser instance.
 * Used by configure() to apply parser configuration.
 */
export function getGlobalParser(): StyleParser {
  return getOrCreateParser();
}

/**
 * The live parse-function registry.
 *
 * @internal Returns the mutable internal map; writing to it bypasses the
 * parser's cache invalidation, so the write silently does not take effect.
 * Read-only, internal use.
 */
export function getGlobalParseFunctions(): Record<
  string,
  (groups: StyleDetails[]) => string
> {
  return __tastyParseFunctions;
}

// ============================================================================
// Global Predefined Tokens
// ============================================================================

const DEFAULT_PREDEFINED_TOKENS = { '#clear': 'transparent' };

/**
 * Storage for predefined tokens that are replaced during style parsing.
 * Keys are token names (with $ or # prefix), values are pre-processed CSS values.
 */
let __globalPredefinedTokens: Record<string, string> = {
  ...DEFAULT_PREDEFINED_TOKENS,
};

/**
 * Set global predefined tokens.
 * Called from configure() after processing token values.
 * Merges with existing tokens (new tokens override existing ones with same key).
 * Keys are kept in lowercase, because a token is found in any case.
 * @internal
 */
export function setGlobalPredefinedTokens(
  tokens: Record<string, string>,
): void {
  const normalizedTokens: Record<string, string> = {};
  for (const [key, value] of Object.entries(tokens)) {
    const lowerKey = key.toLowerCase();
    const lowerValue = value.toLowerCase();

    // Warn if trying to use bare #current to define other color tokens
    // #current represents currentcolor which cannot be used as a base for recursive token resolution
    // Note: #current.5 (with opacity) is allowed since it resolves to a concrete color-mix value
    if (lowerKey.startsWith('#') && lowerValue === '#current') {
      warnOnceInDevBuild(
        `current-color-token:${key}`,
        `Using #current to define color token "${key}" is not supported. ` +
          `The #current token represents currentcolor which cannot be used as a base for other tokens.`,
      );
      continue; // Skip this token
    }

    normalizedTokens[lowerKey] = value;
  }
  // Merge with existing tokens (consistent with how states, units, and parse functions are handled)
  __globalPredefinedTokens = {
    ...__globalPredefinedTokens,
    ...normalizedTokens,
  };
  // Clear parser cache since token values affect parsing
  getOrCreateParser().clearCache();
}

/**
 * Get the current global predefined tokens, including built-in defaults.
 */
export function getGlobalPredefinedTokens(): Record<string, string> {
  return __globalPredefinedTokens;
}

/**
 * Reset global predefined tokens to the built-in defaults.
 * Used by runtime and build-time configuration resets, and by tests.
 * @internal
 */
export function resetGlobalPredefinedTokens(): void {
  __globalPredefinedTokens = { ...DEFAULT_PREDEFINED_TOKENS };
  // Clear parser cache since token availability affects parsing
  getOrCreateParser().clearCache();
}

/**
 * Parses a value of the style language, such as `'2x #purple.5'`. `output` is
 * the CSS of the whole value, and `groups` has its parts between the commas.
 */
export function parseStyle(value: StyleValue): ProcessedStyle {
  let str: string;

  if (typeof value === 'string') {
    str = value;
  } else if (typeof value === 'number') {
    str = String(value);
  } else {
    // boolean, null, undefined, objects etc. → empty string
    str = '';
  }

  return getOrCreateParser().process(str);
}

/** What only the parser can read: a `$name`, and what can break the CSS. */
const RE_PARSED_SIGN = /[$;{}"'([]|\/\*/;

/**
 * Substitute custom-property references (`$ident` → `var(--ident)`) inside a
 * value a handler would otherwise emit to CSS verbatim.
 *
 * Handlers for keyword-valued properties (`display`, `align`, `text-transform`,
 * `overflow`, …) pass their input straight through, since there are no units or
 * color tokens to resolve. That leaked the raw DSL into the stylesheet:
 * `display: '$my-display'` emitted `display: $my-display`, which the browser
 * drops as invalid.
 *
 * Values with none of these signs skip the parser. The result is empty for a
 * value that the parser dropped, and an empty declaration isn't written.
 */
export function resolveCustomProperties(value: string): string {
  return RE_PARSED_SIGN.test(value) ? parseStyle(value).output : value;
}

/**
 * Whether a value has a "+" with spaces that should join colors. The parser
 * warns about it, so a style doesn't. Only for a check in development.
 */
export function isSpacedCompound(value: string): boolean | undefined {
  return checkInDevBuild(() =>
    /(?<![^\s,(])#[^\s,()]*(\s+\+\s*|\+\s+)#/.test(value),
  );
}

/**
 * The color of a value that can be only a color, such as a color token. Warns
 * when there is something next to it: another color, or the percentage of a mix.
 */
export function firstColorOf(
  value: string,
  { groups }: ProcessedStyle,
): string | undefined {
  const color = groups.find((group) => group.colors.length)?.colors[0];

  checkInDevEnv(() => {
    if (!color || (groups.length === 1 && groups[0].all.length === 1)) return;
    if (isSpacedCompound(value)) return;

    const isMix =
      groups.flatMap(({ colors }) => colors).length > 1 ||
      groups.some(({ values }) => values.some((part) => part.endsWith('%')));
    warnOnceInDevBuild(
      `first-color-only:${value}`,
      `"${value}": ` +
        (isMix
          ? 'only the first color is used here. To paint a color over ' +
            'another one, join them with a plus: "#surface+#dark.04".'
          : 'only the color is used here. The rest is ignored.'),
    );
  });
  return color;
}

/**
 * Whether the value of a color token has no color that Tasty can see, but the
 * browser can find one: a CSS-wide keyword, or one function such as `var()`.
 */
export function isOpaqueColor({ groups, output }: ProcessedStyle): boolean {
  return (
    CSS_WIDE_KEYWORDS.has(output) ||
    (groups.length === 1 &&
      groups[0].all.length === 1 &&
      !groups[0].colors.length &&
      RE_ANY_VALUE_FUNC.test(output))
  );
}

/**
 * Parse color. Find it value, name and opacity.
 * Optimized to avoid heavy parseStyle calls for simple color patterns.
 */
export function parseColor(val: string, ignoreError = false): ParsedColor {
  // Early return for non-strings or empty values
  if (typeof val !== 'string') {
    val = String(val ?? '');
  }

  val = val.trim();
  if (!val) return {};

  // Fast path: Check if it's a simple color pattern that doesn't need full parsing
  const isSimpleColor = isSimpleColorFast(val);

  let firstColor: string;
  if (isSimpleColor) {
    // For simple colors, use the value directly without parsing
    firstColor = val;
  } else {
    const processed = parseStyle(val);
    const extractedColor = firstColorOf(val, processed);

    if (!extractedColor) {
      checkInDevBuild(() => {
        // What the parser dropped has a warning already.
        if (ignoreError || !processed.output) return;
        warnOnceInDevBuild(`color:${val}`, 'unable to parse color:', [val]);
      });
      return {};
    }

    firstColor = extractedColor;
  }

  // `#name.alpha` fades the color with `color-mix()`, so the name and the
  // opacity are read off the parts rather than the whole.
  const faded = parseAlphaMix(firstColor);
  const baseColor = faded ? faded.color : firstColor;

  // Extract color name (if present) from variable pattern using precompiled regex
  const nameMatch = baseColor.match(COLOR_VAR_PATTERN);

  let opacity: number | undefined;
  if (faded) {
    // A `$prop` alpha (`calc(var(--prop) * 100%)`) has no number to report.
    const v = parseFloat(faded.percentage);
    if (!isNaN(v)) opacity = v;
  } else {
    const [, alpha, percent] = baseColor.match(ALPHA_PATTERN) ?? [];
    if (alpha) opacity = percent ? +alpha : +alpha * 100;
  }

  return {
    color: firstColor,
    name: nameMatch ? nameMatch[1] : undefined,
    opacity,
  };
}

// ============================================================================
// Style Stringification
// ============================================================================

const stringified = new WeakMap<object, string>();

/**
 * A string that identifies styles or one value of them, for the keys of the
 * caches. An object keeps its string, so it is not read again.
 *
 * The order of the keys is significant. A state map resolves by it (later keys
 * win), so `{ _: A, checked: B, disabled: C }` and
 * `{ _: A, disabled: C, checked: B }` style a checked, disabled element
 * differently and must not share a key. The rules of an element follow it:
 * after `borderTopColor`, a `borderBlockColor` sets the same edge again.
 *
 * A key that is `undefined` is left out, as if it was not written. `NaN` is not
 * `null`, as it is in JSON.
 */
export function stringifyStyles(value: unknown): string {
  if (typeof value === 'string') return JSON.stringify(value);
  if (value === null || typeof value !== 'object') return String(value);

  const cached = stringified.get(value);
  if (cached !== undefined) return cached;

  let result: string;
  if (Array.isArray(value)) {
    result = '[' + value.map(stringifyStyles).join(',') + ']';
  } else {
    const obj = value as Record<string, unknown>;
    result = '{';
    for (const key of Object.keys(obj)) {
      if (obj[key] === undefined) continue;
      if (result.length > 1) result += ',';
      result += `${JSON.stringify(key)}:${stringifyStyles(obj[key])}`;
    }
    result += '}';
  }

  stringified.set(value, result);
  return result;
}
