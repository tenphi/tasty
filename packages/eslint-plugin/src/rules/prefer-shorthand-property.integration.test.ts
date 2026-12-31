import { Linter } from 'eslint';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { renderStyles, tasty } from '@tastyle/react';
import plugin from '../index.js';
import { SHORTHAND_MAPPING } from '../constants.js';

const linter = new Linter();
const ruleConfig = [
  {
    plugins: { tasty: plugin as never },
    rules: { 'tasty/prefer-shorthand-property': 'warn' },
  },
] as never;

describe('prefer-shorthand-property token guidance', () => {
  it.each(['inherit', 'initial', 'unset', 'revert', 'revert-layer'])(
    'names `font` for fontFamily: %s, which gives the same CSS',
    (keyword) => {
      for (const args of ['', 'Base, ']) {
        const code = `import { tasty } from '@tastyle/react'; tasty(${args}{ styles: { fontFamily: '${keyword}' } });`;
        const messages = linter.verify(code, ruleConfig);

        expect(messages).toHaveLength(1);
        expect(messages[0].message).toContain("'font'");
        expect(messages[0].message).not.toContain("'preset'");
      }

      expect(renderStyles({ font: keyword }).rules[0].declarations).toBe(
        renderStyles({ fontFamily: keyword }).rules[0].declarations,
      );
    },
  );

  it.each(Object.entries(SHORTHAND_MAPPING))(
    'explains independent overrides for report-only %s diagnostics',
    (native, mapping) => {
      for (const args of ['', 'Base, ']) {
        const code = `import { tasty } from '@tastyle/react'; tasty(${args}{ styles: { ${native}: '1x' } });`;
        const result = linter.verifyAndFix(code, ruleConfig);

        if (mapping.part || (mapping.extensionOnly && !args)) {
          expect(result.fixed).toBe(false);
          expect(result.messages).toEqual([]);
        } else if (mapping.safeFix && !args) {
          expect(result.fixed).toBe(true);
          expect(result.messages).toEqual([]);
        } else {
          expect(result.fixed).toBe(false);
          expect(result.output).toBe(code);
          expect(result.messages).toHaveLength(1);
          expect(result.messages[0].message).toContain('token');
          expect(result.messages[0].message).toContain('keep its other values');
        }
      }
    },
  );

  it.each([
    [`tasty({ styles: { borderColor: { _: '#red', on: '#blue' } } })`, true],
    [`tasty({ styles: { Body: { borderColor: '#red' } } })`, true],
    [`tastyStatic({ borderColor: '#red' })`, false],
    [`tastyStatic('.card', { borderColor: '#red' })`, false],
    [`tastyStatic(Base, { borderColor: '#red' })`, false],
    [`useStyles({ borderColor: '#red' })`, false],
    [`useGlobalStyles('body', { borderColor: '#red' })`, false],
    [
      `const Card = tasty({}); const view = <Card styles={{ borderColor: '#red' }} />`,
      true,
    ],
  ])('includes applicable token guidance in %s', (call, usesTokensProp) => {
    const code = `import { tasty, useStyles, useGlobalStyles } from '@tastyle/react'; import { tastyStatic } from '@tastyle/compiler/static'; ${call};`;
    const config = [
      {
        ...ruleConfig[0],
        languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } },
      },
    ] as never;
    const result = linter.verifyAndFix(code, config);

    expect(result.fixed).toBe(false);
    expect(result.output).toBe(code);
    expect(result.messages).toHaveLength(1);
    if (usesTokensProp) {
      expect(result.messages[0].message).toContain("via the 'tokens' prop");
    } else {
      expect(result.messages[0].message).toContain(
        'set its CSS custom property on the target element',
      );
      expect(result.messages[0].message).not.toContain('base component');
    }
  });

  it('accepts the token pattern under recommended and strict presets', () => {
    const code = `import { tasty } from '@tastyle/react';
      const Card = tasty({
        styles: { '$v-padding': '2x', padding: '$v-padding 1x' },
      });
      const view = <Card tokens={{ '$v-padding': '4x' }} />;
    `;

    for (const preset of ['recommended', 'strict'] as const) {
      const config = [
        {
          ...plugin.configs[preset],
          languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } },
        },
      ] as never;
      expect(linter.verify(code, config)).toEqual([]);
    }
  });

  it('keeps sub-element token defaults on the component root', () => {
    const code = `import { tasty } from '@tastyle/react';
      tasty({ styles: { Body: { borderColor: '#red' } } });`;
    const messages = linter.verify(code, ruleConfig);
    expect(messages[0].message).toContain(
      'Declare the default on the component root so this sub-element inherits the token.',
    );

    const { rules } = renderStyles({
      '#body-border': '#red',
      Body: { border: '#body-border' },
    });
    expect(rules.find((rule) => !rule.selector)?.declarations).toContain(
      '--body-border-color:',
    );
    const body = rules.find((rule) => rule.selector.includes('Body'))!;
    expect(body.declarations).toContain('var(--body-border-color)');
    expect(body.declarations).not.toContain('--body-border-color:');
  });

  it.each(['fontSize', 'fontWeight', 'lineHeight', 'fontStyle'])(
    'keeps preset names and modifiers static when overriding %s',
    (native) => {
      const code = `import { tasty } from '@tastyle/react';
        tasty(Base, { styles: { ${native}: 'inherit' } });`;
      const messages = linter.verify(code, ruleConfig);
      expect(messages[0].message).toContain(
        'use the CSS value tokens referenced by a named preset',
      );
      expect(messages[0].message).toContain(
        'Keep preset names and modifiers static.',
      );
    },
  );

  it.each(['scrollbarWidth', 'scrollbarGutter'])(
    'uses a token in the %s longhand rather than a static modifier',
    (native) => {
      const code = `import { tasty } from '@tastyle/react';
        tasty(Base, { styles: { ${native}: 'auto' } });`;
      const messages = linter.verify(code, ruleConfig);
      expect(messages[0].message).toContain(`'${native}' longhand`);
      expect(messages[0].message).toContain(
        'width and gutter modifiers are static.',
      );
      const token =
        native === 'scrollbarWidth' ? '$scrollbar-width' : '$scrollbar-gutter';
      expect(renderStyles({ [native]: token }).rules[0].declarations).toContain(
        `${token.slice(1)}: var(--${token.slice(1)});`,
      );
    },
  );
});

