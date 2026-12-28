import { renderStyles } from '../pipeline';

import { resetStyleWarnings } from '../utils/warnings';

import { gapStyle } from './gap';

describe('gapStyle', () => {
  describe('gap', () => {
    it.each([null, undefined, false, ''])('skips an unset gap (%s)', (gap) => {
      expect(gapStyle({ display: 'flex', gap })).toBeNull();
    });

    it('renders a native gap for flex and grid', () => {
      expect(gapStyle({ display: 'flex', gap: '1x' })).toEqual({
        gap: '8px',
      });
      expect(gapStyle({ display: 'inline-grid', gap: '1x 2x' })).toEqual({
        gap: '8px 16px',
      });
    });

    it('uses the default gap for true and px for a number', () => {
      expect(gapStyle({ display: 'flex', gap: true })).toEqual({
        gap: '8px',
      });
      expect(gapStyle({ display: 'flex', gap: 4 })).toEqual({ gap: '4px' });
    });

    it('collapses equal parts into one value', () => {
      expect(gapStyle({ display: 'flex', gap: '1x 1x' })).toEqual({
        gap: '8px',
      });
    });

    it('keeps a CSS-wide keyword on any layout', () => {
      expect(gapStyle({ display: 'flex', gap: 'inherit' })).toEqual({
        gap: 'inherit',
      });
      expect(gapStyle({ gap: 'unset' })).toEqual({ gap: 'unset' });
    });
  });

  describe('rowGap and columnGap', () => {
    it('override their part of gap in one declaration', () => {
      expect(gapStyle({ display: 'flex', gap: '1x', columnGap: '2x' })).toEqual(
        { gap: '8px 16px' },
      );
      expect(gapStyle({ display: 'grid', gap: '1x 2x', rowGap: '3x' })).toEqual(
        { gap: '24px 16px' },
      );
      expect(
        gapStyle({ display: 'grid', gap: '1x 2x', columnGap: '1x' }),
      ).toEqual({ gap: '8px' });
    });

    it('set their own property without gap', () => {
      expect(gapStyle({ display: 'flex', columnGap: '2x' })).toEqual({
        'column-gap': '16px',
      });
      expect(
        gapStyle({ display: 'grid', rowGap: '1x', columnGap: '2x' }),
      ).toEqual({ 'row-gap': '8px', 'column-gap': '16px' });
    });

    it('take one value each, with gap units and defaults', () => {
      expect(gapStyle({ display: 'flex', rowGap: 0 })).toEqual({
        'row-gap': '0px',
      });
      expect(gapStyle({ display: 'flex', rowGap: true })).toEqual({
        'row-gap': '8px',
      });
    });

    it('take `normal`, which the parser reads as a modifier', () => {
      expect(gapStyle({ display: 'flex', rowGap: 'normal' })).toEqual({
        'row-gap': 'normal',
      });
      expect(
        gapStyle({ display: 'flex', gap: '1x', columnGap: 'normal' }),
      ).toEqual({ gap: '8px normal' });
    });

    it.each([
      ['normal 1x', 'normal 8px'],
      ['1x Normal', '8px normal'],
      ['normal var(--Gap)', 'normal var(--Gap)'],
      ['normal normal', 'normal'],
    ])('keep the place of `normal` in gap: %s', (gap, expected) => {
      expect(gapStyle({ display: 'grid', gap })).toEqual({ gap: expected });
    });

    it('warn about the values they ignore', () => {
      resetStyleWarnings();
      vi.stubEnv('NODE_ENV', 'development');
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {
        /* noop */
      });

      try {
        expect(gapStyle({ display: 'flex', rowGap: '1x 2x' })).toEqual({
          'row-gap': '8px',
        });
        expect(gapStyle({ display: 'flex', gap: '1x 2x 3x' })).toEqual({
          gap: '8px 16px',
        });
        expect(warn.mock.calls.map((call) => String(call[0]))).toEqual([
          expect.stringContaining(
            'rowGap="1x 2x": takes at most 1 value. The extra values are ignored.',
          ),
          expect.stringContaining(
            'gap="1x 2x 3x": takes at most 2 values. The extra values are ignored.',
          ),
        ]);
      } finally {
        warn.mockRestore();
        vi.unstubAllEnvs();
      }
    });

    it.each([null, undefined, false, ''])(
      'leave gap alone when unset (%s)',
      (value) => {
        expect(
          gapStyle({
            display: 'flex',
            gap: '1x 2x',
            rowGap: value,
            columnGap: value,
          }),
        ).toEqual({ gap: '8px 16px' });
        expect(
          gapStyle({ display: 'flex', rowGap: value, columnGap: value }),
        ).toBeNull();
      },
    );

    it('split gap into longhands next to a CSS-wide keyword', () => {
      // `gap: inherit 16px` is not valid CSS.
      expect(
        gapStyle({ display: 'flex', gap: 'inherit', columnGap: '2x' }),
      ).toEqual({ 'row-gap': 'inherit', 'column-gap': '16px' });
      expect(gapStyle({ display: 'flex', gap: '1x', rowGap: 'unset' })).toEqual(
        { 'row-gap': 'unset', 'column-gap': '8px' },
      );
    });
  });

  describe('on a block', () => {
    it('spaces a column with the row part', () => {
      expect(gapStyle({ gap: '1x 2x' })).toEqual({
        $: '& > *:not(:last-child)',
        'margin-bottom': '8px',
      });
      expect(gapStyle({ gap: '1x', rowGap: '3x' })).toEqual({
        $: '& > *:not(:last-child)',
        'margin-bottom': '24px',
      });
    });

    it('spaces a row with the column part', () => {
      expect(gapStyle({ flow: 'row', gap: '1x 2x' })).toEqual({
        $: '& > *:not(:last-child)',
        'margin-right': '16px',
      });
      expect(gapStyle({ flow: 'row', gap: '1x', columnGap: '3x' })).toEqual({
        $: '& > *:not(:last-child)',
        'margin-right': '24px',
      });
    });

    it('renders a longhand without gap as its own property', () => {
      // The display may come from outside the styles, and a multi-column
      // layout reads `column-gap`.
      expect(gapStyle({ columnGap: '2x' })).toEqual({ 'column-gap': '16px' });
      expect(gapStyle({ flow: 'column', rowGap: '2x' })).toEqual({
        'row-gap': '16px',
      });
      expect(gapStyle({ flow: 'row wrap', rowGap: '1x' })).toEqual({
        'row-gap': '8px',
      });
    });

    it('renders a longhand across the flow as its own property', () => {
      // Margins have nothing to space with it.
      expect(gapStyle({ gap: '1x', columnGap: '2x' })).toEqual([
        { 'column-gap': '16px' },
        { $: '& > *:not(:last-child)', 'margin-bottom': '8px' },
      ]);
    });

    it('skips the part of gap across the flow', () => {
      expect(gapStyle({ gap: '1x 2x' })).toEqual({
        $: '& > *:not(:last-child)',
        'margin-bottom': '8px',
      });
    });

    it('spaces a wrapping flow with both parts', () => {
      expect(
        gapStyle({ flow: 'row wrap', gap: '1x', columnGap: '2x' }),
      ).toEqual([
        {
          'margin-right': 'calc(-1 * 16px)',
          'margin-bottom': 'calc(-1 * 8px)',
        },
        { $: '& > *', 'margin-right': '16px', 'margin-bottom': '8px' },
      ]);
    });

    it('renders a keyword part as its own property', () => {
      expect(gapStyle({ rowGap: 'inherit' })).toEqual({
        'row-gap': 'inherit',
      });
      expect(gapStyle({ gap: '1x', rowGap: 'normal' })).toEqual({
        'row-gap': 'normal',
      });
      // The other part keeps its margins.
      expect(gapStyle({ gap: '1x', columnGap: 'unset' })).toEqual([
        { 'column-gap': 'unset' },
        { $: '& > *:not(:last-child)', 'margin-bottom': '8px' },
      ]);
      expect(
        gapStyle({ flow: 'row wrap', gap: '1x', columnGap: 'initial' }),
      ).toEqual([
        { 'column-gap': 'initial', 'margin-bottom': 'calc(-1 * 8px)' },
        { $: '& > *', 'margin-bottom': '8px' },
      ]);
    });
  });
});

