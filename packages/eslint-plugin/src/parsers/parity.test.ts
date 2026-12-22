import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { StyleParser } from '../../../../src/parser/parser.js';
import {
  clearParseCache,
  parseStateKey as compileStateKey,
} from '../../../../src/pipeline/parseStateKey.js';
import { setWarningHandler } from '../../../../src/pipeline/warnings.js';
import { COLOR_FUNCS } from '../tasty-source.js';
import { parseStateKey, parseValue } from './index.js';

/**
 * Lint and Tasty split styles with the same code, but each decides on its own
 * what the pieces mean. These lists hold the two together: when a verdict
 * changes on one side only, a case here fails.
 *
 * The cases where they disagree wait for a decision in
 * https://github.com/tenphi/tasty/issues/585.
 */
describe('state keys', () => {
  let warnings: string[];
  let restore: () => void;

  beforeEach(() => {
    warnings = [];
    // Tasty warns about a key only the first time it reads it.
    clearParseCache();
    restore = setWarningHandler((warning) => {
      warnings.push(warning.message);
    });
  });
  afterEach(() => restore());

  const verdicts = (key: string) => {
    compileStateKey(key);
    return {
      tasty: warnings.length > 0 ? 'invalid' : 'valid',
      lint: parseStateKey(key).errors.length > 0 ? 'invalid' : 'valid',
    };
  };

  it.each([
    'hovered & !disabled',
    'a ^ b | c, .d',
    'size="a, b"',
    '[title="a (b"]',
    ':nth-child(2n+1 of :is(.a, .b))',
    ':has(:is(:not(:hover)))',
    '@media(w < calc(10px + 2px))',
    '@media(600px <= w < 900px)',
    '@(card, $variant=primary)',
    '@supports(selector(:has(*)))',
    '@root(theme=dark & !@parent(hovered, >))',
    '@starting',
  ])('both accept %s', (key) => {
    expect(verdicts(key)).toEqual({ tasty: 'valid', lint: 'valid' });
  });

  it.each([
    '1st',
    '_private',
    'hovered &',
    '| hovered',
    '()',
    '@media()',
    '@own(hovered &)',
    'a ^ b ^ c ^ d ^ e',
  ])('both report %s', (key) => {
    expect(verdicts(key)).toEqual({ tasty: 'invalid', lint: 'invalid' });
  });

  it.each([
    'hovered pressed',
    'hovered!pressed',
    '[a][b]',
    'hovered)',
    'hovered ^',
    ':is(.a',
    '@own(:hover',
  ])('only Tasty reports %s', (key) => {
    expect(verdicts(key)).toEqual({ tasty: 'invalid', lint: 'valid' });
  });

  it.each([
    // Valid CSS.
    ':-webkit-autofill',
    ':HOVER',
    '@media(1 < aspect-ratio < 2)',
    // Lint is stricter on purpose: these never match, or are typos.
    ':hovr',
    '@media:tv',
    '@supports()',
    '@()',
    '@parent()',
    '@MEDIA(w < 600px)',
    '(hovered',
  ])('only lint reports %s', (key) => {
    expect(verdicts(key)).toEqual({ tasty: 'valid', lint: 'invalid' });
  });
});

describe('values', () => {
  const parser = new StyleParser({ units: { x: '8px' } });

  /** What Tasty makes of a single token. */
  const compiled = (value: string) => {
    const [group] = parser.process(value).groups;
    if (group?.colors.length) return 'color';
    if (group?.values.length) return 'value';
    return group?.mods.length ? 'mod' : 'nothing';
  };

  /** What lint makes of it. */
  const linted = (value: string) => {
    const { groups, errors } = parseValue(value);
    if (errors.length > 0) return 'error';
    const [token] = groups[0].parts[0].tokens;
    switch (token.type) {
      case 'color-token':
      case 'color-keyword':
        return 'color';
      case 'css-function':
        return COLOR_FUNCS.has(token.name) ? 'color' : 'value';
      case 'unknown':
      case 'keyword':
        return 'mod';
      default:
        return 'value';
    }
  };

  it.each([
    ['#purple', 'color'],
    ['#purple.5', 'color'],
    ['#purple.$fade', 'color'],
    ['#surface+#dark.04', 'color'],
    ['rebeccapurple', 'color'],
    ['Canvas', 'color'],
    ['contrast-color(#purple)', 'color'],
    ['color-mix(in srgb, #purple, #dark)', 'color'],
    ['$gap', 'value'],
    ['$$gap', 'value'],
    ['$$double(2x)', 'value'],
    ['2x', 'value'],
    ['-.5x', 'value'],
    ['10px', 'value'],
    ['50%', 'value'],
    ['1.5', 'value'],
    ['calc(1x + 2px)', 'value'],
    ['"a, b"', 'value'],
    ['ellipsis', 'mod'],
  ])('both read %s as a %s', (value, kind) => {
    expect({ tasty: compiled(value), lint: linted(value) }).toEqual({
      tasty: kind,
      lint: kind,
    });
  });

  it.each([
    ['translatex(1x)', 'value', 'error'],
    ['RGB(1 2 3)', 'color', 'error'],
    ['2X', 'value', 'mod'],
    ['10PX', 'value', 'mod'],
    ['10Q', 'value', 'mod'],
    ['/* note */', 'nothing', 'mod'],
  ])('%s is a %s for Tasty and a %s for lint', (value, tasty, lint) => {
    expect({ tasty: compiled(value), lint: linted(value) }).toEqual({
      tasty,
      lint,
    });
  });
});
