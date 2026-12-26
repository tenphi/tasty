import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { StyleParser } from '../../../core/src/parser/parser.js';
import {
  clearParseCache,
  parseStateKey as compileStateKey,
} from '../../../core/src/pipeline/parseStateKey.js';
import { setWarningHandler } from '../../../core/src/pipeline/warnings.js';
import { isColor, parseStateKey, parseValue } from './index.js';

/**
 * Lint and Tasty split styles with the same code, but each decides on its own
 * what the pieces mean. These lists hold the two together: when a verdict
 * changes on one side only, a case here fails.
 *
 * Lint may be stricter than Tasty, and those cases are listed too. It must
 * never accept a key that Tasty cannot read.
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
    ':-webkit-autofill',
    '@media(1/1 < aspect-ratio < 2/1)',
    '@media(1dppx <= resolution < 3dppx)',
    '@(1/2 < aspect-ratio < 2/1)',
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
    'hovered pressed',
    'hovered!pressed',
    '[a][b]',
    'hovered)',
    'hovered ^',
    ':is(.a',
    '@own(:hover',
  ])('both report %s', (key) => {
    expect(verdicts(key)).toEqual({ tasty: 'invalid', lint: 'invalid' });
  });

  it.each([
    // They work, but lint asks for the usual letter case.
    ':HOVER',
    ':IS(.a)',
    // They never match, or are typos.
    ':hovr',
    '@media(1px < widht < 2px)',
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
    if (isColor(token)) return 'color';
    switch (token.type) {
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
    ['#my_x.5', 'color'],
    ['#имя.5', 'color'],
    ['#a\\/b.5', 'color'],
    ['#surface+#dark.04', 'color'],
    ['#a_b+#c_d.04', 'color'],
    ['(#a_b, #surface+#dark.04)', 'color'],
    ['( #a ,\n#b.5 )', 'color'],
    ['($gap, #a.5)', 'color'],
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
    ['10Q', 'value'],
    ['10svmin', 'value'],
    ['1.5', 'value'],
    ['calc(1x + 2px)', 'value'],
    ['(100% - 2x)', 'value'],
    ['($x-color * 2)', 'value'],
    ['(var(--x-color) * 2)', 'value'],
    ['(var(--x-color, 2) * 2)', 'value'],
    ['(light-dark(1x, 2x) + 1x)', 'value'],
    ['"a, b"', 'value'],
    ['"/* note */"', 'value'],
    ['url(/a/*b*/c.png)', 'value'],
    ['url(a+#b.png)', 'value'],
    ['light-dark(#a+#b.04, #c)', 'color'],
    ['rgb(from #a r g b / 50%)', 'color'],
    ['counter(n)"+#b"', 'mod'],
    ['ellipsis', 'mod'],
  ])('both read %s as a %s', (value, kind) => {
    expect({ tasty: compiled(value), lint: linted(value) }).toEqual({
      tasty: kind,
      lint: kind,
    });
  });

  it.each([
    'rgb(255 255 255)+#b.04',
    'white+#b.04',
    '$x-color+#b.04',
    '(#a, #c)+#b.04',
    '+#b.04',
    '#a+1x',
    '#a/50+#b.04',
    '(#a.5, #c)',
    '(#a+#b.04, #c)',
    '(#a)',
    '(#a, #b).5',
    '(rgb(1 2 3))',
    '(light-dark(#a, #b))',
    '(($x, #a) * 2)',
    '#a#b.25',
    '#a/50',
    '#a*#b.04',
    '#b.4%',
    '#b.1.5',
    '#b.$',
  ])('Tasty drops %s, and lint reports it', (value) => {
    expect({ tasty: compiled(value), lint: linted(value) }).toEqual({
      tasty: 'nothing',
      lint: 'error',
    });
  });

  // The browser then drops the declaration, or the fallback.
  it.each([
    ['light-dark(#a/50, #b)', 'light-dark(,var(--b-color))'],
    ['light-dark(#b, white+#a.04)', 'light-dark(var(--b-color))'],
    ['light-dark((#a), #b)', 'light-dark(,var(--b-color))'],
    ['(#a, #b/50)', 'var(--a-color, )'],
  ])('Tasty drops a color in %s, and lint reports it', (value, output) => {
    expect(parser.process(value).output).toBe(output);
    expect(parseValue(value).errors).toHaveLength(1);
  });

  // They work, but lint asks for the usual letter case, and for no comments.
  it.each([
    ['translatex(1x)', 'value'],
    ['RGB(1 2 3)', 'color'],
    ['2X', 'value'],
    ['10PX', 'value'],
    ['10q', 'value'],
    ['2x /* note */', 'value'],
  ])('Tasty reads %s as a %s, and lint reports it', (value, kind) => {
    expect({ tasty: compiled(value), lint: linted(value) }).toEqual({
      tasty: kind,
      lint: 'error',
    });
  });
});