describe('gap with its longhands in the pipeline', () => {
  function rules(styles: Parameters<typeof renderStyles>[0]) {
    return renderStyles(styles, '.t').map((rule) => ({
      atRules: rule.atRules,
      selector: rule.selector,
      declarations: rule.declarations,
    }));
  }

  it('makes a longhand state map exclusive with gap', () => {
    // One rule sets each property in each state, so the result does not
    // depend on rule order.
    expect(
      rules({
        display: 'flex',
        gap: '1x',
        columnGap: { _: 0, '@media(w >= 640px)': '2x' },
      }),
    ).toEqual([
      { atRules: undefined, selector: '.t', declarations: 'display: flex;' },
      {
        atRules: ['@media (not (width >= 640px))'],
        selector: '.t',
        declarations: 'gap: 8px 0px;',
      },
      {
        atRules: ['@media (width >= 640px)'],
        selector: '.t',
        declarations: 'gap: 8px 16px;',
      },
    ]);
  });

  it('keeps `columnGap` in a multi-column layout', () => {
    expect(rules({ columnCount: 3, columnGap: '2x' })).toEqual([
      {
        atRules: undefined,
        selector: '.t',
        declarations: 'column-count: 3; column-gap: 16px;',
      },
    ]);
  });

  it('spaces the children of a block by a longhand', () => {
    expect(rules({ gap: '1x', rowGap: '3x' })).toEqual([
      {
        atRules: undefined,
        selector: '.t > *:not(:last-child)',
        declarations: 'margin-bottom: 24px;',
      },
    ]);
  });
});
