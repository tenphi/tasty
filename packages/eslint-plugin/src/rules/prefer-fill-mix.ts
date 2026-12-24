import type { TSESTree } from '@typescript-eslint/utils';
import { createRule } from '../create-rule.js';
import { TastyContext } from '../context.js';
import { replaceStringValue } from '../fix-utils.js';
import { flattenTokens, parseValue } from '../parsers/index.js';
import type { ValueToken } from '../parsers/index.js';
import { splitTopLevelCommas } from '../parsers/utils.js';
import { stringStyleValueListeners } from '../style-values.js';
import { COLOR_FUNCS, RE_COLOR_LAYER } from '../tasty-source.js';

type MessageIds =
  | 'twoColors'
  | 'twoColorsManual'
  | 'commaMixManual'
  | 'translucentCommaMix'
  | 'useColor';

const FILL_PROPERTIES = new Set(['fill', 'backgroundColor']);

/** The color functions Tasty's plugins add. */
const PLUGIN_COLOR_FUNCS = new Set(['okhsl', 'okhst']);

/** The tokens that can hold a percentage. */
const WEIGHT_TYPES = new Set<ValueToken['type']>([
  'custom-prop',
  'custom-unit',
  'css-function',
  'tasty-function',
  'group-expr',
]);

/** The weight `#name.$prop` compiles to: `($prop * 100%)`. */
const RE_PROP_WEIGHT = /^\(\s*(\$[a-z_][a-z0-9-_]*)\s*\*\s*100%\s*\)$/i;

/** Whether Tasty's parser takes this token for a color. */
function isColor(token: ValueToken): boolean {
  switch (token.type) {
    case 'color-token':
    case 'color-keyword':
      return true;
    case 'keyword':
      return /^(transparent|currentcolor)$/i.test(token.value);
    case 'custom-prop':
      // `$name` is a color only when the name ends with `-color`.
      return token.name.endsWith('-color');
    case 'css-function': {
      const name = token.name.toLowerCase();
      if (name === 'var') return isColorReference(token.args);
      return COLOR_FUNCS.has(name) || PLUGIN_COLOR_FUNCS.has(name);
    }
    case 'group-expr':
      // A fallback chain such as `(#accent, #purple)`.
      return token.inner.includes(',') && isColorReference(token.inner);
    default:
      return false;
  }
}

