/**
 * CSS reads URLs, strings and the names that authors choose with their case, and
 * keywords, units, functions and hex colors in any case. Tasty matches the second
 * kind in lower case, and must not change the first kind.
 *
 * What browsers make of the names is in `case-browser.test.ts`.
 */
import { configure, resetConfig } from '../config';
import { inspectConfig } from '../config-inspect';
import { formatFunctionRule } from '../functions';
import { renderStyles } from '../pipeline';
import { parsePropertyToken } from '../properties';
import { styleHandlers } from '../styles';
import type { Styles } from '../styles/types';
import { resolveFunctionColor } from '../utils/function-color';
import { processTokens } from '../utils/process-tokens';
import { foldDslCase, normalizeDslName } from '../utils/string';
import { parseColor, parseStyle } from '../utils/styles';
import { generateTypographyTokens } from '../utils/typography';

import { CSS_WIDE_KEYWORDS } from './const';

const css = (styles: Styles) =>
  renderStyles(styles, '.t')
    .map((rule) => rule.declarations)
    .join(' ');

describe('DSL name case', () => {
  afterEach(() => {
    resetConfig();
  });

  describe('references', () => {
    it('keeps inner case in a custom property name', () => {
      expect(parseStyle('$myVar').output).toBe('var(--myVar)');
      expect(parseStyle('$myLongVarName').output).toBe('var(--myLongVarName)');
    });

    it('folds a leading capital', () => {
      expect(parseStyle('$Foo').output).toBe('var(--foo)');
      expect(parseStyle('$MyVar').output).toBe('var(--myVar)');
    });

    it('applies the same rule to color token names', () => {
      expect(parseStyle('#myBrand').output).toBe('var(--myBrand-color)');
      expect(parseStyle('#Purple').output).toBe('var(--purple-color)');
    });

    it('applies the same rule to literal name forms', () => {
      expect(parseStyle('$$myProp').output).toBe('--myProp');
      expect(parseStyle('##myBrand').output).toBe('--myBrand-color');
    });

    it('keeps case through fallback, alpha and calc forms', () => {
      expect(parseStyle('($myVar, 2x)').output).toBe('var(--myVar, 16px)');
      expect(parseStyle('calc($myVar * 2)').output).toBe(
        'calc(var(--myVar) * 2)',
      );
      expect(parseStyle('#purple.$myAlpha').output).toBe(
        'color-mix(in oklab, var(--purple-color) calc(var(--myAlpha) * 100%), transparent)',
      );
    });

    it('keeps a custom property name written out as CSS exactly', () => {
      // The browser matches `var(--myVar)` against `--myVar` as written, so a
      // name spelled out in CSS keeps its case — leading capital included.
      expect(parseStyle('var(--myVar)').output).toBe('var(--myVar)');
      expect(parseStyle('var(--MyVar, 2X)').output).toBe('var(--MyVar, 16px)');
      expect(parseStyle('VAR(--myBrand-color)').output).toBe(
        'var(--myBrand-color)',
      );
    });

    it('folds what is never a name', () => {
      expect(parseStyle('2X').output).toBe('16px');
      expect(parseStyle('1.5REM').output).toBe('1.5rem');
      expect(parseStyle('CALC(100% - 2X)').output).toBe('calc(100% - 16px)');
      expect(parseStyle('TranslateX(2X)').output).toBe('translateX(16px)');
      expect(parseStyle('RGB(255 0 0 / .5)').output).toBe('rgb(255 0 0 / .5)');
      expect(parseStyle('Inherit').output).toBe('inherit');
      expect(parseStyle('#FF0000').output).toBe('var(--ff0000-color, #ff0000)');
      expect(parseStyle('#FFF').output).toBe('var(--fff-color, #fff)');
    });
  });

  describe('definitions', () => {
    it('round-trips a camelCase custom property', () => {
      const { rules } = renderStyles({ $myVar: '2x', padding: '$myVar' });
      const css = rules.map((rule) => rule.declarations).join(' ');

      expect(css).toBe('--myVar: 16px; padding: var(--myVar);');
    });

    it('round-trips a camelCase color token', () => {
      const { rules } = renderStyles({
        '#myBrand': '#purple',
        fill: '#myBrand',
      });
      const css = rules.map((rule) => rule.declarations).join(' ');

      expect(css).toContain('--myBrand-color: var(--purple-color);');
      expect(css).toContain('background-color: var(--myBrand-color);');
    });

    it('folds a leading capital on both sides', () => {
      const { rules } = renderStyles({ $Foo: '2x', padding: '$Foo' });
      const css = rules.map((rule) => rule.declarations).join(' ');

      expect(css).toBe('--foo: 16px; padding: var(--foo);');
    });

    it('folds a name that starts with a digit up to its first hyphen', () => {
      expect(css({ '#2XL-Soft': 'red', fill: '#2XL-Soft' })).toBe(
        '--2xl-Soft-color: red; background-color: var(--2xl-Soft-color);',
      );
    });

    it('folds a leading capital outside ASCII on both sides', () => {
      expect(css({ '#Ünicode': 'red', fill: '#Ünicode' })).toBe(
        '--ünicode-color: red; background-color: var(--ünicode-color);',
      );
    });

    it('folds the names of `@property` and `@function` like references', () => {
      expect(parsePropertyToken('$Kind')?.cssName).toBe('--kind');
      expect(parsePropertyToken('#Brand')?.cssName).toBe('--brand-color');

      expect(parseStyle('$$Shrink(2x)').output).toBe('--shrink(16px)');
      expect(
        formatFunctionRule('$$Shrink', {
          args: { $Amount: '<length>' },
          result: 'calc($Amount / 2)',
        }),
      ).toBe(
        '@function --shrink(--amount <length>) { result: calc(var(--amount) / 2); }',
      );
    });

    it('emits configured tokens under the name a reference resolves to', () => {
      expect(
        processTokens({ $Foo: '2x', $myVar: '3x', '#myBrand': '#purple' }),
      ).toEqual({
        '--foo': '16px',
        '--myVar': '24px',
        '--myBrand-color': 'var(--purple-color)',
      });
      // …which is exactly what a reference to each one asks for.
      expect(parseStyle('$Foo').output).toBe('var(--foo)');
      expect(parseStyle('$myVar').output).toBe('var(--myVar)');
      expect(parseStyle('#myBrand').output).toBe('var(--myBrand-color)');
    });

    it('matches predefined token keys case-insensitively', () => {
      // Lookup stays case-insensitive even though the emitted name keeps case.
      configure({ replaceTokens: { $CardPadding: '4x' } });

      expect(parseStyle('$cardpadding').output).toBe('32px');
      expect(parseStyle('$CardPadding').output).toBe('32px');
    });
  });

  describe('URLs, strings and names', () => {
    it.each<[string, Styles, string]>([
      ['a URL', { image: 'url(/img/Hero.PNG)' }, 'url(/img/Hero.PNG)'],
      [
        'a URL with spaces and a quoted one',
        { cursor: 'URL( /A.cur ), url("/B 2X.cur"), Pointer' },
        'url( /A.cur ), url("/B 2X.cur"), Pointer',
      ],
      [
        'the data of a URL',
        { image: 'url(data:image/png;base64,iVBORw0KGgo2X/A+8B=)' },
        'url(data:image/png;base64,iVBORw0KGgo2X/A+8B=)',
      ],
      [
        'the fragment of a URL',
        { mask: 'url(sprite.svg#Icon) No-Repeat' },
        'url(sprite.svg#Icon) No-Repeat',
      ],
      ['a string', { content: '"Hello World"' }, '"Hello World"'],
      [
        'a string with what looks like syntax',
        { content: `"2X #FFF $Foo url(A) \\"B\\"" 'It\\'s 3X'` },
        `"2X #FFF $Foo url(A) \\"B\\"" 'It\\'s 3X'`,
      ],
      [
        'a string in a function',
        { clipPath: 'path("M0 0L10 10")' },
        'path("M0 0L10 10")',
      ],
      ['a name', { containerName: 'Card' }, 'Card'],
      ['a name that ends like a unit', { gridArea: 'col2X' }, 'col2X'],
      [
        'a name in two parts',
        { gridArea: 'Head / Head-End' },
        'Head / Head-End',
      ],
      ['a name with an escape', { gridArea: '\\31 A' }, '\\31 A'],
      [
        'a name with escaped parentheses',
        { gridArea: 'Foo\\(Bar\\)' },
        'Foo\\(Bar\\)',
      ],
      ['a name with an escaped dot', { gridArea: 'Foo\\.5X' }, 'Foo\\.5X'],
      [
        'what looks like a comment in a string or a URL',
        { image: 'url(/a/*B*/c.png), url("/*D*/") /* e */' },
        'url(/a/*B*/c.png), url("/*D*/")',
      ],
      ['a name outside ASCII', { gridArea: 'ÜberX' }, 'ÜberX'],
      [
        'a name that is a color keyword elsewhere',
        { gridArea: 'Canvas / currentColor' },
        'Canvas / currentColor',
      ],
      [
        'names in brackets',
        { gridColumns: '[Start] MINMAX(2X, 1FR) [End]' },
        '[Start] minmax(16px, 1fr) [End]',
      ],
      [
        'names in functions',
        { content: 'Counters(Item, ". ", MyCounter)' },
        'counters(Item, ". ", MyCounter)',
      ],
      ['a font', { $font: 'Inter, "Fira Code"' }, 'Inter, "Fira Code"'],
    ])('keeps the case of %s', (_, styles, value) => {
      const [declaration] = css(styles).split(/;$/);

      expect(declaration.slice(declaration.indexOf(': ') + 2)).toBe(value);
    });

    it('keeps the case of a replaced token', () => {
      configure({
        replaceTokens: { $area: 'MainArea', $hero: 'url(/Hero.PNG)' },
      });

      expect(css({ gridArea: '$area' })).toBe('grid-area: MainArea;');
      expect(css({ image: '$hero' })).toBe('background-image: url(/Hero.PNG);');
    });

    it('names a preset as its tokens are named', () => {
      const tokens = generateTypographyTokens({
        myHeading: { fontSize: '24px', lineHeight: '32px', fontWeight: '700' },
      });

      expect(processTokens(tokens)).toHaveProperty('--myHeading-font-size');
      expect(css({ preset: 'myHeading / STRONG' })).toContain(
        'font-size: var(--myHeading-font-size, ',
      );
      expect(css({ preset: 'myHeading / STRONG' })).toContain(
        'font-weight: var(--bold-font-weight)',
      );
      // A name that starts with a digit reads as a number with a unit.
      const sizes = generateTypographyTokens({
        '2XL': { fontSize: '32px', lineHeight: '40px', fontWeight: '700' },
      });

      expect(processTokens(sizes)).toHaveProperty('--2xl-font-size');
      expect(css({ preset: '2XL' })).toContain(
        'font-size: var(--2xl-font-size, ',
      );
      // Like `$H1`.
      expect(css({ preset: 'H1' })).toBe(css({ preset: 'h1' }));
      expect(css({ preset: 'Bold Italic' })).toBe(
        css({ preset: 'bold italic' }),
      );
    });

    it('does not share a cached value between two cases', () => {
      expect(parseStyle('CaseA caseB').output).toBe('CaseA caseB');
      expect(parseStyle('casea caseb').output).toBe('casea caseb');
      expect(parseStyle('CASEA CASEB').output).toBe('CASEA CASEB');
      expect(parseStyle('CaseA caseB').output).toBe('CaseA caseB');
    });
  });

  describe('keywords in any case', () => {
    /**
     * The words each handler reads. A string is the value of the first style it
     * handles. The CSS-wide keywords are tried with every style.
     */
    const SIZES = ['auto', 'stretch', 'min 2x', 'max 2x', 'fixed 2x'];
    const SIDES = ['1x top', 'inherit left, 2x right', 'auto longhand'];
    const EDGES = ['1x start', 'inherit end', 'auto longhand'];
    const KEYWORDS: Record<keyof typeof styleHandlers, (string | Styles)[]> = {
      blockSize: SIZES,
      border: ['2bw dashed red top', 'dotted left, inherit', 'none longhand'],
      color: ['red', 'transparent', 'currentcolor'],
      display: [
        'grid',
        { whiteSpace: 'pre-wrap' },
        { textOverflow: 'ellipsis / 2' },
        { textOverflow: 'clip' },
      ],
      overflow: [
        'auto',
        { overflow: 'auto', textOverflow: 'ellipsis' },
        { overflow: 'auto', textOverflow: 'initial' },
        { scrollbar: 'always' },
        { overflow: 'clip', scrollbar: 'always none' },
      ],
      fade: ['2x', '2x top red blue', 'left, 1x right'],
      fill: ['red', 'transparent', 'currentcolor'],
      image: ['none'],
      svgFill: ['red', 'none'],
      flow: [
        { display: 'inline-grid', flow: 'row dense' },
        { display: 'inline-flex', flow: 'column wrap' },
      ],
      gap: [
        '1x',
        'normal',
        { display: 'grid', gap: '1x' },
        { display: 'inline-flex', gap: '1x 2x' },
        { flow: 'row', gap: '1x' },
        { flow: 'row wrap', gap: '1x' },
        { flow: 'row nowrap', gap: '1x' },
        { gap: '1x', rowGap: 'normal', columnGap: 'inherit' },
      ],
      height: SIZES,
      inset: [...SIDES, '2x bottom dock'],
      inlineSize: SIZES,
      blockPadding: EDGES,
      inlinePadding: EDGES,
      blockMargin: EDGES,
      inlineMargin: EDGES,
      blockInset: EDGES,
      inlineInset: EDGES,
      blockScrollMargin: EDGES,
      inlineScrollMargin: EDGES,
      blockScrollPadding: EDGES,
      inlineScrollPadding: EDGES,
      blockBorder: ['2bw dashed red start', 'dotted longhand'],
      inlineBorder: ['2bw dashed red start', 'dotted longhand'],
      margin: SIDES,
      outline: ['2ow dashed red / 1x', 'none'],
      padding: SIDES,
      placement: ['center start', { align: 'center' }, { justify: 'stretch' }],
      preset: [
        'h1 / strong italic tight',
        'bold italic',
        { font: 'monospace' },
        { fontStyle: 'italic', fontWeight: 'bold' },
        { textTransform: 'uppercase' },
      ],
      radius: ['1r top-left', '1r top', 'round', 'ellipse', 'leaf', 'backleaf'],
      scrollMargin: SIDES,
      scrollPadding: SIDES,
      scrollbar: [
        'thin red blue',
        'auto',
        'none',
        'stable',
        'both-edges',
        { overflow: 'auto', scrollbar: 'always' },
        { overflow: 'scroll', scrollbar: 'always' },
        { scrollbar: 'always', textOverflow: 'ellipsis' },
      ],
      shadow: ['inset 0 0 1x red', 'none'],
      transition: ['fill .2s ease-in 1s, opacity', 'none'],
      userSelect: ['none'],
      width: SIZES,
    };

    const withValues = (styles: Styles, change: (value: string) => string) =>
      Object.fromEntries(
        Object.entries(styles).map(([name, value]) => [
          name,
          change(String(value)),
        ]),
      ) as Styles;
    const anyCase = (styles: Styles) =>
      JSON.stringify(renderStyles(styles, '.t')).toLowerCase();

    it.each(Object.entries(KEYWORDS))('%s', (key, values) => {
      const { handles } = styleHandlers[key as keyof typeof styleHandlers];
      const all = [
        ...values.map((value) =>
          typeof value === 'string' ? { [handles[0]]: value } : value,
        ),
        ...handles.flatMap((name) =>
          [...CSS_WIDE_KEYWORDS].map((keyword) => ({ [name]: keyword })),
        ),
      ] as Styles[];

      for (const styles of all) {
        const upper = withValues(styles, (value) => value.toUpperCase());
        const title = withValues(styles, (value) =>
          value.replace(/\b[a-z]/g, (letter) => letter.toUpperCase()),
        );

        expect(anyCase(upper)).toBe(anyCase(styles));
        expect(anyCase(title)).toBe(anyCase(styles));
      }
    });

    it('takes a value that is no string', () => {
      expect(css({ font: 5 } as unknown as Styles)).toMatch(/^font-family: 5,/);
    });

    it('gives handlers keywords in lower case and the rest as written', () => {
      const [group] = parseStyle('Solid 2X Red AUTO "A" url(B)').groups;

      expect(group.mods).toEqual(['solid']);
      expect(group.values).toEqual(['16px', 'auto', '"A"', 'url(B)']);
      expect(group.colors).toEqual(['red']);
      expect(group.all).toEqual([
        'Solid',
        '16px',
        'Red',
        'AUTO',
        '"A"',
        'url(B)',
      ]);
      expect(group.output).toBe('Solid 16px Red AUTO "A" url(B)');
    });

    it('fades a color mix as in lower case', () => {
      const mix = 'Color-Mix(In oklab, Red 0%, Transparent)';
      configure({ replaceTokens: { '#nothing': mix } });

      expect(css({ fill: '#surface+#nothing' })).toBe(
        'background-color: var(--surface-color);',
      );
      expect(parseColor(mix)).toMatchObject({ opacity: 0 });
    });

    it('finds a custom function or unit with capitals in its name', () => {
      configure({
        functions: {
          toRem: ([group]) => `${parseFloat(group.output) / 16}rem`,
          myTone: ([group]) => `rgb(${group.output})`,
        },
        replaceTokens: { '#tone': 'myTone(1 2 3)' },
        units: { gridStep: '4px' },
      });

      expect(parseStyle('toRem(24) TOREM(8) 2gridStep').output).toBe(
        '1.5rem 0.5rem 8px',
      );
      expect(parseStyle('#tone #tone.5').groups[0].colors).toEqual([
        'rgb(1 2 3)',
        'rgb(1 2 3 / .5)',
      ]);
      expect(resolveFunctionColor('myTone(1 2 3)')).toBe('rgb(1 2 3)');
      // Lint compares the names with the ones the project lists.
      expect(inspectConfig().functions).toContain('toRem');
    });

    it('finds a unit with capitals in another unit', () => {
      configure({
        units: { gridStep: '4px', bigStep: '2gridStep', wide: '2X' },
      });

      expect(parseStyle('2bigStep 2wide').output).toBe('16px 32px');
    });

    it('gives a custom function the names as written', () => {
      configure({
        functions: { icon: ([group]) => `url(/icons/${group.all[0]}.svg)` },
      });

      expect(parseStyle('ICON(ArrowUp)').output).toBe(
        'url(/icons/ArrowUp.svg)',
      );
    });
  });

  describe('helpers', () => {
    it('normalizeDslName folds only the first character', () => {
      expect(normalizeDslName('Foo')).toBe('foo');
      expect(normalizeDslName('myVar')).toBe('myVar');
      expect(normalizeDslName('MyVar')).toBe('myVar');
      expect(normalizeDslName('my-var')).toBe('my-var');
      expect(normalizeDslName('2XL-Soft')).toBe('2xl-Soft');
      expect(normalizeDslName('')).toBe('');
    });

    it('foldDslCase folds functions, units and hex colors', () => {
      expect(foldDslCase('1BW SOLID $myVar')).toBe('1bw SOLID $myVar');
      expect(foldDslCase('#FF0000 #1AB $Foo')).toBe('#ff0000 #1ab $foo');
      expect(foldDslCase('CALC(VAR(--myGap) * 2X)')).toBe(
        'calc(var(--myGap) * 2x)',
      );
      expect(foldDslCase('"2X" URL(A2X) "2X 3X')).toBe('"2X" url(A2X) "2X 3X');
      expect(foldDslCase('--Fn(2X) --2Up -2X')).toBe('--Fn(2x) --2Up -2x');
    });
  });
});
