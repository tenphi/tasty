import type { TSESTree } from '@typescript-eslint/utils';
import { createRule } from '../create-rule.js';
import { SHORTHAND_MAPPING } from '../constants.js';
import { TastyContext, styleObjectListeners } from '../context.js';
import {
  findProperty,
  getKeyName,
  isNullLiteral,
  isUndefined,
  objectEntries,
  outermostExpression,
} from '../utils.js';
import { isUnconditionalState } from '../parsers/state-key-parser.js';
import { getWeakerNames } from '../tasty-source.js';

type MessageIds = 'missingDefaultState' | 'emptyDefaultState';

/**
 * What the `variants` next to a component's `styles` set in the same element. A
 * map without a default in `styles` extends the map of each variant.
 */
function entriesOfVariants(
  node: TSESTree.ObjectExpression,
): ReturnType<typeof objectEntries> {
  const holder = outermostExpression(node).parent;
  if (
    holder?.type !== 'Property' ||
    holder.parent.type !== 'ObjectExpression'
  ) {
    return [];
  }
  const key = getKeyName(holder.key);
  // Out of the sub-elements, up to the `styles`.
  const outer =
    key === 'styles'
      ? objectEntries(findProperty(holder.parent, 'variants')?.value)
      : entriesOfVariants(holder.parent).filter(({ name }) => name === key);
  return outer.flatMap(({ value }) => objectEntries(value));
}

/**
 * A style and one that only begins with its name: `stroke` sets no
 * `strokeWidth`, and `border` no `borderRadius`.
 */
const SHARES_ONLY_A_NAME =
  /^(?:(?:clip|color|contain|content|page|perspective|position|stroke|transform) |border \w+(?:Collapse|Radius|Spacing)$|(?:fill \w+|background \w+BlendMode|margin \w+Trim|mask \w+Type|overflow \w+(?:Anchor|ClipMargin|Wrap))$)/;

/**
 * Whether one of the styles sets what `key` sets, as `fill` does for
 * `backgroundColor`, and `padding` for `inlinePadding`. It is the default of
 * `key` then.
 */
function hasShorthand(key: string, styles: string[]): boolean {
  const shorthand = SHORTHAND_MAPPING[key]?.property;
  return (
    (shorthand !== undefined && styles.includes(shorthand)) ||
    getWeakerNames(key).some(
      (name) =>
        styles.includes(name) && !SHARES_ONLY_A_NAME.test(`${name} ${key}`),
    ) ||
    (/^font(?:Family)?$/.test(key) && styles.includes('preset')) ||
    (/^(?:align|justify)(?!Self)/.test(key) && styles.includes('place'))
  );
}

export default createRule<[], MessageIds>({
  name: 'require-default-state',
  meta: {
    type: 'suggestion',
    docs: {
      description:
        "Warn when a state mapping has no default state ('_') or fallback floor ('__')",
    },
    messages: {
      missingDefaultState:
        "State mapping for '{{property}}' has no default state ('_') or fallback floor ('__').",
      emptyDefaultState:
        "The state '{{state}}' of '{{property}}' is {{value}}, so it does nothing. Write false for a default state without a value.",
    },
    schema: [],
  },
  defaultOptions: [],
  create(context) {
    const ctx = new TastyContext(context);

    /**
     * Whether a state does nothing: `null` removes one from the styles below,
     * which other styles than those of a component can have.
     */
    function isEmpty(
      value: TSESTree.Node,
      styles: TSESTree.ObjectExpression,
    ): boolean {
      return (
        isUndefined(value) || (isNullLiteral(value) && ctx.isBaseStyles(styles))
      );
    }

    function handleStyleObject(node: TSESTree.ObjectExpression) {
      const styleCtx = ctx.getStyleContext(node);
      if (!styleCtx) return;

      // Skip if extending (omitting '_' is intentional)
      if (styleCtx.isExtending) return;

      const extended = entriesOfVariants(node).map(({ name }) => name);
      const names = objectEntries(node).map(({ name }) => name);

      for (const prop of node.properties) {
        if (prop.type !== 'Property' || prop.computed) continue;

        const key = getKeyName(prop.key);
        if (key === null) continue;

        // Skip sub-elements and special keys
        if (/^[A-Z@&$#]/.test(key)) continue;

        // An element that no state hides is shown.
        if (key === 'hide' || extended.includes(key)) continue;

        if (hasShorthand(key, names)) continue;

        if (prop.value.type !== 'ObjectExpression') continue;
        if (ctx.isStateBlock(prop)) continue;

        // A spread may bring the default state with it (`...BASE_STYLES.fill`),
        // and its source is often a cast member expression that cannot be read.
        if (prop.value.properties.some((p) => p.type === 'SpreadElement'))
          continue;

        // The default state '_' and the fallback floor '__' both give a value in
        // the normal state, so either one is enough.
        const defaults = objectEntries(prop.value).filter(({ name }) =>
          isUnconditionalState(name),
        );
        if (defaults.some(({ value }) => !isEmpty(value, node))) continue;

        // The map extends the one of the recipe, which can have the default.
        const [empty] = defaults;
        if (!empty && names.includes('recipe')) continue;

        context.report(
          empty
            ? {
                node: empty.value,
                messageId: 'emptyDefaultState',
                data: {
                  property: key,
                  state: empty.name,
                  value: context.sourceCode.getText(empty.value),
                },
              }
            : {
                node: prop.value,
                messageId: 'missingDefaultState',
                data: { property: key },
              },
        );
      }
    }

    return {
      ImportDeclaration(node) {
        ctx.trackImport(node);
      },
      ...styleObjectListeners(handleStyleObject),
    };
  },
});