/**
 * Render a component on the server, where Tasty puts its CSS next to the
 * element, and return that CSS and the element's inline style.
 */
function renderCard(Card: any, props: object = {}) {
  const html = renderToStaticMarkup(createElement(Card, props));
  const css = html.match(/<style[^>]*>(.*?)<\/style>/s)?.[1];
  const style = html.match(/<div[^>]*? style="([^"]*)"/)?.[1];

  return { css, style };
}

describe('the rewrite of a side or a limit', () => {
  const parts = Object.entries(SHORTHAND_MAPPING).filter(
    ([, mapping]) => mapping.part,
  );

  // `borderBlockStart` is plain CSS, so it needs a style and a color.
  const partValue = (native: string) =>
    native.startsWith('border') ? '2x solid #red' : '2x';

  /** The styles that the hint names, for a base of `1x`. */
  function rewrite(native: string, { property, hint }: (typeof parts)[0][1]) {
    const value = hint
      .slice(hint.indexOf("'") + 1, -1)
      .replace('..., ...', `1x, ${partValue(native)}`)
      .replace('{min}', native.startsWith('min') ? '2x' : 'initial')
      .replace('{size}', '1x')
      .replace('{max}', native.startsWith('max') ? '2x' : 'initial');

    return { [property]: value };
  }

  /** The declarations, with a border or an axis written side by side. */
  function longhands(styles: Record<string, string>) {
    const result: Record<string, string> = {};

    for (const { declarations } of renderStyles(styles).rules) {
      for (const [, name, value] of declarations.matchAll(
        /([\w-]+): ([^;]+);/g,
      )) {
        const sides = /^border$/.test(name)
          ? ['top', 'right', 'bottom', 'left']
          : /-(block|inline)$/.test(name)
            ? ['start', 'end']
            : null;
        const values = name.startsWith('border') ? [value] : value.split(' ');

        if (!sides) result[name] = value;
        sides?.forEach((side, i) => {
          result[`${name}-${side}`] = values[i] ?? values[0];
        });
      }
    }
    return result;
  }

  it.each(parts)('%s gives the same CSS as the hint', (native, mapping) => {
    expect(longhands(rewrite(native, mapping))).toEqual(
      longhands({ [mapping.property]: '1x', [native]: partValue(native) }),
    );
  });
});

describe('preset token guidance against Tasty', () => {
  it('references the preset CSS value token without changing its name', () => {
    const Card = tasty({
      styles: { '$body-font-size': '2x', preset: 'body' },
    });
    const initial = renderCard(Card);
    const overridden = renderCard(Card, {
      tokens: { '$body-font-size': '20x' },
    });

    expect(initial.css).toContain('font-size: var(--body-font-size,');
    expect(overridden.style).toBe('--body-font-size:160px');
    expect(overridden.css).toBe(initial.css);
  });
});
