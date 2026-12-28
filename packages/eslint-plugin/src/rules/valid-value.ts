import type { TSESTree } from '@typescript-eslint/utils';
import { createRule } from '../create-rule.js';
import { TastyContext } from '../context.js';
import { styleValueListeners } from '../style-values.js';
import {
  flattenTokens,
  isColorFunction,
  parseValue,
} from '../parsers/value-parser.js';
import type {
  ValueParseResult,
  ValueParserOptions,
  ValueToken,
} from '../parsers/value-parser.js';
import { isUnconditionalState } from '../parsers/state-key-parser.js';
import { getExpectation } from '../property-expectations.js';
import { INHERIT_VALUE, POLYMORPHIC_COLOR_FUNC } from '../tasty-source.js';
import { lostInheritWarnings, valueWarnings } from '../tasty-warnings.js';
import {
  getKeyName,
  getNumberValue,
  getStringValue,
  isNullLiteral,
  isRawHexColor,
  isUndefined,
  outermostExpression,
  unwrapExpression,
} from '../utils.js';

/** Styles whose names and functions are not checked. */
const SKIP_PROPERTIES = new Set([
  'preset',
  'transition',
  'content',
  'animation',
  'animationName',
  'gridArea',
  'gridAreas',
  'gridColumn',
  'gridColumnStart',
  'gridColumnEnd',
  'gridRow',
  'gridRowStart',
  'gridRowEnd',
  'gridTemplate',
  'gridTemplateAreas',
  'gridTemplateColumns',
  'gridTemplateRows',
  'listStyle',
  'willChange',
]);

type ColorToken = Extract<
  ValueToken,
  { type: 'color-token' | 'color-ref' | 'color-keyword' | 'css-function' }
>;

/** Whether a token is only a color. `light-dark()` can also hold other values. */
function isColorOnly(token: ValueToken): token is ColorToken {
  return token.type === 'css-function'
    ? isColorFunction(token.name) && token.name !== POLYMORPHIC_COLOR_FUNC
    : /^color-/.test(token.type);
}

type MessageIds =
  | 'tastyWarning'
  | 'emptyString'
  | 'undefinedState'
  | 'nullState'
  | 'unbalancedParens'
  | 'unexpectedMod'
  | 'unexpectedColor'
  | 'invalidMod'
  | 'multiplePaints'
  | 'unexpandedPaintToken'
  | 'parseError';

