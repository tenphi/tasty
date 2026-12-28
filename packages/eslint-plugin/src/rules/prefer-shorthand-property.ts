import type { TSESTree } from '@typescript-eslint/utils';
import { createRule } from '../create-rule.js';
import { TastyContext, styleObjectListeners } from '../context.js';
import type { StyleContext } from '../context.js';
import { visibleKeys } from '../fix-utils.js';
import { findProperty, getKeyName, getStringValue } from '../utils.js';
import { SHORTHAND_MAPPING } from '../constants.js';

type MessageIds =
  'preferShorthand' | 'preferShorthandExtending' | 'preferOneStyle';

/** The keys that make a style object a multi-column layout. */
const MULTI_COLUMN_KEYS = new Set(['columnCount', 'columnWidth', 'columns']);

/**
 * Tasty's `gap` lays out a block's children with margins, and a multi-column
 * layout is a block. There `columnGap` is the only way to set the space
 * between the columns, so it is not reported.
 */
function isMultiColumn(prop: TSESTree.Property): boolean {
  const object = prop.parent;
  if (object?.type !== 'ObjectExpression') return false;

  return object.properties.some((sibling) => {
    if (sibling.type !== 'Property' || sibling.computed) return false;
    const name = getKeyName(sibling.key);
    return name !== null && MULTI_COLUMN_KEYS.has(name);
  });
}

/** If the object has a style with one value for all states. */
function hasLiteral(object: TSESTree.ObjectExpression, name: string): boolean {
  const value = findProperty(object, name)?.value;

  return (
    !!value &&
    (getStringValue(value) !== null ||
      (value.type === 'Literal' &&
        (typeof value.value === 'number' || value.value === true)))
  );
}

function shorthandMapping(key: string, prop: TSESTree.Property) {
  if (key === 'columnGap' && isMultiColumn(prop)) return null;
  return SHORTHAND_MAPPING[key];
}

function tokenOverrideHint(
  key: string,
  property: string,
  styleCtx: StyleContext,
  isSubElement: boolean,
): string {
  const usesTokensProp = styleCtx.type === 'tasty';
  const original = styleCtx.isExtending
    ? usesTokensProp
      ? `base component's`
      : `base style definition's`
    : 'original';
  const warning = styleCtx.isExtending
    ? ''
    : ` Replacing '${property}' can reset its other values.`;
  const defaultHint =
    usesTokensProp && isSubElement
      ? ' Declare the default on the component root so this sub-element inherits the token.'
      : '';
  const override = usesTokensProp
    ? `set it via the 'tokens' prop`
    : 'set its CSS custom property on the target element';

  if (property === 'preset') {
    return `${warning} For independent typography overrides, use the CSS value tokens referenced by a named preset in the ${original} styles, keep its other values, and ${override}. Keep preset names and modifiers static.${defaultHint}`;
  }

  if (key === 'scrollbarWidth' || key === 'scrollbarGutter') {
    return `${warning} For independent overrides, expose the value as a token with a default in the ${original} '${key}' longhand, keep its other values, and ${override}. '${property}' width and gutter modifiers are static.${defaultHint}`;
  }

  return `${warning} For independent overrides, expose the part you need to change as a token with a default in the ${original} '${property}', keep its other values, and ${override}.${defaultHint}`;
}

export default createRule<[], MessageIds>({
  name: 'prefer-shorthand-property',
  meta: {
    type: 'suggestion',
    fixable: 'code',
    docs: {
      description:
        'Suggest tasty shorthand when a native CSS property with a tasty alternative is used',
    },
    messages: {
      preferShorthand:
        "When defining the complete style, prefer tasty shorthand '{{alternative}}' instead of '{{native}}'.{{overrideHint}} If this longhand is intentional, explicitly disable tasty/prefer-shorthand-property on this line with a reason.",
      preferShorthandExtending:
        "'{{native}}' changes one part of the base styles. '{{alternative}}' would replace the whole '{{property}}'.{{overrideHint}} If this longhand is intentional, explicitly disable tasty/prefer-shorthand-property on this line with a reason.",
      preferOneStyle:
        "'{{property}}' is in the same styles, so write '{{native}}' as a part of it: {{alternative}}. If this longhand is intentional, explicitly disable tasty/prefer-shorthand-property on this line with a reason.",
    },
    schema: [],
  },
  defaultOptions: [],
  create(context) {
    const ctx = new TastyContext(context);

    function handleStyleObject(node: TSESTree.ObjectExpression) {
      const styleCtx = ctx.getStyleContext(node);
      if (!styleCtx) return;
      const isSubElement = ctx.isInsideSubElement(node);

      for (const prop of node.properties) {
        if (prop.type !== 'Property' || prop.computed) continue;

        const key = getKeyName(prop.key);
        if (key === null) continue;

        const mapping = shorthandMapping(key, prop);
        if (mapping) {
          const hint = mapping.hint;

          // The style of one side or limit sets only that, so nothing replaces
          // it, except the base style with one value in the same object. An
          // extension can replace the style of a side that its base has.
          if (mapping.part) {
            if (
              !styleCtx.isExtending &&
              hasLiteral(node, key) &&
              hasLiteral(node, mapping.property)
            ) {
              context.report({
                node: prop.key,
                messageId: 'preferOneStyle',
                data: {
                  native: key,
                  property: mapping.property,
                  alternative: hint,
                },
              });
            }
            continue;
          }

          // An extension layer merges per key, so renaming the key replaces the
          // base component's whole `mapping.property` instead of patching the
          // one part written here: `backgroundColor` -> `fill` drops a state map
          // of the base. The token seam belongs in the base component, which is
          // another file and may not even be the author's to edit, so this stays
          // a report with no fix.
          if (styleCtx.isExtending) {
            // The token seam has to be added to the base component's own
            // definition, so the suggestion is only actionable when that file
            // belongs to this project. Over an imported base — a UI kit, say —
            // the author's remaining options are the longhand they already
            // wrote or a rewrite that would clobber the base, and a warning
            // recommending neither is just noise. `ownedSources` opts a
            // published-from-this-monorepo design system back in.
            if (!ctx.isOwnedComponent(styleCtx.baseComponent)) continue;

            context.report({
              node: prop.key,
              messageId: 'preferShorthandExtending',
              data: {
                native: key,
                alternative: hint,
                property: mapping.property,
                overrideHint: tokenOverrideHint(
                  key,
                  mapping.property,
                  styleCtx,
                  isSubElement,
                ),
              },
            });

            continue;
          }

          if (mapping.extensionOnly) continue;

          context.report({
            node: prop.key,
            messageId: 'preferShorthand',
            data: {
              native: key,
              alternative: hint,
              overrideHint: mapping.safeFix
                ? ''
                : tokenOverrideHint(
                    key,
                    mapping.property,
                    styleCtx,
                    isSubElement,
                  ),
            },
            fix(fixer) {
              // Only auto-fix the carry-over subset where the value passes
              // through unchanged (e.g. backgroundColor → fill, borderRadius →
              // radius). The others change the value and stay report-only.
              if (!mapping.safeFix) return null;
              const keys = visibleKeys(node);
              // Which of two names for one style decides doesn't depend on their
              // order. Of two equal keys the last one would decide.
              if (!keys || keys.includes(mapping.property)) return null;
              // `background` leaves `backgroundColor`, but it wins over `fill`.
              if (key === 'backgroundColor' && keys.includes('background'))
                return null;
              return prop.shorthand
                ? fixer.insertTextBefore(prop, `${mapping.property}: `)
                : fixer.replaceText(prop.key, mapping.property);
            },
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
