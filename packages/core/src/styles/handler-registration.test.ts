/**
 * Registration-time behaviour of custom style handlers: chunk alignment, one
 * handler per style name, handlers that only read a style, the replacement
 * warning, and dependency-name inference.
 *
 * Components are not involved here, but note for anything that renders: since
 * `resetConfig()` does not clear the caches that a component keeps, components
 * must be created inside `it()`.
 */
import { categorizeStyleKeys } from '../chunks/definitions';
import { CHUNK_NAMES, STYLE_TO_CHUNK } from '../chunks/style-chunk-map';
import { configure, resetConfig } from '../config';
import { renderStyles } from '../pipeline';
import { setWarningHandler } from '../pipeline/warnings';
import { STYLE_HANDLER_MAP, styleHandlers } from '../styles';

import { defineHandler } from './define-handler';
import type { Styles } from './types';

describe('custom handler registration', () => {
  let warnSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    resetConfig();
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {
      /* noop */
    });
  });

  afterEach(() => {
    warnSpy.mockRestore();
    resetConfig();
    vi.unstubAllEnvs();
  });

  describe('chunk alignment', () => {
    it('pulls unknown dependency names into their handler’s chunk', () => {
      // `fill` lives in the appearance chunk; `glaze` is unknown and would
      // otherwise land in `misc`, splitting the handler across two chunks.
      expect(STYLE_TO_CHUNK.get('fill')).toBe(CHUNK_NAMES.APPEARANCE);
      expect(STYLE_TO_CHUNK.get('glaze')).toBeUndefined();

      configure({
        handlers: {
          glaze: defineHandler(['fill', 'glaze'], ({ fill, glaze }) =>
            glaze ? { 'background-color': String(fill ?? glaze) } : undefined,
          ),
        },
      });

      expect(STYLE_TO_CHUNK.get('glaze')).toBe(CHUNK_NAMES.APPEARANCE);
    });

    it('invokes a mixed-dependency handler once with all dependencies', () => {
      const calls: unknown[] = [];

      configure({
        handlers: {
          glaze: defineHandler(['fill', 'glaze'], (props) => {
            calls.push({ ...props });
            return { 'background-color': 'red' };
          }),
        },
      });

      renderStyles({ fill: '#purple', glaze: 'soft' }, '.chunk-test');

      // Before chunk alignment this ran twice — once per chunk — each time with
      // only half of its declared dependencies.
      expect(calls).toEqual([{ fill: '#purple', glaze: 'soft' }]);
    });

    it('keeps all-unknown dependency names together in misc', () => {
      configure({
        handlers: {
          glaze: defineHandler(['glaze', 'glazeTone'], ({ glaze }) =>
            glaze ? { filter: 'blur(1px)' } : undefined,
          ),
        },
      });

      expect(STYLE_TO_CHUNK.get('glaze')).toBe(CHUNK_NAMES.MISC);
      expect(STYLE_TO_CHUNK.get('glazeTone')).toBe(CHUNK_NAMES.MISC);
    });

    it('warns when a handler bridges two built-in chunks', () => {
      vi.stubEnv('NODE_ENV', 'development');

      // `fill` is appearance, `padding` is position — a genuine conflict that
      // cannot be fixed without re-chunking built-in styles.
      configure({
        handlers: {
          spacing: defineHandler(['fill', 'padding'], () => ({ color: 'red' })),
        },
      });

      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('depends on styles from different chunks'),
      );
    });

    it('joins the chunk of a longhand in no list', () => {
      // `borderColor` is in the chunk of `border`, which resets it.
      configure({
        handlers: {
          glaze: defineHandler(['borderColor', 'glaze'], () => ({
            'border-color': 'red',
          })),
        },
      });

      expect([
        ...categorizeStyleKeys({ border: true, borderColor: '#a', glaze: 1 }),
      ]).toEqual([
        [CHUNK_NAMES.APPEARANCE, ['border', 'borderColor', 'glaze']],
      ]);
    });

    it('keeps a custom name that looks like a longhand with its handler', () => {
      vi.stubEnv('NODE_ENV', 'development');

      configure({
        handlers: {
          borderGlow: defineHandler(['borderGlow', 'gap'], () => ({
            gap: '1px',
          })),
        },
      });

      expect([...categorizeStyleKeys({ borderGlow: '1x', gap: '1x' })]).toEqual(
        [[CHUNK_NAMES.DISPLAY, ['borderGlow', 'gap']]],
      );
      expect(warnSpy).not.toHaveBeenCalledWith(
        expect.stringContaining('different chunks'),
      );
    });

    it('keeps custom names together that look like longhands of two chunks', () => {
      vi.stubEnv('NODE_ENV', 'development');

      configure({
        handlers: {
          glow: defineHandler(['borderGlow', 'gapGlow'], () => ({
            color: 'red',
          })),
        },
      });

      expect([
        ...categorizeStyleKeys({ borderGlow: '1x', gapGlow: '1x' }),
      ]).toEqual([[CHUNK_NAMES.MISC, ['borderGlow', 'gapGlow']]]);
      expect(warnSpy).not.toHaveBeenCalledWith(
        expect.stringContaining('different chunks'),
      );
    });

    it('finds the chunk of a name from a handler that comes later', () => {
      vi.stubEnv('NODE_ENV', 'development');

      // `glowColor` starts with `glow`, whose handler reads `halo`, and that
      // one's reads `shadow`.
      configure({
        handlers: {
          glowColor: () => ({ 'box-shadow': '0 0 1px blue' }),
          glow: defineHandler(['glow'], () => ({ 'box-shadow': 'none' }), {
            reads: ['halo'],
          }),
          halo: defineHandler(['halo'], () => undefined, { reads: ['shadow'] }),
        },
      });

      expect([
        ...categorizeStyleKeys({ glow: 1, glowColor: 1, halo: 1, shadow: 1 }),
      ]).toEqual([
        [CHUNK_NAMES.APPEARANCE, ['glow', 'glowColor', 'halo', 'shadow']],
      ]);
      expect(warnSpy).not.toHaveBeenCalled();
    });

    it('restores built-in chunk assignments on resetConfig()', () => {
      configure({
        handlers: {
          glaze: defineHandler(['fill', 'glaze'], () => ({ color: 'red' })),
        },
      });
      expect(STYLE_TO_CHUNK.get('glaze')).toBe(CHUNK_NAMES.APPEARANCE);

      resetConfig();

      expect(STYLE_TO_CHUNK.get('glaze')).toBeUndefined();
      expect(STYLE_TO_CHUNK.get('fill')).toBe(CHUNK_NAMES.APPEARANCE);
    });
  });

  describe('replacement warning', () => {
    function replacementWarnings(): string[] {
      return warnSpy.mock.calls
        .map((call) => String(call[0]))
        .filter((text) => text.includes('replaced a handler'));
    }

    it('names the styles a replaced built-in handler also handled', () => {
      vi.stubEnv('NODE_ENV', 'development');

      // displayStyle also handles hide, textOverflow and whiteSpace. gapStyle
      // and flowStyle only read `display`, and `overflow` has its own
      // handler, so none of those is affected.
      configure({
        handlers: {
          display: ({ display }) =>
            display ? { display: String(display) } : undefined,
        },
      });

      const [message] = replacementWarnings();

      expect(message).toBeDefined();
      expect(message).toContain('hide, textOverflow, whiteSpace.');
      for (const kept of ['flow', 'gap', 'overflow', 'scrollbar']) {
        expect(message).not.toMatch(new RegExp(`\\b${kept}\\b`));
      }
      expect(message).toContain('configure()');
    });

    it('names the plugin a handler came from', () => {
      vi.stubEnv('NODE_ENV', 'development');

      configure({
        plugins: [
          {
            name: 'my-plugin',
            handlers: {
              display: ({ display }) =>
                display ? { display: String(display) } : undefined,
            },
          },
        ],
      });

      expect(replacementWarnings()[0]).toContain('plugin "my-plugin"');
    });

    it('does not warn when the replacement covers every replaced style', () => {
      vi.stubEnv('NODE_ENV', 'development');

      // svgFillStyle's only style is `svgFill`, so nothing is left unhandled.
      configure({
        handlers: {
          svgFill: ({ svgFill }) =>
            svgFill ? { fill: String(svgFill) } : undefined,
        },
      });

      expect(replacementWarnings()).toEqual([]);
    });

    it('says nothing when `fill` is overridden, which leaves the others alone', () => {
      vi.stubEnv('NODE_ENV', 'development');

      // Worth pinning: `fill` is the handler most likely to be overridden (it is
      // the worked example in packages/tastyle/docs/plugins.md).
      configure({
        handlers: {
          fill: ({ fill }) =>
            fill ? { 'background-color': `light-dark(${fill}, #000)` } : null,
        },
      });

      expect(replacementWarnings()).toEqual([]);
      expect(
        renderStyles(
          { fill: 'red', image: 'url(a)', backgroundSize: 'cover' },
          '.t',
        ).map((rule) => rule.declarations),
      ).toEqual([
        'background-color: light-dark(red, #000); background-image: url(a); background-size: cover;',
      ]);
    });

    it('warns once per handler, after the whole configure() call', () => {
      vi.stubEnv('NODE_ENV', 'development');

      // `hide` is replaced with `display`, then handled again by the next
      // handler in the same call, so only textOverflow and whiteSpace are left.
      configure({
        handlers: {
          display: ({ display }) =>
            display ? { display: String(display) } : undefined,
          hide: ({ hide }) => (hide ? { visibility: 'hidden' } : undefined),
        },
      });

      const warnings = replacementWarnings();

      expect(warnings).toHaveLength(1);
      expect(warnings[0]).toContain('"display"');
      expect(warnings[0]).toContain('textOverflow, whiteSpace.');
    });
  });

  describe('one handler per style name', () => {
    function css(styles: Record<string, unknown>): string {
      return renderStyles(styles as never, '.t')
        .map((rule) => rule.declarations)
        .join(' ');
    }

    it('emits nothing of its own for a style its replaced handler left unhandled', () => {
      configure({
        handlers: {
          display: ({ display }) =>
            display ? { display: String(display) } : undefined,
        },
      });

      // On main this fell back to a plain alias: `hide: true` was dropped and
      // `textOverflow: 'ellipsis / 3'` became an invalid declaration. Now
      // `textOverflow` keeps only what its reader, the overflow handler,
      // writes for it.
      expect(css({ hide: true })).toBe('');
      expect(css({ textOverflow: 'ellipsis / 3' })).toBe('overflow: hidden;');
    });

    it('renders a style named like an Object.prototype member as plain CSS', () => {
      // The handler map used to be a plain object, so these names found
      // `Object.prototype` members instead of handlers and threw.
      expect(css({ constructor: '1px' })).toBe('constructor: 1px;');
      expect(css({ toString: '1px' })).toBe('to-string: 1px;');
    });

    it('keeps the handlers that only read a replaced style', () => {
      configure({
        handlers: {
          display: ({ display }) =>
            display ? { display: String(display) } : undefined,
        },
      });

      const flex = css({ display: 'flex', flow: 'column', gap: '2x' });

      expect(flex).toContain('display: flex');
      expect(flex).toContain('flex-flow: column');
      expect(flex).toContain('gap: 16px');

      // `gap` on a block still spaces children with margins rather than
      // emitting a `gap` the block ignores.
      expect(css({ display: 'block', gap: '2x' })).not.toMatch(/(^|\s)gap:/);
    });

    it('lets a later handler in the same call take over a replaced style', () => {
      configure({
        handlers: {
          display: ({ display }) =>
            display ? { display: String(display) } : undefined,
          hide: ({ hide }) => (hide ? { visibility: 'hidden' } : undefined),
        },
      });

      expect(css({ hide: true })).toBe('visibility: hidden;');
    });

    it('replacing `overflow` keeps display and scrollbar working', () => {
      configure({
        handlers: {
          overflow: ({ overflow }) =>
            overflow ? { overflow: `${String(overflow)} !important` } : null,
        },
      });

      // Neither the display nor the scrollbar handler handles overflow.
      expect(css({ display: 'flex', hide: false })).toBe('display: flex;');
      expect(css({ overflow: 'auto' })).toBe('overflow: auto !important;');
      expect(css({ scrollbar: 'none' })).toBe('scrollbar-width: none;');
    });

    it('replacing `scrollbar` keeps overflow working', () => {
      configure({
        handlers: {
          scrollbar: ({ scrollbar }) =>
            scrollbar ? { 'scrollbar-width': 'thin' } : undefined,
        },
      });

      expect(css({ overflow: 'auto' })).toBe('overflow: auto;');
      expect(css({ textOverflow: 'ellipsis' })).toContain('overflow: hidden');
    });

    it('restores the built-in handlers on resetConfig()', () => {
      configure({
        handlers: {
          display: ({ display }) =>
            display ? { display: String(display) } : undefined,
        },
      });
      resetConfig();

      expect(css({ hide: true })).toBe('display: none;');
    });
  });

  describe('built-in handlers as definitions', () => {
    const names = (map: typeof STYLE_HANDLER_MAP) =>
      Object.fromEntries(
        Object.entries(map).map(([name, handlers]) => [name, [...handlers]]),
      );

    it('changes nothing when a built-in handler is registered again', () => {
      vi.stubEnv('NODE_ENV', 'development');

      const before = names(STYLE_HANDLER_MAP);

      configure({
        handlers: { gap: styleHandlers.gap, display: styleHandlers.display },
      });

      expect(names(STYLE_HANDLER_MAP)).toEqual(before);
      expect(warnSpy).not.toHaveBeenCalled();
    });

    it('puts a replaced built-in handler back, with every name it handles', () => {
      configure({
        handlers: {
          display: ({ display }) =>
            display ? { display: String(display) } : undefined,
        },
      });
      configure({ handlers: { display: styleHandlers.display } });

      expect(renderStyles({ hide: true } as never, '.t')[0].declarations).toBe(
        'display: none;',
      );
    });
  });

  describe('reads', () => {
    it('passes a read style to the handler without taking it over', () => {
      vi.stubEnv('NODE_ENV', 'development');

      configure({
        handlers: {
          stack: defineHandler(
            ['stack'],
            ({ stack, display }) =>
              stack && display === 'grid'
                ? { 'grid-template-rows': String(stack) }
                : undefined,
            { reads: ['display'] },
          ),
        },
      });

      const rules = renderStyles(
        { display: 'grid', stack: 'auto 1fr' } as never,
        '.reads',
      );
      const declarations = rules.map((rule) => rule.declarations).join(' ');

      expect(declarations).toContain('display: grid');
      expect(declarations).toContain('grid-template-rows: auto 1fr');
      expect(
        warnSpy.mock.calls.some((call) =>
          String(call[0]).includes('replaced a handler'),
        ),
      ).toBe(false);
    });

    it('keeps a handler with reads inside the chunk of what it reads', () => {
      configure({
        handlers: {
          stack: defineHandler(['stack'], () => undefined, {
            reads: ['display'],
          }),
        },
      });

      expect(STYLE_TO_CHUNK.get('stack')).toBe(STYLE_TO_CHUNK.get('display'));
    });

    it('keeps the plain CSS alias of a read property', () => {
      configure({
        handlers: {
          dim: defineHandler(
            ['dim'],
            ({ dim, opacity }) =>
              dim && opacity === undefined ? { opacity: '0.5' } : undefined,
            { reads: ['opacity'] },
          ),
        },
      });

      const declarations = renderStyles(
        { opacity: '0.8', dim: true } as never,
        '.alias',
      )
        .map((rule) => rule.declarations)
        .join(' ');

      expect(declarations).toBe('opacity: 0.8;');
    });

    it('keeps a style a replacement left unhandled unrendered after its reader is replaced', () => {
      configure({
        handlers: {
          display: ({ display }) =>
            display ? { display: String(display) } : undefined,
          peek: defineHandler(['peek'], () => undefined, {
            reads: ['whiteSpace'],
          }),
        },
      });
      configure({
        handlers: {
          display: ({ display }) =>
            display ? { display: String(display) } : undefined,
          peek: ({ peek }) => (peek ? { cursor: 'help' } : undefined),
        },
      });

      expect(
        renderStyles({ whiteSpace: 'nowrap' } as never, '.unhandled')
          .map((rule) => rule.declarations)
          .join(' '),
      ).toBe('');
    });
  });

  describe('handler results', () => {
    it('accepts numeric declaration values', () => {
      configure({
        handlers: {
          clamp: ({ clamp }) =>
            clamp ? { '-webkit-line-clamp': Number(clamp) } : undefined,
        },
      });

      const rules = renderStyles({ clamp: 3 }, '.num-test');

      expect(rules[0].declarations).toContain('-webkit-line-clamp: 3');
    });

    it.each([
      ['& > a', ['.t.t > a']],
      ['&:hover, & > :is(a, b)', ['.t.t:hover', '.t.t > :is(a, b)']],
      ['::before, ::after', ['.t.t::before', '.t.t::after']],
      [' .child', ['.t.t .child']],
      [' :is(h1, h2)', ['.t.t :is(h1, h2)']],
      [' h1, h2, & > p', ['.t.t h1', '.t.t h2', '.t.t > p']],
      [
        ['', '& > a, & > b'],
        ['.t.t', '.t.t > a', '.t.t > b'],
      ],
    ])('keeps every selector of `$` on the element: %j', ($, selectors) => {
      configure({
        handlers: { ring: ({ ring }) => ({ $, outline: String(ring) }) },
      });

      expect(
        renderStyles({ ring: '1px' }, '.t.t').map((rule) => rule.selector),
      ).toEqual(selectors);
    });

    it('warns when a handler returns a camelCase CSS property name', () => {
      vi.stubEnv('NODE_ENV', 'development');

      const codes: string[] = [];
      setWarningHandler((warning) => codes.push(warning.code));

      try {
        configure({
          handlers: {
            // Wrong: CSS property names must be kebab-case.
            wonky: ({ wonky }) =>
              wonky ? { backgroundColor: String(wonky) } : undefined,
          },
        });

        renderStyles({ wonky: 'red' }, '.camel-test');
      } finally {
        setWarningHandler(null);
      }

      expect(codes).toContain('HANDLER_CAMEL_CASE_KEY');
    });

    it('does not warn for custom properties, which are case-sensitive', () => {
      vi.stubEnv('NODE_ENV', 'development');

      const codes: string[] = [];
      setWarningHandler((warning) => codes.push(warning.code));

      try {
        configure({
          handlers: {
            wonky: ({ wonky }) =>
              wonky ? { '--myGlazeVar': String(wonky) } : undefined,
          },
        });

        renderStyles({ wonky: 'red' }, '.custom-prop-test');
      } finally {
        setWarningHandler(null);
      }

      expect(codes).not.toContain('HANDLER_CAMEL_CASE_KEY');
    });
  });

  describe('documented fill override', () => {
    it('extends `fill` and still gives way to the plain CSS names', () => {
      vi.stubEnv('NODE_ENV', 'development');

      // Pins the worked example in packages/tastyle/docs/plugins.md.
      configure({
        handlers: {
          fill: defineHandler(
            styleHandlers.fill.handles,
            (props) => {
              if (
                typeof props.fill === 'string' &&
                props.fill.startsWith('gradient:')
              ) {
                return { 'background-image': props.fill.slice(9) };
              }
              return styleHandlers.fill(props);
            },
            { reads: styleHandlers.fill.reads },
          ),
        },
      });

      const declarationsOf = (styles: Styles) =>
        renderStyles(styles, '.doc').map((rule) => rule.declarations);

      expect(declarationsOf({ fill: 'gradient:red' })).toEqual([
        'background-image: red;',
      ]);
      expect(declarationsOf({ fill: '#a', backgroundColor: '#b' })).toEqual([
        'background-color: var(--b-color);',
      ]);
      expect(declarationsOf({ fill: '#a', background: '#b' })).toEqual([
        'background: var(--b-color);',
      ]);
      expect(warnSpy).not.toHaveBeenCalled();
    });
  });

  describe('defineHandler', () => {
    it('returns a handler with its names, which can be called', () => {
      const stack = defineHandler(
        ['stack', 'stackGap'],
        ({ stack, display }) => ({ '--stack': `${stack} ${display}` }),
        // A name it also handles is handled, not read.
        { reads: ['display', 'stack'] },
      );

      expect(stack.handles).toEqual(['stack', 'stackGap']);
      expect(stack.reads).toEqual(['display']);
      expect(stack({ stack: '1x', display: 'grid' })).toEqual({
        '--stack': '1x grid',
      });
    });

    it('keeps the names of two handlers that share a function apart', () => {
      const shared = (props: Record<string, unknown>) => ({
        '--names': Object.keys(props).join(' '),
      });

      configure({
        handlers: {
          first: defineHandler(['first'], shared),
          second: defineHandler(['second'], shared),
          third: shared,
        },
      });

      for (const name of ['first', 'second', 'third']) {
        expect(
          renderStyles({ [name]: '1x' } as never, '.t')[0].declarations,
        ).toBe(`--names: ${name};`);
      }
      expect(shared).not.toHaveProperty('handles');
    });

    it('rejects names and handlers of the wrong type where it is called', () => {
      expect(() => defineHandler(1 as never, () => undefined)).toThrow(
        /The style names must be an array of strings/,
      );
      expect(() => defineHandler(['stack'], undefined as never)).toThrow(
        /"stack"\. Expected a function/,
      );
      expect(() =>
        defineHandler(['stack'], () => undefined, {
          reads: 'display' as never,
        }),
      ).toThrow(/`reads` must be an array/);
    });

    it('warns when the list of names is empty', () => {
      vi.stubEnv('NODE_ENV', 'development');

      configure({ handlers: { stack: defineHandler([], () => undefined) } });

      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining(
          'Handler "stack" (from configure()) handles no',
        ),
      );
    });

    it('registers a multi-dependency handler with inferred dependencies', () => {
      configure({
        handlers: {
          spacing: defineHandler(['fill', 'glaze'], ({ fill, glaze }) =>
            glaze ? { 'background-color': String(fill ?? glaze) } : undefined,
          ),
        },
      });

      const rules = renderStyles(
        { fill: 'rgb(1 2 3)', glaze: 'soft' },
        '.define-test',
      );

      expect(rules[0].declarations).toContain('background-color: rgb(1 2 3)');
    });
  });
});
