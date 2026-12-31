import { computeStyles, computeStylesWith } from '../compute-styles';
import { configure, resetConfig } from '../config';
import { createRSCCache } from '../rsc-cache';
import type { RequestScope } from '../rsc-cache';
// The entry, not its modules: importing it registers the collector lookup.
import { createServerStyleCollector, runWithCollector } from '../ssr';
import { emitCounterStyle } from './counter-style';
import { emitFontFace } from './font-face';
import { emitFunction } from './function';
import { emitGlobalStyles } from './global-styles';
import { emitKeyframes } from './keyframes';
import { emitProperty } from './property';
import { emitRawCSS } from './raw-css';
import type { Styles } from '../styles/types';
import { resetStyleWarnings } from '../utils/warnings';

const EMITTERS: Record<string, () => void> = {
  emitGlobalStyles: () => emitGlobalStyles('.page', { margin: '1x' }),
  emitRawCSS: () => emitRawCSS('.raw { top: 0; }'),
  emitKeyframes: () =>
    void emitKeyframes({ from: { opacity: 0 } }, { name: 'fade' }),
  emitProperty: () =>
    emitProperty('$turn', { syntax: '<angle>', initialValue: '0deg' }),
  emitFontFace: () => emitFontFace('Brand', { src: 'url(/brand.woff2)' }),
  emitCounterStyle: () =>
    void emitCounterStyle(
      { system: 'cyclic', symbols: '"-"' },
      { name: 'dash' },
    ),
  emitFunction: () =>
    emitFunction('$$double', { args: ['$value'], result: '(2 * $value)' }),
};

/** Calls every function as a framework without a request cache does. */
function emitAll(): void {
  for (const emit of Object.values(EMITTERS)) emit();
}

describe('style functions without a request cache', () => {
  it('write to the collector of a server render once', () => {
    const collector = createServerStyleCollector();
    runWithCollector(collector, () => {
      emitAll();
      emitAll();
    });
    const css = collector.getCSS();

    for (const piece of [
      '.page { margin: 8px; }',
      '.raw { top: 0; }',
      '@keyframes fade',
      '@property --turn',
      'url(/brand.woff2)',
      '@counter-style dash',
      '@function --double',
    ]) {
      expect(css.split(piece), piece).toHaveLength(2);
    }
  });

  // A page can have a component that styles nothing with `tasty()`.
  it.each(Object.entries(EMITTERS))(
    '%s() alone brings the configured styles to a page',
    (_, emit) => {
      configure({ tokens: { $size: '1px' } });
      try {
        const collector = createServerStyleCollector();
        runWithCollector(collector, emit);
        expect(collector.getCSS()).toContain(':root { --size: 1px; }');
      } finally {
        resetConfig();
      }
    },
  );

  it('leave nothing behind for a later render when there is no collector', () => {
    emitAll();

    expect(computeStyles({ order: 3 }).css).toMatch(
      /^\.t\w+\.t\w+ \{ order: 3; \}$/,
    );
  });
});

it('emitGlobalStyles() warns about two calls that share a place in the browser', () => {
  vi.stubEnv('NODE_ENV', 'development');
  const warn = vi.spyOn(console, 'warn').mockReturnValue(undefined);
  const request = (...styles: Styles[]) =>
    runWithCollector(createServerStyleCollector(), () => {
      emitGlobalStyles('.card:hover', { color: 'red' });
      emitGlobalStyles('.card', { color: 'red' }, { id: 'red' });
      emitGlobalStyles('.card', { color: 'red' }, { id: '.card:theme' });
      for (const style of styles) emitGlobalStyles('.card', style);
    });

  request({ margin: '1x' }, { margin: '1x' });
  request({ padding: '1x' });
  expect(warn).not.toHaveBeenCalled();

  request({ margin: '1x' }, { padding: '1x' });
  expect(warn.mock.calls).toEqual([
    [expect.stringContaining('Two calls of useGlobalStyles(".card")')],
  ]);

  warn.mockRestore();
  vi.unstubAllEnvs();
});

