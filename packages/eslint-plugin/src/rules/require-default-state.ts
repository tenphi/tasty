import type { TSESTree } from '@typescript-eslint/utils';
import { createRule } from '../create-rule.js';
import { TastyContext, styleObjectListeners } from '../context.js';
import {
  findProperty,
  getKeyName,
  objectEntries,
  outermostExpression,
} from '../utils.js';
import { isUnconditionalState } from '../parsers/state-key-parser.js';

type MessageIds = 'missingDefaultState';

/**
 * The styles that the `variants` next to a component's `styles` set. A map
 * without a default in `styles` extends the map of each variant.
 */
function stylesOfVariants(node: TSESTree.ObjectExpression): string[] {
  const styles = outermostExpression(node).parent;
  if (
    styles?.type !== 'Property' ||
    getKeyName(styles.key) !== 'styles' ||
    styles.parent.type !== 'ObjectExpression'
  ) {
    return [];
  }
  return objectEntries(findProperty(styles.parent, 'variants')?.value).flatMap(
    ({ value }) => objectEntries(value).map(({ name }) => name),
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
    },
    schema: [],
  },
  defaultOptions: [],
  create(context) {
    const ctx = new TastyContext(context);

    function handleStyleObject(node: TSESTree.ObjectExpression) {
      const styleCtx = ctx.getStyleContext(node);
      if (!styleCtx) return;

      // Skip if extending (omitting '_' is intentional)
      if (styleCtx.isExtending) return;

      const extended = stylesOfVariants(node);

      for (const prop of node.properties) {
        if (prop.type !== 'Property' || prop.computed) continue;

        const key = getKeyName(prop.key);
        if (key === null) continue;

        // Skip sub-elements and special keys
        if (/^[A-Z@&$#]/.test(key)) continue;

        // An element that no state hides is shown.
        if (key === 'hide' || extended.includes(key)) continue;

        if (prop.value.type !== 'ObjectExpression') continue;
        if (ctx.isStateBlock(prop)) continue;

        // A spread may bring the default state with it (`...BASE_STYLES.fill`),
        // and its source is often a cast member expression that cannot be read.
        if (prop.value.properties.some((p) => p.type === 'SpreadElement'))
          continue;

        // The default state '_' and the fallback floor '__' both give a value in
        // the normal state, so either one is enough.
        const hasDefault = prop.value.properties.some((p) => {
          if (p.type !== 'Property' || p.computed) return false;
          const stateKey = getKeyName(p.key);
          return stateKey !== null && isUnconditionalState(stateKey);
        });

        if (!hasDefault) {
          context.report({
            node: prop.value,
            messageId: 'missingDefaultState',
            data: { property: key },
          });
        }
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
