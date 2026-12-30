import { isLowerColorKeyword } from '../utils/color-math';
import { isTransparent, mixColorAlpha } from '../utils/color-space';
import { getGlobalPredefinedTokens } from '../utils/styles';
import { foldDslCase } from '../utils/string';
import { checkInDevBuild, warnOnceInDevBuild } from '../utils/warnings';

import {
  COLOR_FUNCS,
  CSS_WIDE_KEYWORDS,
  DERIVED_COLOR_FUNCS,
  POLYMORPHIC_COLOR_FUNC,
  RE_ANY_VALUE_FUNC,
  RE_COLOR_LAYER,
  RE_COLOR_NAME,
  RE_COLOR_VAR,
  RE_CURRENT_ALPHA,
  RE_FALLBACK,
  RE_FUNC_CALL,
  RE_HEX,
  RE_NAME,
  RE_NUMBER,
  RE_RAW_UNIT,
  RE_STRAY_SIGN,
  RE_TOKEN_ALPHA,
  RE_UNIT_NUM,
  RE_VENDOR_KEYWORD,
  VALUE_KEYWORDS,
  canonicalFuncName,
  isCompound,
  readNameToken,
} from './const';
import { StyleParser } from './parser';
import { readSigns, scan } from './tokenizer';
import type {
  ClassifiedToken,
  ParserOptions,
  ProcessedStyle,
  StyleDetails,
} from './types';
import { Bucket } from './types';

/** A token that is left out: there is nothing in it, or it would be broken CSS. */
const DROPPED: ClassifiedToken = { bucket: Bucket.Mod, processed: '' };
/** A dropped token that leaves its group without a meaning. */
const BROKEN: ClassifiedToken = { ...DROPPED, isBroken: true };

/**
 * Convert an opacity suffix to the percentage `color-mix()` needs, by shifting
 * the decimal point rather than multiplying: `.07` is `7%`, not the
 * `7.000000000000001%` that `parseFloat('.07') * 100` produces.
 */
function alphaSuffixToPercentage(rawAlpha: string): string {
  if (rawAlpha.startsWith('$')) {
    // A mix percentage cannot be a `<number>`, so the reference has to be scaled.
    return `calc(var(--${rawAlpha.slice(1)}) * 100%)`;
  }
  if (rawAlpha === '0') return '0%';

  const digits = rawAlpha.length === 1 ? `${rawAlpha}0` : rawAlpha;
  const whole = String(Number(digits.slice(0, 2)));
  const fraction = digits.slice(2).replace(/0+$/, '');

  return `${fraction ? `${whole}.${fraction}` : whole}%`;
}

/** Apply an opacity suffix to a color. See {@link mixColorAlpha}. */
function fadeColor(color: string, rawAlpha: string): string {
  return mixColorAlpha(color, alphaSuffixToPercentage(rawAlpha));
}

/**
 * Compile a compound color, `#base+#layer.N+…`, to one color: each layer is
 * painted at its opacity over everything before it, left to right.
 *
 * `color-mix(in srgb, L a, B)` is exactly an opaque `L` drawn at alpha `a` over
 * `B`, and the mix is premultiplied, so this holds for a translucent `B` too.
 * That is why the layers mix in sRGB, the space browsers composite in. A layer
 * has to be opaque: the premultiplied mix counts its own alpha as well, and
 * lowers the alpha of the result, which no opacity suffix can undo.
 *
 * Returns `null` when an operand is not a color.
 */
function layerColors(
  token: string,
  opts: ParserOptions,
  recurse: (str: string) => ProcessedStyle,
): string | null {
  const operands = token.split('+').map((part) => part.match(RE_COLOR_LAYER));
  if (operands.some((match) => !match)) return null;

  const colorOf = (input: string) => {
    const { bucket, processed } = classify(input, opts, recurse);
    return bucket === Bucket.Color || bucket === Bucket.ColorValue
      ? processed
      : null;
  };

  const [base, ...layers] = operands as RegExpMatchArray[];
  let result = colorOf(base[0]);
  if (result === null) return null;

  for (const [, name, rawAlpha] of layers) {
    const color = colorOf(name);
    if (color === null) return null;

    // A transparent layer paints nothing.
    if (isTransparent(color)) continue;

    if (rawAlpha === undefined) {
      checkInDevBuild(() =>
        warnOnceInDevBuild(
          `compound-color-opaque:${token}`,
          `"${token}" is just "${name}": a layer without an opacity covers ` +
            `everything before it. If "${name}" is solid, give it an opacity, ` +
            `such as "${name}.04". If it is partly transparent, it can't be a ` +
            `layer: paint it over the \`fill\` with ` +
            `\`image: "linear-gradient(${name}, ${name})"\`.`,
        ),
      );
      result = color;
      continue;
    }

    const opacity = alphaSuffixToPercentage(rawAlpha);
    if (opacity === '0%') continue;

    // Over a transparent base, a layer is just its fade: `#clear+#dark.04` is
    // `#dark.04`, and compiles to the same thing.
    result = isTransparent(result)
      ? mixColorAlpha(color, opacity)
      : `color-mix(in srgb, ${color} ${opacity}, ${result})`;
  }

  return result;
}