it('style functions and computeStylesWith() collect for the framework', () => {
  const nearest = createServerStyleCollector();
  const bound = createServerStyleCollector();
  let current: typeof nearest | undefined = nearest;
  const scope = { getCollector: () => current };

  runWithCollector(bound, () => {
    emitRawCSS('.raw { top: 0; }', undefined, undefined, scope);
    computeStylesWith({ order: 3 }, undefined, scope);

    // The framework has none, as outside a render.
    current = undefined;
    emitRawCSS('.late { top: 0; }', undefined, undefined, scope);
  });

  expect(nearest.getCSS()).toContain('.raw { top: 0; }');
  expect(nearest.getCSS()).toContain('order: 3');
  expect(bound.getCSS()).toContain('.late { top: 0; }');
  expect(bound.getCSS()).not.toMatch(/\.raw|order: 3/);
});

it('style functions share the request cache with computeStylesWith()', () => {
  const cache = createRSCCache();
  const scope = { getInlineCache: () => cache };
  emitRawCSS('.raw { top: 0; }', undefined, undefined, scope);

  const { className, inlineStyles } = computeStylesWith(
    { order: 3 },
    undefined,
    scope,
  );
  // The rules of a selector have no name to share one tag by.
  expect(inlineStyles).toEqual([
    { css: '.raw { top: 0; }', isRaw: true },
    { href: className, css: `.${className}.${className} { order: 3; }` },
  ]);
});

