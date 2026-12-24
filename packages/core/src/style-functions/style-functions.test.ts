import { computeStyles, computeStylesWith } from '../compute-styles';
import { configure, resetConfig } from '../config';
import { createRSCCache } from '../rsc-cache';
// The entry, not its modules: importing it registers the collector lookup.
import { createServerStyleCollector, runWithCollector } from '../ssr';
import { emitCounterStyle } from './counter-style';
import { emitFontFace } from './font-face';
import { emitFunction } from './function';
import { emitGlobalStyles } from './global-styles';
import { emitKeyframes } from './keyframes';
import { emitProperty } from './property';
import { emitRawCSS } from './raw-css';

/** Calls every function as a framework without a request cache does. */
function emitAll(): void {
  emitGlobalStyles('.page', { margin: '1x' });
  emitRawCSS('.raw { top: 0; }');
  emitKeyframes({ from: { opacity: 0 } }, { name: 'fade' });
  emitProperty('$turn', { syntax: '<angle>', initialValue: '0deg' });
  emitFontFace('Brand', { src: 'url(/brand.woff2)' });
  emitCounterStyle({ system: 'cyclic', symbols: '"-"' }, { name: 'dash' });
  emitFunction('$$double', { args: ['$value'], result: '(2 * $value)' });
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

  it('leave nothing behind for a later render when there is no collector', () => {
    emitAll();

    expect(computeStyles({ order: 3 }).css).toMatch(
      /^\.t\w+\.t\w+ \{ order: 3; \}$/,
    );
  });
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
  expect(bound.getCSS()).toBe('.late { top: 0; }');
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
    { css: '.raw { top: 0; }' },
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