/** Whether parsed function arguments hold a color. */
function hasColorArgs(parsed: ProcessedStyle): boolean {
  return parsed.groups.some((group) => group.colors.length > 0);
}

/**
 * Whether a value holds what can only be a color. A `$name-color`, which is in
 * `values` too, and a `var()` with no `#name` in it can also be a number.
 */
function holdsColor(parsed: ProcessedStyle): boolean {
  return parsed.groups.some(({ colors, values, input }) =>
    colors.some(
      (color) =>
        !values.includes(color) &&
        (!color.startsWith('var(') || input.includes('#')),
    ),
  );
}

/**
 * Whether a parsed group is a single color, which is what makes a reference's
 * fallback a color fallback: `var(--accent, Highlight)`, `($accent, #purple)`.
 *
 * A reference can hold anything, so the parser cannot type it from its name, but
 * its fallback is a value of the type the reference is used as. A fallback made
 * of more than one token (`var(--x, 1px solid red)`) is a whole shorthand, not a
 * color, and leaves the reference untyped.
 */
function isSingleColor(group: StyleDetails | undefined): boolean {
  return !!group && group.all.length === 1 && group.colors.length === 1;
}

/**
 * Classify the value of a replace token. An untyped reference in a `#name`, such
 * as `var(--brand)` or `if(…)`, is meant as a color, so it can be read as one
 * too.
 */
function classifyReplacement(
  name: string,
  value: string,
  opts: ParserOptions,
  recurse: (str: string) => ProcessedStyle,
): ClassifiedToken {
  // Fold the token value the same way the parser folds its input.
  const result = classify(foldDslCase(value), opts, recurse);

  return name[0] === '#' &&
    result.bucket === Bucket.Value &&
    RE_ANY_VALUE_FUNC.test(result.processed)
    ? { ...result, bucket: Bucket.ColorValue }
    : result;
}

/** Where the parenthesis that opens at `openIdx` closes. */
function closingParen(token: string, openIdx: number): number {
  let end = -1;
  readSigns(token.slice(openIdx + 1), (ch, index) => {
    if (ch === ')' && end < 0) end = openIdx + 1 + index;
  });
  return end;
}

/**
 * Warns about math that CSS can't read: it needs a sign between two values, and
 * spaces around `+` and `-`. A unit of Tasty needs them around `*` and `/` too,
 * because it is only read in a token of its own.
 *
 * `token` is a function call or a group in parentheses, and `parsed` is what is
 * in it.
 */
