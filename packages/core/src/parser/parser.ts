import { foldDslCase, stripComments } from '../utils/string';
import { getGlobalPredefinedTokens } from '../utils/styles';
import { checkInDevBuild, warnOnceInDevBuild } from '../utils/warnings';

import { BROKEN, classify } from './classify';
import type { Recurse } from './classify';
import { RE_ANY_VALUE_FUNC } from './const';
import { Lru } from './lru';
import { scan } from './tokenizer';
import type {
  ClassifiedToken,
  ParserOptions,
  ProcessedStyle,
  StyleDetails,
  StyleDetailsPart,
} from './types';
import { Bucket, makeEmptyDetails, makeEmptyPart } from './types';

/**
 * A `+` joins colors only within one token: `#a + #b.1`, `#a +#b.1` and
 * `#a+ #b.1` are not compound colors. Warn with the joined form.
 */
function warnSpacedCompound(src: string): void {
  checkInDevBuild(() => {
    // Most values have none, and need only this test.
    if (!/\s\+|\+\s/.test(src)) return;

    const tokens: string[] = [];
    scan(stripComments(src), (token) => tokens.push(token));
    const isSpaced = tokens.some(
      (tok, i) =>
        i > 0 &&
        tokens[i - 1][0] === '#' &&
        (tok.startsWith('+#') ||
          (tok === '+' && tokens[i + 1]?.[0] === '#') ||
          (tokens[i - 1].endsWith('+') && tok[0] === '#')),
    );
    if (!isSpaced) return;

    warnOnceInDevBuild(
      `compound-color-spaced:${src}`,
      `"${src}": a "+" joins colors only without spaces around it. Write ` +
        `"${src.replace(/(#[^\s,()+#]+)\s*\+\s*(?=#)/g, '$1+')}".`,
    );
  });
}

/**
 * Functions and units in a value are lowercased before they are looked up, so
 * the name has to be in lower case too: `toRem` is called as `toRem(24)`.
 */
function lowercaseNames<T>(named: Record<string, T>): Record<string, T> {
  // Without a prototype, because a value can be `constructor(1)`.
  const lowered: Record<string, T> = Object.create(null);
  for (const [name, value] of Object.entries(named)) {
    // The name of a CSS function (`--toRem`) keeps its case.
    lowered[name.startsWith('--') ? name : name.toLowerCase()] = value;
  }
  return lowered;
}

export class StyleParser {
  private cache: Lru<string, ProcessedStyle>;
  constructor(private opts: ParserOptions = {}) {
    this.cache = new Lru<string, ProcessedStyle>(this.opts.cacheSize ?? 1000);
  }

  /* ---------------- Public API ---------------- */
  process(src: string): ProcessedStyle {
    const text = String(src);
    // In the cache, a `\0` starts the key of what is in parentheses.
    const isOwn = text[0] === '\0';
    return (
      (!isOwn && this.cache.get(text)) || this.parse(text, false, [], isOwn)
    );
  }

