import type { TSESTree } from '@typescript-eslint/utils';
import { createRule } from '../create-rule.js';
import { TastyContext } from '../context.js';
import { stringStyleValueListeners } from '../style-values.js';
import { isColorFunction, parseValue } from '../parsers/value-parser.js';
import type {
  ValueParseResult,
  ValueParserOptions,
} from '../parsers/value-parser.js';
import { getExpectation } from '../property-expectations.js';
import { POLYMORPHIC_COLOR_FUNC } from '../tasty-source.js';
import { isRawHexColor } from '../utils.js';

const SKIP_PROPERTIES = new Set([
  'recipe',
  'preset',
  'transition',
  '@keyframes',
  '@property',
  '@font-face',
  '@counter-style',
  '@function',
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

type MessageIds =
  | 'unbalancedParens'
  | 'importantNotAllowed'
  | 'unexpectedMod'
  | 'unexpectedColor'
  | 'invalidMod'
  | 'unknownToken'
  | 'multipleColors'
  | 'multiplePaints'
  | 'unexpandedPaintToken'
  | 'parseError';

export default createRule<[], MessageIds>({
  name: 'valid-value',
  meta: {
    type: 'problem',
    docs: {
      description:
        'Parse style values through the value parser and validate against per-property expectations',
    },
    messages: {
      unbalancedParens: 'Unbalanced parentheses in value.',
      importantNotAllowed:
        'Do not use !important in tasty styles. Use state specificity instead.',
      unexpectedMod:
        "Unrecognized token '{{mod}}' in '{{property}}' value. This may be a typo.",
      unexpectedColor:
        "Property '{{property}}' does not accept color tokens, but found '{{color}}'.",
      invalidMod:
        "Modifier '{{mod}}' is not valid for '{{property}}'. Accepted: {{accepted}}.",
      unknownToken:
        "Unknown token '{{token}}' in '{{property}}' value. Check for a typo.",
      multipleColors:
        "'{{property}}' takes one color, but '{{value}}' has more than one value. Tasty keeps the first color and drops the rest. Join colors with a plus: '#surface+#dark.04'.",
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

    function getParserOpts(): ValueParserOptions {
      const opts: ValueParserOptions = {};
      if (ctx.config.units === false) {
        opts.skipUnitValidation = true;
      } else if (Array.isArray(ctx.config.units)) {
        opts.knownUnits = new Set(ctx.config.units);
      }
      if (ctx.config.functions === false) {
        opts.skipFuncValidation = true;
      } else if (Array.isArray(ctx.config.functions)) {
        opts.knownFuncs = new Set(ctx.config.functions);
      }
      return opts;
    }

    function checkValue(
      value: string,
      property: string | null,
      node: TSESTree.Node,
    ): void {
      if (property && SKIP_PROPERTIES.has(property)) return;

      const result = parseValue(value, getParserOpts());

      // Only a value with unbalanced parentheses is not split into groups.
      if (result.groups.length === 0) {
        context.report({ node, messageId: 'unbalancedParens' });
        return;
      }

      const erroredRaws = new Set<string>();

      // Report parser-level errors (colors, unknown units/functions)
      for (const error of result.errors) {
        // One color token: `valid-color-token` reports it.
        if (error.raw && /^#[^#+/]*$/.test(error.raw)) {
          erroredRaws.add(error.raw);
          continue;
        }

        context.report({
          node,
          messageId: 'parseError',
          data: { message: error.message },
        });
        if (error.raw) {
          erroredRaws.add(error.raw);
        }
      }

      if (!property) return;

      const expectation = getExpectation(property);
      if (expectation.paint) checkPaint(result, value, property, node);

      for (const group of result.groups) {
        for (const part of group.parts) {
          for (const token of part.tokens) {
            // Check !important
            if (token.type === 'important') {
              context.report({ node, messageId: 'importantNotAllowed' });
              continue;
            }

            // Check color tokens and keywords in non-color properties
            if (
              !expectation.acceptsColor &&
              (token.type === 'color-token' ||
                token.type === 'color-ref' ||
                token.type === 'color-keyword')
            ) {
              const colorName =
                token.type === 'color-token'
                  ? `#${token.name}`
                  : token.type === 'color-ref'
                    ? `##${token.name}`
                    : token.raw;
              context.report({
                node,
                messageId: 'unexpectedColor',
                data: { property, color: colorName },
              });
              continue;
            }

            // Check color functions in non-color properties. `light-dark()`
            // can also hold plain values, so it may fit any property.
            if (
              !expectation.acceptsColor &&
              token.type === 'css-function' &&
              isColorFunction(token.name) &&
              token.name !== POLYMORPHIC_COLOR_FUNC
            ) {
              context.report({
                node,
                messageId: 'unexpectedColor',
                data: { property, color: `${token.name}()` },
              });
              continue;
            }

            // Skip tokens already reported via parser errors
            if (
              (token.type === 'unknown' || token.type === 'css-function') &&
              'raw' in token &&
              token.raw &&
              erroredRaws.has(token.raw)
            ) {
              continue;
            }

            // Check unknown tokens against property expectations. A ratio
            // outside `aspectRatio` is as unrecognized as any other word.
            if (
              token.type === 'unknown' ||
              (token.type === 'ratio' && !expectation.acceptsRatio)
            ) {
              const raw = token.raw;

              // `checkPaint()` has reported a second color.
              if (raw === '+' && expectation.paint) continue;

              if (expectation.acceptsMods === true) {
                // Passthrough: accept any unknown token
              } else if (expectation.acceptsMods === false) {
                context.report({
                  node,
                  messageId: 'unexpectedMod',
                  data: { property, mod: raw },
                });
              } else if (Array.isArray(expectation.acceptsMods)) {
                if (!expectation.acceptsMods.includes(raw)) {
                  context.report({
                    node,
                    messageId: 'invalidMod',
                    data: {
                      property,
                      mod: raw,
                      accepted: expectation.acceptsMods.join(', '),
                    },
                  });
                }
              }
            }
          }
        }
      }
    }

    function checkPaint(
      result: ValueParseResult,
      value: string,
      property: string,
      node: TSESTree.Node,
    ): void {
      const tokens = result.groups
        .flatMap((group) => group.parts.flatMap((part) => part.tokens))
        .filter((token) => token.type !== 'important');
      const [first] = tokens;
      const url = first?.type === 'css-function' && first.name === 'url';

      // CSS allows one fallback after a url() paint.
      if (result.groups.length > 1 || tokens.length > (url ? 2 : 1)) {
        context.report({
          node,
          messageId: url ? 'multiplePaints' : 'multipleColors',
          data: { property, value },
        });
      }

      if (url) {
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
    }

    return stringStyleValueListeners(ctx, (value, node, property) => {
      // A `$name` can hold anything.
      if (property[0] !== '$') checkValue(value, property, node);
    });
  },
});