function checkMath(
  token: string,
  parsed: ProcessedStyle,
  opts: ParserOptions,
): void {
  checkInDevBuild(() => {
    const { groups } = parsed;
    const { units = {} } = opts;
    const prefix = token.slice(0, token.indexOf('('));
    // `2*(1x + 2x)` is right in math, so the name of the function is after `2*`.
    const name = prefix.replace(/^.*[*/]/, '');
    // Another name can be a selector: `li:nth-child(2n+1)`.
    if (/[^\w%.+-]/.test(name)) return;

    const isMath = /^(calc|min|max|clamp|round|mod|rem|abs|hypot)?$/.test(name);
    // In another function, a sign next to a number or a `)` is all that can be
    // wrong.
    if (!isMath && !/[\d)][\w%.]*[-+*/]|^[-+]/.test(token)) return;

    // `1x+2x`, but not `1e-3` or `--a-1-b`.
    const isSum = (text: string) =>
      /(?:(?<![\w.]|[\w-]-)[\d.]+[a-z%]*|\))(?<!\de)[-+]/.test(text);
    const isProduct = (text: string) =>
      /[*/]/.test(text) &&
      (text.includes('$') ||
        [...text.matchAll(/(?<![\w-])[\d.]+([a-z]\w*)/g)].some(
          ([, unit]) => unit in units,
        ));
    const withSpaces = (text: string) =>
      text.replace(
        /((?:[$a-z_]|--)[\w-]*|(?:\d*\.)?\d+[a-z%]*|\))(?:\s*(?<!\de)([-+*/])\s*(?=[-+]?[\w.$(]))?/gi,
        (all, value: string, sign?: string) =>
          sign ? `${value} ${sign} ` : all,
      );

    const joined = groups
      .flatMap(({ mods }) => mods)
      .find((mod) =>
        isMath
          ? isSum(mod) || isProduct(mod)
          : /^[-+]?[\d.]/.test(mod) && isSum(mod),
      );
    let right: string | undefined;

    if (/^[-+](calc|min|max|clamp|round|var)?$/.test(name)) {
      right = `(${name[0]}1 * ${withSpaces(token.slice(1))})`;
    } else if (isSum(prefix) || isProduct(prefix)) {
      right = `(${withSpaces(token)})`;
    } else if (!isMath) {
      right =
        joined && token.replace(joined, (text) => `(${withSpaces(text)})`);
    } else if (
      joined ||
      groups.some(({ parts }) =>
        parts.some(({ all }) =>
          all.some(
            (item, i) =>
              i > 0 &&
              !/[-+*/]$/.test(all[i - 1]) &&
              !/^([-+]$|[*/])/.test(item),
          ),
        ),
      )
    ) {
      right = withSpaces(token);
      if (right === token) right = '(1x + 2x)';
    }

    if (right) {
      checkInDevBuild(() =>
        warnOnceInDevBuild(
          `math:${token}`,
          `"${token}": write math in parentheses, with a sign between two ` +
            `values and spaces around it: "${right}".`,
        ),
      );
    }
  });
}

/**
 * Marks each `2x` in the arguments of `image-set()`, where CSS reads a
 * resolution, so that it isn't read as a length.
 */
function markResolutions(args: string): string {
  const tokens: string[] = [];
  scan(args, (token, isComma) =>
    tokens.push(token.replace(/^([\d.]+)x$/, '$1\0x') + (isComma ? ',' : '')),
  );
  return tokens.join(' ');
}

/** Parse what is in parentheses. `null` when it lost a part. */
function parseInner(
  inner: string,
  recurse: (str: string) => ProcessedStyle,
): ProcessedStyle | null {
  const parsed = recurse(inner);
  return parsed.output || !inner.trim() ? parsed : null;
}

/**
 * Re-parses a value through the parser until it stabilizes (no changes)
 * or max iterations reached. This allows units to reference other units.
 * Example: { x: '8px', y: '2x' } -> '1y' resolves to '16px'
 */
function resolveUntilStable(
  value: string,
  opts: ParserOptions,
  recurse: (str: string) => ProcessedStyle,
  maxIterations = 10,
): string {
  let current = value;
  for (let i = 0; i < maxIterations; i++) {
    // Check if the current value contains a custom unit that needs resolution
    const unitMatch = current.match(RE_UNIT_NUM);
    if (!unitMatch) break; // Not a unit number, no resolution needed

    const unitName = unitMatch[1];
    // Only recurse if the unit is a custom unit we know about
    // Any unit not in opts.units is assumed to be a native CSS unit
    if (!opts.units || !(unitName in opts.units)) break;

    const result = recurse(current);
    if (result.output === current) break; // Stable
    current = result.output;
  }
  return current;
}

/**
 * Whether something in a value stays open, as in `drop-shadow(` and `"it`. Then
 * the CSS after it, up to its end, would be a part of the value.
 */