  /* ---------------- Internals ---------------- */
  /**
   * Reads a value, or what is in parentheses: there, every token counts.
   *
   * @param parents - The tokens that it is a part of
   * @param isOwn - Whether the caller can change the groups, or `opts` are not
   *   those of the parser, so that the result can't be one in the cache
   */
  private parse(
    src: string,
    isInner: boolean,
    parents: readonly string[],
    isOwn = false,
    opts = this.opts,
  ): ProcessedStyle {
    const key = isInner ? `\0${src}` : src;
    const hit = isOwn ? undefined : this.cache.get(key);
    if (hit) return hit;

    // strip comments, then lowercase what has no case of its own
    const stripped = foldDslCase(stripComments(src));

    const groups: StyleDetails[] = [];
    let currentGroup = makeEmptyDetails();
    let currentPart = makeEmptyPart();
    let parts: StyleDetailsPart[] = [];
    let hasDropped = false;
    let isBroken = false;
    let hasEmptied = false;

    const pushToken = ({
      bucket,
      processed,
      written = processed,
      isBroken: breaksGroup,
    }: ClassifiedToken) => {
      if (!processed) {
        hasDropped = true;
        if (breaksGroup || isInner) isBroken = true;
        return;
      }

      // If the previous token was a url(...) value, merge this token into it so that
      // background layer segments like "url(img) no-repeat center/cover" are kept
      // as a single value entry.
      const prevIsUrlValue =
        currentPart.values.length > 0 &&
        currentPart.values[currentPart.values.length - 1].startsWith('url(');

      if (prevIsUrlValue) {
        // Extend the existing url(...) value regardless of current bucket.
        currentPart.values[currentPart.values.length - 1] += ` ${written}`;
        currentPart.all[currentPart.all.length - 1] += ` ${written}`;
        return;
      }

      switch (bucket) {
        case Bucket.Color:
          currentPart.colors.push(processed);
          break;
        case Bucket.Value:
          currentPart.values.push(processed);
          break;
        case Bucket.Mod:
          currentPart.mods.push(processed);
          break;
        case Bucket.ColorValue:
          // Untyped reference: readable from either bucket, listed once in `all`.
          currentPart.colors.push(processed);
          currentPart.values.push(processed);
          break;
      }
      currentPart.all.push(written);
    };

    const endPart = (reset = true) => {
      // Only add non-empty parts
      if (currentPart.all.length > 0) {
        currentPart.output = currentPart.all.join(' ');
        parts.push(currentPart);
      }
      if (reset) currentPart = makeEmptyPart();
    };

    const endGroup = (reset = true) => {
      endPart(reset); // finalize last part

      // A group always has a part, even an empty one: handlers read `parts[0]`.
      if (parts.length === 0) {
        parts.push(makeEmptyPart());
      }

      currentGroup.parts = parts;
      for (const part of parts) {
        currentGroup.mods.push(...part.mods);
        currentGroup.values.push(...part.values);
        currentGroup.colors.push(...part.colors);
        currentGroup.all.push(...part.all);
      }
      currentGroup.output =
        parts.length === 1
          ? parts[0].output
          : parts.map((part) => part.output).join(' / ');

      // A group that lost its value is empty: with only its words, such as
      // `top`, a style would put its default in the place of the value. A border
      // that lost its color still has a width.
      if (
        isBroken ||
        (hasDropped &&
          !currentGroup.values.length &&
          !currentGroup.colors.length)
      ) {
        currentGroup = {
          ...makeEmptyDetails(),
          input: currentGroup.input,
          parts: [makeEmptyPart()],
        };
        hasEmptied = true;
      }
      hasDropped = isBroken = false;
      groups.push(currentGroup);

      if (reset) {
        currentGroup = makeEmptyDetails();
        parts = [];
      }
    };

    let token = '';
    /** Whether the tokens are what a `#name` stands for. */
    let isColor = false;
    const recurse: Recurse = (sub, own, options = opts) =>
      this.parse(
        sub,
        true,
        [...parents, token],
        own || options !== this.opts,
        options,
      );

    const read = (tok: string, isComma: boolean, isSlash: boolean) => {
      if (tok) {
        token = tok;
        const isName = tok[0] === '$' || tok[0] === '#';
        const replacement =
          isName && tok !== '#current'
            ? getGlobalPredefinedTokens()[tok.toLowerCase()]
            : undefined;

        if (isName && parents.includes(tok)) {
          checkInDevBuild(() =>
            warnOnceInDevBuild(
              `circular:${tok}`,
              `"${tok}" is ignored: a replace token can't stand for itself, ` +
                `also not through another one.`,
            ),
          );
          pushToken(BROKEN);
        } else if (replacement === undefined) {
          // Accumulate raw token into currentGroup.input
          if (currentGroup.input) {
            currentGroup.input += ` ${tok}`;
          } else {
            currentGroup.input = tok;
          }

          const result = classify(tok, opts, recurse);
          // What a `#name` stands for is a color, also a `var(--brand)`, which
          // has no type of its own.
          pushToken(
            isColor &&
              result.bucket === Bucket.Value &&
              RE_ANY_VALUE_FUNC.test(result.processed)
              ? { ...result, bucket: Bucket.ColorValue }
              : result,
          );
        } else {
          // Its parts take the place of the name.
          const outer = { parents, isColor };
          parents = [...parents, tok];
          isColor ||= tok[0] === '#';
          scan(foldDslCase(stripComments(replacement)), read);
          ({ parents, isColor } = outer);
        }
      }
      if (isSlash) {
        // CSS leaves out a middle part this way: `30 / / 1x` in `borderImage`.
        if (parts.length && !currentPart.all.length) parts.push(currentPart);
        endPart();
      }
      if (isComma) endGroup();
    };
    scan(stripped, read);

    // push final group if not already
    if (currentPart.all.length || parts.length || hasDropped || !groups.length)
      endGroup(false);

    warnSpacedCompound(src);

    let { output } = groups[0];
    if (groups.length > 1) {
      // As one CSS value, a list is broken when one of its groups is.
      output = hasEmptied ? '' : groups.map((group) => group.output).join(', ');
    }
    const result: ProcessedStyle = { output, groups };
    Object.freeze(result);
    if (!isOwn) this.cache.set(key, result);
    return result;
  }

  setFunctions(functions: Required<ParserOptions>['functions']): void {
    this.opts.functions = lowercaseNames(functions);
    this.cache.clear();
  }

  setUnits(units: Required<ParserOptions>['units']): void {
    const lowered = lowercaseNames(units);
    // A unit can be made of another one: `{ bigStep: '2gridStep' }`.
    for (const [name, unit] of Object.entries(lowered)) {
      if (typeof unit === 'string') lowered[name] = foldDslCase(unit);
    }
    this.opts.units = lowered;
    this.cache.clear();
  }

  updateOptions(patch: Partial<ParserOptions>): void {
    Object.assign(this.opts, patch);
    if (patch.cacheSize)
      this.cache = new Lru<string, ProcessedStyle>(patch.cacheSize);
    else this.cache.clear();
  }

  /**
   * Clear the parser cache.
   * Call this when external state that affects parsing results has changed
   * (e.g., predefined tokens).
   */
  clearCache(): void {
    this.cache.clear();
  }

  /**
   * Get the current units configuration.
   */
  getUnits(): ParserOptions['units'] {
    return this.opts.units;
  }
}
