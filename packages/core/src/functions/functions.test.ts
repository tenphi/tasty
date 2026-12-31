import type { FunctionDefinition } from '../injector/types';

import {
  formatFunctionDeclarations,
  formatFunctionPrelude,
  formatFunctionRule,
  parseFunctionName,
  parseParamName,
} from './index';

describe('Function Utilities', () => {
  describe('parseFunctionName', () => {
    it('handles $$name, $name, --name, and bare name', () => {
      expect(parseFunctionName('$$negative')).toBe('--negative');
      expect(parseFunctionName('$negative')).toBe('--negative');
      expect(parseFunctionName('--negative')).toBe('--negative');
      expect(parseFunctionName('negative')).toBe('--negative');
    });
  });

  describe('parseParamName', () => {
    it('handles $name, --name, and bare name', () => {
      expect(parseParamName('$value')).toBe('--value');
      expect(parseParamName('--value')).toBe('--value');
      expect(parseParamName('value')).toBe('--value');
    });
  });

  describe('formatFunctionPrelude', () => {
    it('formats array (bare) params', () => {
      expect(formatFunctionPrelude('$$negative', ['$value'])).toBe(
        '@function --negative(--value)',
      );
    });

    it('formats no params', () => {
      expect(formatFunctionPrelude('$$now', undefined)).toBe(
        '@function --now()',
      );
    });

    it('formats string-shorthand param types', () => {
      expect(formatFunctionPrelude('$$f', { $a: '<length>' })).toBe(
        '@function --f(--a <length>)',
      );
    });

    it('formats object params with syntax + default and a return type', () => {
      const prelude = formatFunctionPrelude(
        '$$shadow',
        { '$shadow-color': { syntax: '<color>', default: 'inherit' } },
        '<color>',
      );
      expect(prelude).toBe(
        '@function --shadow(--shadow-color <color>: inherit) returns <color>',
      );
    });

    it('puts a type with several options in type()', () => {
      const prelude = formatFunctionPrelude(
        '$$f',
        {
          $a: '<number> | <percentage>',
          $b: { syntax: 'small | big', default: 'big' },
          $c: '*',
          $d: 'type(<length> | auto)',
          $e: '<length>#',
        },
        '<length> | auto',
      );
      expect(prelude).toBe(
        '@function --f(--a type(<number> | <percentage>), --b type(small | big): big, --c type(*), --d type(<length> | auto), --e <length>#) returns type(<length> | auto)',
      );

      const sheet = new CSSStyleSheet();
      sheet.replaceSync(`${prelude} { result: 1px; }`);
      expect(sheet.cssRules).toHaveLength(1);
    });

    it('preserves parameter order from objects', () => {
      const prelude = formatFunctionPrelude('$$f', {
        $a: true,
        $b: true,
      });
      expect(prelude).toBe('@function --f(--a, --b)');
    });
  });

  describe('formatFunctionDeclarations', () => {
    it('parses result through the DSL (auto-calc)', () => {
      const def: FunctionDefinition = {
        args: ['$value'],
        result: '(-1 * $value)',
      };
      expect(formatFunctionDeclarations(def)).toBe(
        'result: calc(-1 * var(--value));',
      );
    });

    it('emits local variables declared as $name keys before result', () => {
      const def: FunctionDefinition = {
        args: { '$shadow-color': { syntax: '<color>', default: 'inherit' } },
        $offset: '2px',
        result: '$offset $offset ($shadow-color, black)',
      };
      expect(formatFunctionDeclarations(def)).toBe(
        '--offset: 2px; result: var(--offset) var(--offset) var(--shadow-color, black);',
      );
    });
  });

  describe('formatFunctionRule', () => {
    it('produces a complete @function rule', () => {
      const css = formatFunctionRule('$$negative', {
        args: ['$value'],
        result: '(-1 * $value)',
      });
      expect(css).toBe(
        '@function --negative(--value) { result: calc(-1 * var(--value)); }',
      );
    });
  });
});