export function breaksCSS(value: string): boolean {
  const end = readSigns(value);
  if (end) {
    checkInDevBuild(() =>
      warnOnceInDevBuild(
        `open-end:${value}`,
        `"${value}" is ignored: ` +
          (/["']/.test(end)
            ? 'a quote is not closed on its line.'
            : `a "${end}" is missing.`),
      ),
    );
  }
  return !!end;
}

export function classify(
  raw: string,
  opts: ParserOptions,
  recurse: (str: string) => ProcessedStyle,
): ClassifiedToken {
  const token = raw.trim();
  if (!token || breaksCSS(token)) return DROPPED;

  // Quoted string literals should be treated as value tokens (e.g., "" for content)
  if (
    (token.startsWith('"') && token.endsWith('"')) ||
    (token.startsWith("'") && token.endsWith("'"))
  ) {
    return { bucket: Bucket.Value, processed: token };
  }

  // 0. Double prefix for literal CSS property names ($$name -> --name, ##name -> --name-color)
  // Used in transitions and animations to reference the property name itself, not its value.
  // Also supports custom @function invocation: $$name(args) -> --name(processed args).
  const nameToken = readNameToken(token);
  if (nameToken) {
    const { name } = nameToken;
    const isColor = token[0] === '#';
    const cssName = isColor ? `--${name}-color` : `--${name}`;
    if (nameToken.args === undefined) {
      return { bucket: Bucket.Value, processed: cssName };
    }

    const inner = nameToken.args.trim();
    const parsedInner = parseInner(inner, recurse);
    if (!parsedInner) return BROKEN;

    // @function polyfill: when a compiled closure is registered for this
    // function, inline the call into plain CSS instead of emitting the
    // (limited-support) native `--name(...)` call.
    if (!isColor && opts.functions && cssName in opts.functions) {
      const groups = inner ? new StyleParser(opts).process(inner).groups : [];
      const funcResult = opts.functions[cssName](groups);
      // Empty result signals a recursion-cycle bail: leave the call as-is.
      if (funcResult !== '') {
        const result = classify(
          funcResult,
          { ...opts, functions: undefined },
          recurse,
        );
        // Several values, such as `0 1px red`, are not a word.
        return result.bucket === Bucket.Mod && result.processed.includes(' ')
          ? { ...result, bucket: Bucket.Value }
          : result;
      }
    }
    return {
      bucket: Bucket.Value,
      processed: `${cssName}(${parsedInner.output})`,
    };
  }

  // 0a. Compound color: `#surface+#dark.04` paints `#dark` at 4% over
  // `#surface`. The `+` joins only color tokens, so with anything else the whole
  // token is dropped.
  if (isCompound(token)) {
    const layered = layerColors(token, opts, recurse);
    if (layered !== null) return { bucket: Bucket.Color, processed: layered };

    checkInDevBuild(() =>
      warnOnceInDevBuild(
        `dropped-color:${token}`,
        `"${token}" is ignored: every part joined by "+" must be a color token ` +
          `with an optional opacity, such as "#surface+#dark.04". Write any ` +
          `other mix as "color-mix(in srgb, #dark 4%, white)".`,
      ),
    );
    return DROPPED;
  }

  // 0b. Special handling for #current (reserved keyword, cannot be overridden by
  // predefined tokens).
  //
  // `#current` is the `currentcolor` keyword, and emitting the keyword itself is
  // what makes it compose: it resolves against each element's own color, so a
  // `#current` under an ancestor that faded its color reads the *faded* color.
  // `var(--current-color)` cannot do that — the variable carries whatever the
  // nearest publishing ancestor put in it, and a faded color is deliberately not
  // published (see `colorStyle`), so a ramp built on `#current` would read
  // through to the unfaded color above it.
  if (token === '#current') {
    return { bucket: Bucket.Color, processed: 'currentcolor' };
  }

  // #current with opacity: #current.5 or #current.$opacity
  //
  // Faded like any color. `currentcolor` is the color an element inherits,
  // which an ancestor may already have faded, and the mix composes with that:
  // `#current.4` means "40% of what reaches me", and `#current.4` with
  // `#current.18` under it lands at `.072`.
  const currentAlphaMatch = token.match(RE_CURRENT_ALPHA);
  if (currentAlphaMatch) {
    return {
      bucket: Bucket.Color,
      processed: fadeColor('currentcolor', currentAlphaMatch[1]),
    };
  }

  // 0c. Check for predefined tokens (configured via configure({ replaceTokens: {...} }))
  // Must happen before default $ and # handling to allow overriding
  if (token[0] === '$' || token[0] === '#') {
    const predefinedTokens = getGlobalPredefinedTokens();
    if (predefinedTokens) {
      // Exact match. Keys are stored lowercase, and token names are matched
      // case-insensitively even though the name they *emit* keeps its case.
      const lookupKey = token.toLowerCase();
      if (lookupKey in predefinedTokens) {
        return classifyReplacement(
          token,
          predefinedTokens[lookupKey],
          opts,
          recurse,
        );
      }
      // Check for color token with alpha suffix: #token.alpha or #token.$prop
      if (token[0] === '#') {
        const alphaMatch = token.match(RE_TOKEN_ALPHA);
        if (alphaMatch) {
          const [, baseToken, rawAlpha] = alphaMatch;
          const baseKey = baseToken.toLowerCase();
          if (baseKey in predefinedTokens) {
            const resolvedValue = predefinedTokens[baseKey];

            // Another name of a token: the suffix goes to that token.
            if (RE_COLOR_NAME.test(resolvedValue)) {
              return classify(
                `${foldDslCase(resolvedValue)}.${rawAlpha}`,
                opts,
                recurse,
              );
            }

            // A value with no alpha channel to write into is faded as a whole.
            const fadeWhole = (): ClassifiedToken => {
              const { bucket, processed } = classifyReplacement(
                baseToken,
                resolvedValue,
                opts,
                recurse,
              );
              if (bucket !== Bucket.Color && bucket !== Bucket.ColorValue) {
                // An empty value was dropped with a warning of its own.
                if (processed) {
                  checkInDevBuild(() =>
                    warnOnceInDevBuild(
                      `dropped-color:${token}`,
                      `"${token}" is ignored: "${baseToken}" holds ` +
                        `"${resolvedValue}", which is not a color.`,
                    ),
                  );
                }
                return DROPPED;
              }

              return {
                bucket: Bucket.Color,
                // A transparent color stays as it is: `#clear.5` is `#clear`.
                processed: isTransparent(processed)
                  ? 'transparent'
                  : fadeColor(processed, rawAlpha),
              };
            };

            // For color functions like rgb(), rgba(), hsl(), hwb(), etc., inject alpha.
            // This covers all standard CSS color functions plus any custom color
            // function registered as a parse function (e.g. okhsl/okhst via plugins),
            // so no function name is hardcoded here.
            const funcMatch = resolvedValue.match(RE_FUNC_CALL);
            if (funcMatch) {
              const [, funcName, args] = funcMatch;
              const lowerFunc = funcName.toLowerCase();
              const isCustomFunc = !!(
                opts.functions &&
                lowerFunc in opts.functions &&
                !COLOR_FUNCS.has(lowerFunc) &&
                !COLOR_FUNCS.has(funcName.replace(/a$/i, '').toLowerCase())
              );
              // Native color function name with the legacy 'a' suffix dropped
              // (rgba->rgb, hsla->hsl). Custom functions keep their original name.
              const normalizedFunc = isCustomFunc
                ? lowerFunc
                : funcName.replace(/a$/i, '').toLowerCase();
              // Only a native CSS color function or a registered custom parse
              // function has channels, and so an alpha to write. A derived color
              // function (color-mix, light-dark, …) and a `var()` have none.
              const hasChannels =
                (COLOR_FUNCS.has(normalizedFunc) ||
                  COLOR_FUNCS.has(lowerFunc) ||
                  isCustomFunc) &&
                !DERIVED_COLOR_FUNCS.has(lowerFunc);
              if (!hasChannels) return fadeWhole();
              // Handle $prop syntax for custom property alpha
              let alpha: string;
              if (rawAlpha.startsWith('$')) {
                const propName = rawAlpha.slice(1);
                alpha = `var(--${propName})`;
              } else {
                alpha = rawAlpha === '0' ? '0' : `.${rawAlpha}`;
              }
              // Normalize to modern syntax: replace top-level commas with spaces
              // Preserves commas inside nested functions like min(), max(), clamp()
              const normalizeArgs = (a: string) => {
                let result = '';
                let depth = 0;
                for (let i = 0; i < a.length; i++) {
                  const c = a[i];
                  if (c === '(') {
                    depth++;
                    result += c;
                  } else if (c === ')') {
                    depth = Math.max(0, depth - 1);
                    result += c;
                  } else if (c === ',' && depth === 0) {
                    // Skip comma and any following whitespace at top level
                    while (i + 1 < a.length && /\s/.test(a[i + 1])) i++;
                    result += ' ';
                  } else {
                    result += c;
                  }
                }
                return result;
              };
              // Helper: find last top-level occurrence of a character (ignores parentheses)
              const findLastTopLevel = (str: string, ch: string) => {
                let depth = 0;
                for (let i = str.length - 1; i >= 0; i--) {
                  const c = str[i];
                  if (c === ')') depth++;
                  else if (c === '(') depth = Math.max(0, depth - 1);
                  else if (c === ch && depth === 0) return i;
                }
                return -1;
              };

              // Check if already has alpha:
              // - Modern syntax: has `/` separator at top level (works with dynamic alpha like var()/calc())
              // - Legacy syntax: function ends with 'a' (rgba, hsla) and has exactly 4 top-level comma-separated values
              const slashIdx = findLastTopLevel(args, '/');
              const hasModernAlpha = slashIdx !== -1;

              // Count top-level commas to avoid commas inside nested functions
              let topLevelCommaCount = 0;
              let lastTopLevelComma = -1;
              {
                let depth = 0;
                for (let i = 0; i < args.length; i++) {
                  const c = args[i];
                  if (c === '(') depth++;
                  else if (c === ')') depth = Math.max(0, depth - 1);
                  else if (c === ',' && depth === 0) {
                    topLevelCommaCount++;
                    lastTopLevelComma = i;
                  }
                }
              }

              const hasLegacyAlpha =
                !hasModernAlpha &&
                /a$/i.test(funcName) &&
                topLevelCommaCount === 3;

              const colorArgs =
                hasModernAlpha || hasLegacyAlpha
                  ? normalizeArgs(
                      hasModernAlpha
                        ? args.slice(0, slashIdx).trim()
                        : args.slice(0, lastTopLevelComma).trim(),
                    )
                  : normalizeArgs(args);

              const constructed = `${normalizedFunc}(${colorArgs} / ${alpha})`;

              // Custom functions (not native CSS) must be re-classified
              // so the function handler can convert them to valid CSS
              if (
                !COLOR_FUNCS.has(normalizedFunc) &&
                opts.functions &&
                normalizedFunc in opts.functions
              ) {
                return classify(constructed, opts, recurse);
              }

              return { bucket: Bucket.Color, processed: constructed };
            }

            return fadeWhole();
          }
        }
      }
    }
  }

  // 0. Direct var(--*-color) token
  if (token.startsWith('var(') && RE_COLOR_VAR.test(token)) {
    return { bucket: Bucket.Color, processed: token };
  }

  // 1. URL
  if (token.startsWith('url(')) {
    return { bucket: Bucket.Value, processed: token };
  }

  // 2. Custom property
  if (token[0] === '$') {
    const name = token.slice(1);
    if (RE_NAME.test(name)) {
      const processed = `var(--${name})`;
      const bucketType = name.endsWith('-color')
        ? Bucket.ColorValue
        : Bucket.Value;
      return {
        bucket: bucketType,
        processed,
      };
    }
  }

  // 3. Hash colors (with optional alpha suffix e.g., #purple.5 or #purple.$disabled)
  if (token[0] === '#') {
    // alpha form: #name.alpha or #name.$prop
    const alphaMatch = token.match(RE_TOKEN_ALPHA);
    if (alphaMatch) {
      const [, baseToken, rawAlpha] = alphaMatch;
      const base = baseToken.slice(1);

      // Opacity applies to the color variable as a whole. The token may hold
      // anything a `<color>` can be — including a `color-mix()` or a
      // `light-dark()` with no channels to decompose, or a value written
      // straight into `--name-color` by hand-authored CSS that Tasty never
      // defined — and mixing against `transparent` fades all of them. A
      // hex-shaped name keeps its literal fallback, as it does without an alpha.
      const color = RE_HEX.test(base)
        ? `var(--${base}-color, #${base})`
        : `var(--${base}-color)`;

      return {
        bucket: Bucket.Color,
        processed: fadeColor(color, rawAlpha),
      };
    }

    // hyphenated names like #dark-05 should keep full name

    const name = token.slice(1);
    // valid hex → treat as hex literal with fallback
    if (RE_HEX.test(name)) {
      return {
        bucket: Bucket.Color,
        processed: `var(--${name}-color, #${name})`,
      };
    }
    if (token[1] === '#' && token.includes('(')) {
      checkInDevBuild(() =>
        warnOnceInDevBuild(
          `dropped-token:${token}`,
          `"${token}" is ignored: "##" only names the property of a color, such ` +
            `as "##accent". Call a CSS function as "$$name()".`,
        ),
      );
      return BROKEN;
    }
    if (!RE_COLOR_NAME.test(token)) {
      checkInDevBuild(() =>
        warnOnceInDevBuild(
          `dropped-color:${token}`,
          `"${token}" is ignored: it is not a color token. Write an opacity as ` +
            `digits after a dot, such as "#dark.04" for 4%. ` +
            (token.includes('/')
              ? 'A slash needs spaces around it.'
              : 'Join a second color with a plus: "#surface+#dark.04".'),
        ),
      );
      return DROPPED;
    }
    // simple color name token → css variable lookup with rgb fallback
    return { bucket: Bucket.Color, processed: `var(--${name}-color)` };
  }

  // CSS gives these signs no meaning, so a value with one is a mistake: `-$gap`,
  // `$gap/2`, `$x.5`, `2x;`.
  if (RE_STRAY_SIGN.test(token)) {
    checkInDevBuild(() =>
      warnOnceInDevBuild(
        `dropped-token:${token}`,
        `"${token}" is ignored: ` +
          (token.includes('$')
            ? 'nothing can join a "$name". Write math in parentheses, with ' +
              'spaces, such as "($gap / 2)" or "(-1 * $gap)".'
            : 'a ";", "{" or "}" stands only in quotes or in parentheses.'),
      ),
    );
    return BROKEN;
  }

  // 4 & 5. Functions
  const openIdx = token.indexOf('(');
  const end = openIdx < 0 ? -1 : closingParen(token, openIdx);
  const isWhole = end === token.length - 1;
  // A string can join calls without a space, `counter(a)"."counter(b)`, and math
  // can too, `var(--a)*var(--b)`. Such a token stays as it is.
  if (isWhole && openIdx > 0) {
    const fname = token.slice(0, openIdx);
    const inner = token.slice(openIdx + 1, end);

    if (COLOR_FUNCS.has(fname)) {
      // Process inner to expand nested colors or units.
      const parsedInner = parseInner(inner, recurse);
      if (!parsedInner) return BROKEN;
      const argProcessed = parsedInner.output.replace(/,\s+/g, ','); // color funcs expect no spaces after commas
      const processed = `${canonicalFuncName(fname)}(${argProcessed})`;
      // `light-dark()` is not color-only — CSS lets it pick between values of
      // any type — so bucket it by what it actually holds. Otherwise
      // `padding: 'light-dark(1x, 2x)'` would land in the color slot and the
      // padding handler would emit its default instead.
      const bucket =
        fname === POLYMORPHIC_COLOR_FUNC && !hasColorArgs(parsedInner)
          ? Bucket.Value
          : Bucket.Color;

      return { bucket, processed };
    }

    // user function (provided via opts)
    if (opts.functions && fname in opts.functions) {
      if (!parseInner(inner, recurse)) return BROKEN;
      // A parser of its own, so that the function gets groups of its own.
      const { groups } = new StyleParser(opts).process(inner);
      const funcResult = opts.functions[fname](groups);
      // Re-classify the result to determine proper bucket (e.g., if it returns a color)
      // Pass functions: undefined to prevent infinite recursion if result matches a function pattern
      return classify(funcResult, { ...opts, functions: undefined }, recurse);
    }

    // generic: process inner and rebuild. The `;` that ends a branch of `if()`
    // is a token of its own here, so the value before it is read.
    const parsedInner = parseInner(
      fname === 'if'
        ? inner.replaceAll(';', ' \0')
        : fname.endsWith('image-set')
          ? markResolutions(inner)
          : inner,
      recurse,
    );
    if (!parsedInner) return BROKEN;
    checkMath(token, parsedInner, opts);
    // The fallback of `var(--x,)` is empty, which is not the same as none.
    const isEmptyFallback =
      /^(var|env|attr)$/.test(fname) && /,\s*$/.test(inner);
    return {
      // A reference with a color fallback is a color, as `(#name, fallback)` is.
      bucket:
        fname === 'var' &&
        parsedInner.groups.length === 2 &&
        isSingleColor(parsedInner.groups[1])
          ? Bucket.Color
          : Bucket.Value,
      processed: `${canonicalFuncName(fname)}(${parsedInner.output.replaceAll(' \0', ';').replaceAll('\0', '')}${isEmptyFallback ? ',' : ''})`,
    };
  }

  if (token[0] === '(') {
    const inner = token.slice(1, end).trim();
    const fallbackMatch = isWhole && inner.match(RE_FALLBACK);
    if (fallbackMatch) {
      const name = fallbackMatch[1].slice(1);
      const parsedFallback = parseInner(fallbackMatch[2], recurse);
      if (!parsedFallback) return BROKEN;

      // 6. Color fallback syntax: (#name, fallback)
      if (inner[0] === '#') {
        return {
          bucket: Bucket.Color,
          processed: `var(--${name}-color, ${parsedFallback.output})`,
        };
      }

      // 7. Custom property with fallback syntax: ($prop, fallback)
      // A color fallback makes it a color, as it does for `var(--name, …)`.
      const bucketType = name.endsWith('-color')
        ? Bucket.ColorValue
        : parsedFallback.groups.length === 1 &&
            isSingleColor(parsedFallback.groups[0])
          ? Bucket.Color
          : Bucket.Value;
      return {
        bucket: bucketType,
        processed: `var(--${name}, ${parsedFallback.output})`,
      };
    }

    // `calc()` takes no color, so this is a fallback that is written wrong:
    // `(#a.5, #b)`, `(#a, #b).5`.
    const parsedInner = parseInner(inner, recurse);
    if (!parsedInner) return BROKEN;
    if (holdsColor(parsedInner)) {
      checkInDevBuild(() =>
        warnOnceInDevBuild(
          `dropped-color:${token}`,
          `"${token}" is ignored: parentheses around a color are only for a ` +
            `fallback, such as "(#name, #other.5)", which starts with a token ` +
            `without an opacity. For anything else, define a token first.`,
        ),
      );
      return DROPPED;
    }

    // 8. Auto-calc group
    if (isWhole) {
      checkMath(token, parsedInner, opts);
      return { bucket: Bucket.Value, processed: `calc(${parsedInner.output})` };
    }
  }

  // 9. Unit number
  const um = token.match(RE_UNIT_NUM);
  if (um) {
    const unit = um[1];
    const numericPart = parseFloat(token.slice(0, -unit.length));
    const handler = opts.units && opts.units[unit];
    if (handler) {
      if (typeof handler === 'string') {
        // Check if this is a raw CSS unit (e.g., "8px", "1rem")
        const rawMatch = handler.match(RE_RAW_UNIT);
        if (rawMatch) {
          // Raw unit: calculate directly instead of using calc()
          const [, baseNum, cssUnit] = rawMatch;
          const result = numericPart * parseFloat(baseNum);
          const processed = `${result}${cssUnit}`;
          // Re-parse to resolve any nested units (e.g., units referencing other units)
          const resolved = resolveUntilStable(processed, opts, recurse);
          return { bucket: Bucket.Value, processed: resolved };
        }

        // Non-raw handler (e.g., "var(--gap)", "calc(...)"): use calc() wrapping
        const base = handler;
        if (numericPart === 1) {
          return { bucket: Bucket.Value, processed: base };
        }
        return {
          bucket: Bucket.Value,
          processed: `calc(${numericPart} * ${base})`,
        };
      } else {
        // Function units return complete CSS expressions, no wrapping needed
        const inner = handler(numericPart);
        return {
          bucket: Bucket.Value,
          processed: inner,
        };
      }
    }
  }

  // 9b. Unknown numeric+unit → treat as literal value (e.g., 1fr)
  if (/^[+-]?(?:\d*\.\d+|\d+)[a-z%]+$/.test(token)) {
    return { bucket: Bucket.Value, processed: token };
  }

  // 9c. Plain unit-less numbers should be treated as value tokens (e.g.,
  // numeric arguments in custom style handlers).
  if (RE_NUMBER.test(token)) {
    return { bucket: Bucket.Value, processed: token };
  }

  // What is left is a word: a keyword, or a name that the author chose, which
  // CSS reads with its case. Only the property tells which, so the bucket gets
  // the lower case, to compare with keywords, and the output gets it as written.
  const word = token.toLowerCase();
  const bucket =
    // 10. Literal value keywords
    VALUE_KEYWORDS.has(word)
      ? Bucket.Value
      : // 10b. Keyword colors: the special ones, the CSS named colors and the
        // system colors. None has a token form, so the keyword itself is the color.
        word === 'transparent' ||
          word === 'currentcolor' ||
          isLowerColorKeyword(word)
        ? Bucket.Color
        : word[0] === '-' && RE_VENDOR_KEYWORD.test(word)
          ? Bucket.Value
          : // 11. Fallback modifier
            Bucket.Mod;

  // Nothing to keep: it is in lower case, or a keyword that can't be a name.
  if (word === token || CSS_WIDE_KEYWORDS.has(word)) {
    return { bucket, processed: word };
  }

  // A custom property name (`--myProp`) is never a keyword.
  return token.startsWith('--')
    ? { bucket, processed: token }
    : { bucket, processed: word, written: token };
}
