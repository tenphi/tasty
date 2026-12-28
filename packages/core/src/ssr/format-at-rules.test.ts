import { configure, resetConfig } from '../config';
import { getEffectiveDefinition } from '../properties';
import type { Styles } from '../styles/types';
import { parseStyle } from '../utils/styles';

import { formatAtRules } from './format-at-rules';

function format(styles: Styles): string[][] {
  const rules: string[][] = [];
  formatAtRules(styles, getEffectiveDefinition, (...rule) => rules.push(rule));
  return rules;
}

const styles: Styles = {
  padding: '2x',
  '@function': { $$double: { args: ['$value'], result: '(2 * $value)' } },
  '@counter-style': { dash: { system: 'cyclic', symbols: '"-"' } },
  '@font-face': {
    Brand: [
      { src: 'url(/brand.woff2)' },
      { src: 'url(/bold.woff2)', fontWeight: 700, fontDisplay: 'swap' },
    ],
  },
  '@property': { '#tint': { initialValue: 'red' } },
};

describe('formatAtRules()', () => {
  afterEach(() => resetConfig());

  it('writes the at-rules that styles define, properties first', () => {
    expect(format(styles)).toEqual([
      [
        'property',
        '--tint-color',
        '@property --tint-color { syntax: "<color>"; inherits: true; initial-value: red; }',
      ],
      [
        'font-face',
        expect.any(String),
        '@font-face { font-family: "Brand"; src: url(/brand.woff2); }',
      ],
      [
        'font-face',
        expect.any(String),
        '@font-face { font-family: "Brand"; src: url(/bold.woff2); font-weight: 700; font-display: swap; }',
      ],
      [
        'counter-style',
        'dash',
        '@counter-style dash { system: cyclic; symbols: "-"; }',
      ],
      [
        'function',
        '--double',
        '@function --double(--value) { result: calc(2 * var(--value)); }',
      ],
    ]);
  });

  it('writes nothing for other styles and for keyframes', () => {
    expect(
      format({ padding: '2x', '@keyframes': { fade: { to: { opacity: 0 } } } }),
    ).toEqual([]);
  });

  it('ignores a value that is not an object', () => {
    // eslint-disable-next-line tasty/valid-styles-structure -- the invalid shape is the input under test
    const invalid = { '@property': 'invalid', '@font-face': null };

    expect(format(invalid as unknown as Styles)).toEqual([]);
  });

  it.each([false, true])(
    'ignores a definition that is not there, with the polyfill %s',
    (functions) => {
      configure({ polyfills: { functions } });
      for (const value of [undefined, null, false]) {
        const empty = {
          '@function': { $$double: value },
          '@counter-style': { dash: value },
          '@font-face': { Brand: value, Other: [value] },
          '@property': { '#tint': value },
        };
        expect(format(empty as unknown as Styles)).toEqual([]);
      }
    },
  );

  it('registers the functions instead with the polyfill', () => {
    configure({ polyfills: { functions: true } });

    expect(format(styles).map(([kind]) => kind)).not.toContain('function');
    expect(parseStyle('$$double(3px)').output).toBe('calc(2 * 3px)');
  });
});