export default createRule<[], MessageIds>({
  name: 'valid-value',
  meta: {
    type: 'problem',
    docs: {
      description: 'Report what Tasty cannot read in the value of a style',
    },
    messages: {
      tastyWarning: '{{warning}}',
      emptyString:
        "'{{property}}' has an empty string, which is no value. Write a value, or false for none.",
      undefinedState:
        "The state '{{state}}' of '{{property}}' is undefined, so it does nothing. Remove it, or write false for a state without a value.",
      nullState:
        "The state '{{state}}' of '{{property}}' is null, which removes the state from the styles below. There are none here, so it does nothing. Remove it, or write false for a state without a value.",
      unbalancedParens: 'Unbalanced parentheses in value.',
      unexpectedMod:
        "Unrecognized token '{{mod}}' in '{{property}}' value. This may be a typo.",
      unexpectedColor:
        "Property '{{property}}' does not accept color tokens, but found '{{color}}'.",
      invalidMod:
        "Modifier '{{mod}}' is not valid for '{{property}}'. Accepted: {{accepted}}.",
      multiplePaints:
        "'{{property}}' takes one paint, but '{{value}}' has more than one value. A url() can have one color after it, without a comma: 'url(#gradient) red'.",
      unexpandedPaintToken:
        "'{{token}}' is not expanded after url(): Tasty passes a url() paint through as plain CSS. Use a CSS color or a $custom-property for the fallback.",
      parseError: '{{message}}',
    },
    schema: [],
  },
  defaultOptions: [],
  create(context) {
    const ctx = new TastyContext(context);
    const { functions } = ctx.config;
    const parserOptions: ValueParserOptions = {
      skipFuncValidation: functions === false,
      knownFuncs: functions || [],
    };

    /** Whether the map of a state has only the states that are written in it. */
    function isWhole({ parent }: TSESTree.Property): boolean {
      return !parent.properties.some((prop) => prop.type === 'SpreadElement');
    }

    /** The style object with the map of a state. A JSX prop has none. */
    function stylesOf(
      state: TSESTree.Property,
    ): TSESTree.ObjectExpression | null {
      const { parent } = outermostExpression(state.parent);
      return parent?.type === 'Property' &&
        parent.parent.type === 'ObjectExpression'
        ? parent.parent
        : null;
    }

    /** Whether no styles are below the map of a state. */
    function isBaseState(state: TSESTree.Property): boolean {
      const styles = stylesOf(state);
      return isWhole(state) && styles !== null && ctx.isBaseStyles(styles);
    }

    /**
     * Whether a state is the default of a map that has to have one.
     * `require-default-state` reports it then.
     */
    function isRequired(state: TSESTree.Property): boolean {
      const styles = stylesOf(state);
      return (
        isUnconditionalState(getKeyName(state.key) ?? '') &&
        styles !== null &&
        !ctx.getStyleContext(styles)?.isExtending
      );
    }

    function report(node: TSESTree.Node, warnings: string[]): void {
      for (const warning of warnings) {
        context.report({ node, messageId: 'tastyWarning', data: { warning } });
      }
    }

    /** Reports a state that is `undefined` or `null`, where it does nothing. */
    function checkNoState(
      property: string,
      node: TSESTree.Node,
      state: TSESTree.Property,
    ): void {
      if (unwrapExpression(state.value) !== node) return;
      const isNull = node.type === 'Literal';
      if (!(isNull ? isBaseState(state) : isWhole(state))) return;
      if (isRequired(state)) return;

      context.report({
        node,
        messageId: isNull ? 'nullState' : 'undefinedState',
        data: { property, state: getKeyName(state.key) },
      });
    }

    /** Reports what Tasty says about a value, and says if that was anything. */
    function checkWarnings(
      property: string,
      value: string | number,
      node: TSESTree.Node,
    ): boolean {
      const warnings = valueWarnings(property, value, ctx.config);
      report(
        node,
        warnings
          .filter(({ rule }) => rule === 'valid-value')
          .map(({ message }) => message),
      );
      return warnings.length > 0;
    }

    function checkString(
      property: string,
      value: string,
      node: TSESTree.Node,
      state?: TSESTree.Property,
    ): void {
      if (value === INHERIT_VALUE) {
        if (!state) report(node, lostInheritWarnings(value, property));
        else if (isBaseState(state)) {
          const key = getKeyName(state.key) ?? undefined;
          report(node, lostInheritWarnings(value, property, key));
        }
        return;
      }

      // What Tasty reports is one mistake, so lint adds nothing about the value.
      if (checkWarnings(property, value, node)) return;
      if (!value.trim()) {
        context.report({ node, messageId: 'emptyString', data: { property } });
        return;
      }
      // A `$name` can hold anything.
      if (property[0] === '$' || SKIP_PROPERTIES.has(property)) return;

      const result = parseValue(value, parserOptions);
      // Only a value with unbalanced parentheses is not split into groups.
      if (result.groups.length === 0) {
        context.report({ node, messageId: 'unbalancedParens' });
        return;
      }
      for (const { message } of result.errors) {
        context.report({ node, messageId: 'parseError', data: { message } });
      }
      // What a style of the project takes is unknown.
      if (ctx.config.styles.includes(property)) return;

      if (property === 'svgFill') checkPaint(result, value, property, node);
      checkTokens(result, property, node);
    }

    /** Checks what Tasty passes on to CSS as it is. */
    function checkTokens(
      result: ValueParseResult,
      property: string,
      node: TSESTree.Node,
    ): void {
      const { acceptsColor, acceptsMods, acceptsRatio } =
        getExpectation(property);
      const checked = new Set(result.errors.map(({ raw }) => raw));

      for (const token of flattenTokens(result)) {
        if (token.type === 'keyword' || checked.has(token.raw)) continue;
        checked.add(token.raw);

        if (!acceptsColor && isColorOnly(token)) {
          const color =
            token.type === 'css-function' ? `${token.name}()` : token.raw;
          context.report({
            node,
            messageId: 'unexpectedColor',
            data: { property, color },
          });
          continue;
        }

        // A ratio outside `aspectRatio` is as unknown as any other word.
        const isUnknown =
          token.type === 'unknown' || (token.type === 'ratio' && !acceptsRatio);
        if (!isUnknown || acceptsMods === true) continue;

        if (acceptsMods === false) {
          context.report({
            node,
            messageId: 'unexpectedMod',
            data: { property, mod: token.raw },
          });
        } else if (!acceptsMods.includes(token.raw)) {
          context.report({
            node,
            messageId: 'invalidMod',
            data: {
              property,
              mod: token.raw,
              accepted: acceptsMods.join(', '),
            },
          });
        }
      }
    }

    /** CSS allows one fallback after a `url()`, and Tasty doesn't read it. */
    function checkPaint(
      result: ValueParseResult,
      value: string,
      property: string,
      node: TSESTree.Node,
    ): void {
      const tokens = flattenTokens(result).filter(
        (token) => token.type !== 'important',
      );
      const [first] = tokens;
      if (first?.type !== 'css-function' || first.name !== 'url') return;

      if (result.groups.length > 1 || tokens.length > 2) {
        context.report({
          node,
          messageId: 'multiplePaints',
          data: { property, value },
        });
      }
      for (const token of tokens) {
        if (
          (token.type === 'color-token' &&
            (token.opacity !== undefined || !isRawHexColor(token.raw))) ||
          token.type === 'color-ref'
        ) {
          context.report({
            node,
            messageId: 'unexpandedPaintToken',
            data: { token: token.raw },
          });
        }
      }
    }

    /**
     * Whether a prop is a style, and not another one with the name of a style,
     * such as `alt=""`, `content="Hello"` or `order={0}`.
     */
    function isStyleProp({ parent }: TSESTree.JSXAttribute): boolean {
      return (
        ctx.typeAwareJSX ||
        ctx.tastyElementStyleProps(parent as TSESTree.JSXOpeningElement) !==
          null
      );
    }

    return styleValueListeners(ctx, (property, node, state, prop) => {
      // `valid-recipe` checks the names of recipes.
      if (property === 'recipe') return;

      const value = getStringValue(node);
      if (
        (!value?.trim() || property === 'content') &&
        prop &&
        !isStyleProp(prop)
      )
        return;

      const number = getNumberValue(node);
      if (value !== null) checkString(property, value, node, state);
      else if (number !== null) checkWarnings(property, number, node);
      else if (state && (isUndefined(node) || isNullLiteral(node)))
        checkNoState(property, node, state);
    });
  },
});
