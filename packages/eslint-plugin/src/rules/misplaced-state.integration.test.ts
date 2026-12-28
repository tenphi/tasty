import { Linter } from 'eslint';
import * as parser from '@typescript-eslint/parser';
import { resolve } from 'node:path';
import plugin from '../index.js';

/**
 * Other CSS-in-JS libraries take a state as a key with styles in it. The rules
 * for state maps must not read these styles as states, and hide the real
 * mistake behind their own reports.
 */
describe('a state at the top level of styles', () => {
  const linter = new Linter();
  const filename = resolve('test/fixtures/style-values/component.ts');
  const config = [
    {
      files: ['**/*.ts'],
      languageOptions: { parser },
      plugins: { tasty: plugin },
      rules: plugin.configs.strict.rules,
    },
  ] as never;

  it.each([
    ['hovered', 'known-property'],
    ['hovered & pressed', 'valid-styles-structure'],
    ['!hovered', 'valid-styles-structure'],
    ['theme=danger', 'valid-styles-structure'],
    [':hover', 'no-nested-selector'],
    ['> a', 'no-nested-selector'],
    ['h1, h2', 'no-nested-selector'],
    ['_', 'valid-styles-structure'],
    ['@media(w < 600px)', 'valid-styles-structure'],
    ['@media (max-width: 600px)', 'valid-styles-structure'],
  ])('%s gets one report, from %s', (key, rule) => {
    const code = `
      import { tasty } from '@tastyle/react';
      tasty({
        styles: {
          '${key}': { $gap: '1x', padding: { _: '1x', pressed: '2x' } },
        },
      });
    `;
    const reports = linter.verify(code, config, { filename });

    expect(reports.map(({ ruleId }) => ruleId)).toEqual([`tasty/${rule}`]);
    expect(reports[0].message).toMatch(
      / in(to)? .*value.*: fill: \{|such as fill: \{|sub-element: Name: \{/,
    );
  });
});