/** Whether a name with an optional fallback, `--accent, #purple`, is a color. */
function isColorReference(reference: string): boolean {
  const [name, fallback] = splitTopLevelCommas(reference);
  if (/^\s*(#|[$-].*-color\s*$)/.test(name)) return true;
  // Any other name is what its fallback is.
  const tokens = flattenTokens(parseValue(fallback ?? ''));
  return tokens.length === 1 && isColor(tokens[0]);
}

/** `#clear`, its fades and `transparent` paint nothing. */
function isClear(token: ValueToken): boolean {
  return token.type === 'keyword'
    ? token.value.toLowerCase() === 'transparent'
    : token.type === 'color-token' && /^#clear(\.|$)/i.test(token.raw);
}

/** Whether a token is a color, or a reference that can hold one. */
function canBeColor(token: ValueToken): boolean {
  return (
    isColor(token) ||
    token.type === 'custom-prop' ||
    token.type === 'tasty-function' ||
    (token.type === 'css-function' && token.name.toLowerCase() === 'var')
  );
}

/** Whether `color-mix()` can take a token for a weight. */
function canBeWeight(token: ValueToken): boolean {
  if (isColor(token)) return false;
  return token.type === 'css-unit'
    ? token.unit === '%'
    : WEIGHT_TYPES.has(token.type);
}

/** Whether a part of a comma mix is one color, with a weight or without. */
function isMixPart(tokens: ValueToken[]): boolean {
  if (tokens.length === 1) return canBeColor(tokens[0]);
  const [first, second] = tokens;
  return (
    tokens.length === 2 &&
    ((canBeColor(first) && canBeWeight(second)) ||
      (canBeWeight(first) && canBeColor(second)))
  );
}

/** Whether a color can be the base of a compound: a token, or a compound. */
function isCompoundBase(color: string): boolean {
  return color.split('+').every((operand) => RE_COLOR_LAYER.test(operand));
}

/**
 * The weight a `#name.N` fade stands for, written the way Tasty compiles the
 * opacity: `.04` is `4%`, `.5` is `50%`, `.$hover` is `($hover * 100%)`.
 */
function opacityWeight(opacity: string): string {
  if (opacity.startsWith('$')) return `(${opacity} * 100%)`;
  return `${Number((Number(`0.${opacity}`) * 100).toFixed(6))}%`;
}

/** A faded color token split into the color and the weight its opacity is. */
function splitFade(
  token: ValueToken,
): { color: string; opacity: string; weight: string } | null {
  if (token.type !== 'color-token' || token.opacity === undefined) return null;
  return {
    color: token.raw.slice(0, -(token.opacity.length + 1)),
    opacity: token.opacity,
    weight: opacityWeight(token.opacity),
  };
}

/**
 * The opacity suffix a mix weight stands for, the inverse of
 * {@link opacityWeight}: `4%` is `04`, `4.5%` is `045`, `($hover * 100%)` is
 * `$hover`. Built from the digits, so no float artifact creeps in. `null` when
 * the weight has no suffix, such as a `$prop` holding a percentage, or is not
 * strictly between 0% and 100%.
 */
function weightToOpacity(weight: ValueToken): string | null {
  if (weight.type === 'group-expr') {
    return weight.raw.match(RE_PROP_WEIGHT)?.[1] ?? null;
  }
  if (weight.type !== 'css-unit' || weight.unit !== '%') return null;
  if (!(weight.value > 0 && weight.value < 100)) return null;

  const [int, frac = ''] = weight.raw.replace(/^\+|%$/g, '').split('.');
  const digits = (int.padStart(2, '0').slice(-2) + frac).replace(/0+$/, '');
  return digits || null;
}

/**
 * `color` painted over `base` at an opacity, as one color: a compound when
 * `base` can be one, and `color-mix()` itself otherwise. Both compile to the
 * same mix, `color-mix(in srgb, <color> <weight>, <base>)`.
 */
function layerOver(
  base: string,
  fade: { color: string; opacity: string; weight: string },
): string {
  return isCompoundBase(base)
    ? `${base}+${fade.color}.${fade.opacity}`
    : `color-mix(in srgb, ${fade.color} ${fade.weight}, ${base})`;
}

/**
 * The compound color that paints the overlay over the base, or `null` when the
 * overlay's alpha is not written on it. Exact when the overlay token holds an
 * opaque color: drawing it at alpha `a` over the base is the base mixed with it
 * at weight `a` in sRGB, which is what Tasty compiles a compound to.
 */
function rewriteOverlay(base: string, overlay: ValueToken): string | null {
  if (isClear(overlay)) return base;

  const fade = splitFade(overlay);
  if (!fade) return null;
  if (fade.weight === '0%') return base;

  return layerOver(base, fade);
}

/** The color that Tasty 3 painted for the parts of a comma mix. */
function colorMix(parts: string[]): string {
  return `color-mix(in srgb, ${parts.join(', ')})`;
}

/**
 * The color a two-part comma mix is, written without the comma. A token with a
 * weight its opacity suffix can hold is layered over the other part, as a
 * compound; any other mix is the same parts in `color-mix()` itself.
 */
function rewriteMix(parts: string[], groups: ValueToken[][]): string {
  for (const [i, tokens] of groups.entries()) {
    const [color, weight] = tokens;
    const base = parts[1 - i];
    if (
      tokens.length !== 2 ||
      color.type !== 'color-token' ||
      color.opacity !== undefined ||
      color.raw.includes('+') ||
      groups[1 - i].length !== 1 ||
      !isCompoundBase(base)
    ) {
      continue;
    }

    // A compound leaves out a transparent layer, while the mix lets it thin
    // out the other color: `#clear 10%, #surface` is 90% opaque.
    if (isClear(color)) break;

    // A weight of nothing or of everything leaves one of the colors.
    if (weight.type === 'css-unit' && weight.unit === '%') {
      if (weight.value === 0) return base;
      if (weight.value === 100) return color.raw;
    }

    const opacity = weightToOpacity(weight);
    if (opacity !== null) return `${base}+${color.raw}.${opacity}`;
  }

  return colorMix(parts);
}

/** A token as written. */
function tokenText(token: ValueToken): string {
  return 'raw' in token ? token.raw : token.value;
}

export default createRule<[], MessageIds>({
  name: 'prefer-fill-mix',
  meta: {
    type: 'suggestion',
    fixable: 'code',
    hasSuggestions: true,
    docs: {
      description:
        "Replace a fill of two colors with a compound color ('#surface+#dark.04') or color-mix(): fill takes one color",
    },
    messages: {
      // What a value without a rewrite should be is said in the words of the
      // engine's own warning, in `styles/fill.ts`.
      twoColors:
        "'{{property}}' takes one color, so this value gives no background color. Use '{{suggestion}}'.",
      twoColorsManual:
        "'{{property}}' takes one color, so this value gives no background color. To paint the second color over the first, join them with a plus and give the second an opacity: '#surface+#dark.04'. An opaque second color covers the first, so use it alone.",
      commaMixManual:
        "'{{property}}' takes one color, so this value gives no background color. Write '#dark 4%, #surface' as '#surface+#dark.04', and any other mix as 'color-mix(in srgb, #dark $weight, #surface)'.",
      translucentCommaMix:
        "'{{property}}' takes one color, so this value gives no background color. To paint '{{part}}' over the other color, use '{{suggestion}}'. For the see-through color that Tasty 3 painted, use '{{mix}}'.",
      useColor: "Use '{{suggestion}}'.",
    },
    schema: [],
  },
  defaultOptions: [],
  create(context) {
    const ctx = new TastyContext(context);

    function report(
      node: TSESTree.Node,
      property: string,
      suggestion: string | null,
      manual: MessageIds,
    ): void {
      if (suggestion === null) {
        context.report({ node, messageId: manual, data: { property } });
        return;
      }

      context.report({
        node,
        messageId: 'twoColors',
        data: { property, suggestion },
        fix: (fixer) => replaceStringValue(fixer, node, suggestion),
      });
    }

    /**
     * The layer to write for a translucent part of a mix without weights, or
     * `null` when both parts are opaque. `color-mix()` gives such a part half
     * the mix on top of its own alpha, and the result is see-through.
     */
    function translucentPart(
      parts: string[],
      groups: ValueToken[][],
    ): { part: string; suggestion: string } | null {
      for (const [i, tokens] of groups.entries()) {
        const suggestion = rewriteOverlay(parts[1 - i], tokens[0]);
        if (suggestion !== null) return { part: parts[i], suggestion };
      }

      return null;
    }

    function checkMix(
      value: string,
      groups: ValueToken[][],
      node: TSESTree.Node,
      property: string,
    ): void {
      // `color-mix()` can't hold three colors, a `url()` or `!important`.
      if (groups.length !== 2 || !groups.every(isMixPart)) {
        report(node, property, null, 'commaMixManual');
        return;
      }

      const parts = splitTopLevelCommas(value).map((part) => part.trim());

      // Opposite a weighted part, a faded one is only the base of a layer.
      const translucent = groups.every((tokens) => tokens.length === 1)
        ? translucentPart(parts, groups)
        : null;

      if (!translucent) {
        report(node, property, rewriteMix(parts, groups), 'commaMixManual');
        return;
      }

      // The layer is another color than the mix the parts spell out, so both
      // are only suggested.
      const { part, suggestion } = translucent;
      const mix = colorMix(parts);
      context.report({
        node,
        messageId: 'translucentCommaMix',
        data: { property, part, suggestion, mix },
        suggest: [suggestion, mix].map((color) => ({
          messageId: 'useColor' as const,
          data: { suggestion: color },
          fix: (fixer) => replaceStringValue(fixer, node, color),
        })),
      });
    }

    function checkValue(
      value: string,
      node: TSESTree.Node,
      property: string,
    ): void {
      const { groups } = parseValue(value);
      // Colors on both sides of a slash are two colors as well.
      const tokenGroups = groups.map((group) =>
        group.parts.flatMap((part) => part.tokens),
      );
      const [tokens = []] = tokenGroups;

      if (tokenGroups.length > 1) {
        checkMix(value, tokenGroups, node, property);
      } else if (tokens.filter(isColor).length > 1) {
        const suggestion =
          tokens.length === 2 && groups[0].parts.length === 1
            ? rewriteOverlay(tokenText(tokens[0]), tokens[1])
            : null;
        report(node, property, suggestion, 'twoColorsManual');
      }
    }

    return stringStyleValueListeners(ctx, (value, node, property) => {
      if (FILL_PROPERTIES.has(property)) checkValue(value, node, property);
    });
  },
});