it('style functions queue an at-rule for each element, unless its name can mean another one', () => {
  const cache = createRSCCache();
  const scope = { getInlineCache: () => cache };
  const steps = { from: { opacity: 0 } };
  const dash = { system: 'cyclic', symbols: '"-"' };

  /** What the element after the calls renders. It has no styles of its own. */
  const render = () => {
    emitKeyframes(steps, undefined, undefined, scope);
    emitCounterStyle(dash, undefined, scope);
    emitFontFace('Brand', { src: 'url(/brand.woff2)' }, undefined, scope);
    emitGlobalStyles(
      '.page',
      { animation: 'pulse 1s', '@keyframes': { pulse: steps } },
      undefined,
      scope,
    );
    emitKeyframes(steps, { name: 'fade' }, undefined, scope);
    emitCounterStyle(dash, { name: 'dash' }, scope);
    return computeStylesWith(undefined, undefined, scope).inlineStyles!;
  };
  const namesOf = (styles: ReturnType<typeof render>) =>
    styles.map(({ css }) => css.replace(/ \{.*/s, ''));

  const fallback = render();
  const content = render();

  expect(namesOf(content)).toEqual([
    expect.stringMatching(/^@keyframes tkf\w+$/),
    expect.stringMatching(/^@counter-style tcs\w+$/),
    '@font-face',
    expect.stringMatching(/^@keyframes pulse-\w+$/),
  ]);
  expect(namesOf(fallback)).toEqual([
    ...namesOf(content),
    '.page',
    '@keyframes fade',
    '@counter-style dash',
  ]);
  // React keeps one tag for each `href`.
  expect(content).toEqual(fallback.filter(({ href }) => href));
});

it('emitKeyframes() and emitCounterStyle() name a rule after its content', () => {
  configure({ namePrefix: 'mb' });
  const emit = (opacity: number, symbols: string) => [
    emitKeyframes({ from: { opacity } }),
    emitCounterStyle({ system: 'cyclic', symbols }),
  ];

  try {
    const inline = emit(0, '"-"');
    const collected = runWithCollector(createServerStyleCollector(), () => {
      // Another order of calls does not change a name.
      const other = emit(1, '"+"');
      return { other, same: emit(0, '"-"') };
    });

    expect(inline).toEqual([
      expect.stringMatching(/^mbkf[a-z0-9]+$/),
      expect.stringMatching(/^mbcs[a-z0-9]+$/),
    ]);
    expect(collected.same).toEqual(inline);
    expect(collected.other[0]).not.toBe(inline[0]);
    expect(collected.other[1]).not.toBe(inline[1]);
  } finally {
    resetConfig();
  }
});

describe('two rules with one name in Server Components', () => {
  const steps = (opacity: number) => ({ to: { opacity } });
  const mark = (symbols: string) => ({ system: 'cyclic', symbols });
  const size = (result: string) => ({ args: ['$value'], result });

  beforeEach(() => {
    resetStyleWarnings();
    vi.stubEnv('NODE_ENV', 'development');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  /** The CSS of one request, with an element after each call. */
  function render(calls: ((scope: RequestScope) => Styles | void)[]) {
    const warn = vi.spyOn(console, 'warn').mockReturnValue();
    const cache = createRSCCache();
    const scope = { getInlineCache: () => cache };
    const styles = calls.flatMap(
      (call) =>
        computeStylesWith(call(scope) ?? undefined, undefined, scope)
          .inlineStyles!,
    );
    // React keeps one tag for each `href`.
    const seen = new Set<string>();
    const css = styles
      .filter(({ href }) => !href || (!seen.has(href) && seen.add(href)))
      .map((style) => style.css);

    return { css, warnings: warn.mock.calls.map(([message]) => message) };
  }

  it('the last @keyframes', () => {
    const { css, warnings } = render(
      [0.1, 0.1, 0.2, 0.1].map((opacity) => (scope) => {
        emitKeyframes(steps(opacity), { name: 'pulse' }, undefined, scope);
      }),
    );

    // The later rule wins on the page.
    expect(css).toEqual(
      [0.1, 0.2, 0.1].map(
        (opacity) => `@keyframes pulse { to { opacity: ${opacity} } }`,
      ),
    );
    expect(warnings).toEqual([
      expect.stringContaining('two different "@keyframes pulse" rules'),
    ]);
  });

  it('the first @keyframes of a factory with equal deps', () => {
    const { css, warnings } = render(
      [0.1, 0.2].map((opacity) => (scope) => {
        const factory = () => steps(opacity);
        emitKeyframes(factory, [], { name: 'pulse' }, scope);
      }),
    );

    expect(css).toEqual(['@keyframes pulse { to { opacity: 0.1 } }']);
    expect(warnings).toEqual([]);
  });

  it('the last CSS with one `id`', () => {
    const write = (scope: RequestScope, value: number) => {
      const css = `.raw { top: ${value}px; }`;
      emitRawCSS(css, { id: 'one' }, undefined, scope);
      emitGlobalStyles('.card', { order: value }, { id: 'one' }, scope);
    };
    const { css } = render([
      (scope) => {
        write(scope, 1);
        write(scope, 2);
      },
      // The one before is on the page already, so this one comes after it.
      (scope) => write(scope, 3),
    ]);

    expect(css).toEqual([
      '.raw { top: 2px; }',
      '.card { order: 2; }',
      '.raw { top: 3px; }',
      '.card { order: 3; }',
    ]);
  });

  it('the first CSS of a useRawCSS() factory with equal deps', () => {
    const { css } = render(
      [0, 1].map((top) => (scope) => {
        const factory = () => `.raw { top: ${top}; }`;
        emitRawCSS(factory, [], { id: 'raw' }, scope);
      }),
    );

    expect(css).toEqual(['.raw { top: 0; }']);
  });

  it.each<[string, ((scope: RequestScope) => Styles | void)[]]>([
    [
      '@counter-style',
      [
        (scope) => void emitCounterStyle(mark('"-"'), { name: 'mark' }, scope),
        (scope) => void emitCounterStyle(mark('"."'), { name: 'mark' }, scope),
        () => ({ '@counter-style': { mark: mark('"+"') } }),
      ],
    ],
    [
      '@counter-style',
      [
        () => ({ '@counter-style': { mark: mark('"-"') } }),
        () => ({ '@counter-style': { mark: mark('"."') } }),
        (scope) => void emitCounterStyle(mark('"+"'), { name: 'mark' }, scope),
      ],
    ],
    [
      '@function',
      [
        (scope) => emitFunction('$$size', size('$value'), undefined, scope),
        (scope) => emitFunction('$$size', size('1px'), undefined, scope),
        () => ({ '@function': { $$size: size('2px') } }),
      ],
    ],
    [
      '@function',
      [
        () => ({ '@function': { $$size: size('$value') } }),
        () => ({ '@function': { $$size: size('1px') } }),
        (scope) => emitFunction('$$size', size('2px'), undefined, scope),
      ],
    ],
  ])('the first %s, from a style function or from styles', (atRule, calls) => {
    const { css, warnings } = render(calls);

    expect(css.length).toBeGreaterThan(0);
    expect(new Set(css).size).toBe(1);
    expect(css[0]).toMatch(/symbols: "-"|result: var\(--value\)/);
    expect(warnings).toEqual([
      expect.stringContaining(`two different "${atRule} `),
    ]);
  });

  describe('@property', () => {
    type Call = (scope: RequestScope) => Styles | void;

    const angle = (initialValue: string) => ({
      syntax: '<angle>',
      initialValue,
    });
    const inStyles =
      (value: string): Call =>
      () => ({ '@property': { $turn: angle(value) } });
    const inFunction =
      (value: string): Call =>
      (scope) =>
        emitProperty('$turn', angle(value), scope);
    const inferred: Call = (scope) =>
      emitGlobalStyles('.page', { $turn: '30deg' }, undefined, scope);

    afterEach(() => resetConfig());

    /** The `@property --turn` rules of a request, each one once. */
    function renderTurn(calls: Call[]) {
      const { css, warnings } = render(calls);
      const rules = css.filter((rule) => rule.includes('@property --turn '));
      return { rules: [...new Set(rules)], warnings };
    }

    it.each<[string, Call[]]>([
      ['a style', [inStyles('10deg'), inferred]],
      ['useProperty()', [inferred, inFunction('10deg'), inStyles('10deg')]],
    ])('the configured one, not the one of %s', (_, calls) => {
      configure({ properties: { $turn: angle('45deg') } });
      const { rules, warnings } = renderTurn(calls);

      // The same rule as in the CSS of the collector.
      const collector = createServerStyleCollector();
      collector.collectInternals();
      expect(rules).toEqual([
        '@property --turn { syntax: "<angle>"; inherits: true; initial-value: 45deg; }',
      ]);
      expect(collector.getCSS()).toContain(rules[0]);
      expect(warnings).toEqual([
        expect.stringContaining(
          'two different "@property --turn" rules, and the configured one',
        ),
      ]);
    });

    it.each<[string, string, Call[]]>([
      ['a style', '10deg', [inStyles('10deg'), inFunction('20deg'), inferred]],
      ['useProperty()', '10deg', [inFunction('10deg'), inStyles('20deg')]],
    ])('the first one, from %s', (_, value, calls) => {
      const { rules } = renderTurn(calls);

      expect(rules).toEqual([
        `@property --turn { syntax: "<angle>"; inherits: true; initial-value: ${value}; }`,
      ]);
    });

    it.each([inStyles, inFunction])(
      'a definition after a type that Tasty inferred (%#)',
      (define) => {
        const { rules } = renderTurn([
          inferred,
          define('10deg'),
          define('20deg'),
          inferred,
        ]);

        // The page keeps both, and the rule outside the layer applies.
        expect(rules).toEqual([
          expect.stringMatching(/^@layer .*initial-value: 0deg/),
          expect.stringMatching(/^@property .*initial-value: 10deg/),
        ]);
      },
    );

    it('a definition of a configured token, whose type is on the page', () => {
      configure({ tokens: { $turn: '30deg' } });
      const { rules, warnings } = renderTurn([inferred, inStyles('10deg')]);

      expect(rules).toEqual([
        expect.stringMatching(/^@property .*initial-value: 10deg/),
      ]);
      expect(warnings).toEqual([]);
    });
  });
});
