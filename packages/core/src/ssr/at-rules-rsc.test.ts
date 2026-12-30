/**
 * Server Components write the at-rules that the browser and the collector write
 * in `property-parity.test.ts`. Here there is no `document`, so the styles come
 * back inline.
 */
import { computeStyles, computeStylesWith } from '../compute-styles';
import { configure, resetConfig } from '../config';
import { createRSCCache } from '../rsc-cache';
import type { InlineStyle } from '../rsc-cache';
import { emitCounterStyle } from '../style-functions/counter-style';
import { emitGlobalStyles } from '../style-functions/global-styles';
import { emitKeyframes } from '../style-functions/keyframes';
import { atRuleCases, atRulesIn } from '../test/at-rule-cases';
import type { Render } from '../test/at-rule-cases';
import {
  factorsIn,
  functionCalls,
  functionConfig,
  growing,
} from '../test/function-cases';
import { hashAtRule } from '../utils/hash';

import { createServerStyleCollector } from './collector';

/** The configured styles are in the CSS of the collector, also here. */
function getInternals(): string[] {
  const collector = createServerStyleCollector();
  collector.collectInternals();
  return collector.getArtifacts().map(({ css }) => css);
}

function renderInline(renders: Render[]): InlineStyle[][] {
  const cache = createRSCCache();
  const scope = { getInlineCache: () => cache };

  return renders.map((render) => {
    render(scope);
    // The next element brings what a style function wrote.
    return [
      ...((render(scope) as ReturnType<typeof computeStylesWith> | undefined)
        ?.inlineStyles ?? []),
      ...(computeStylesWith(undefined, undefined, scope).inlineStyles ?? []),
    ];
  });
}

const cssOf = (styles: InlineStyle[]) => styles.map(({ css }) => css);

afterEach(() => resetConfig());

it.each(atRuleCases)(
  'the at-rules of the page: $title',
  ({ config, renders, rules, serverComponents = rules }) => {
    const defaults = new Set(getInternals());
    if (config) configure(config);

    // React keeps one tag for each style.
    const css = new Set([
      ...getInternals(),
      ...renderInline(renders).flatMap(cssOf),
    ]);

    expect(atRulesIn([...css].join('\n'), defaults)).toEqual(
      atRulesIn(serverComponents.join('\n')),
    );
  },
);

it('the browser finds a rule by its href only if the name is a hash', () => {
  const steps = { to: { $rot: '1turn' } };
  const mark = { system: 'cyclic', symbols: '"-"' };
  const styles = renderInline([
    (scope) => emitKeyframes(steps, undefined, undefined, scope),
    (scope) => emitCounterStyle(mark, undefined, scope),
    (scope) =>
      computeStylesWith(
        {
          animation: 'spin 1s',
          '@keyframes': { spin: steps },
          '@counter-style': { mark },
          '@font-face': { Brand: { src: 'local("Arial")' } },
          '@function': { $$same: { args: ['$value'], result: '$value' } },
          '@property': { $lean: { syntax: '<angle>', initialValue: '0deg' } },
        },
        undefined,
        scope,
      ),
  ]).flat();

  const found = styles.filter(({ href, css }) => href === hashAtRule(css));
  const names = found.map(({ css }) => /^@\S+ \S+/.exec(css)?.[0]);
  expect([...new Set(names)]).toEqual([
    expect.stringMatching(/^@keyframes tk\w+$/),
    expect.stringMatching(/^@counter-style tcs\w+$/),
    expect.stringMatching(/^@keyframes spin-\w+$/),
  ]);
});

describe('the @property rules of Server Components', () => {
  const rotated =
    (order: number): Render =>
    (scope) =>
      computeStylesWith({ $rot: '30deg', order }, undefined, scope);

  it('come with every element that sets the property', () => {
    // React can remove the first element, with a Suspense fallback.
    const [first, second] = renderInline([rotated(1), rotated(2)]);
    const type = first.find(({ css }) => css.includes('@property --rot'));

    expect(type?.href).toBeDefined();
    expect(second).toContain(type);
  });

  it('come with every element that takes the type of a reference', () => {
    const themed =
      (order: number): Render =>
      (scope) =>
        computeStylesWith(
          { '#text': 'light-dark(black, white)', order },
          undefined,
          scope,
        );
    const [, first, second] = renderInline([
      (scope) => computeStylesWith({ '#label': '#text' }, undefined, scope),
      themed(1),
      themed(2),
    ]);
    const rules = first.filter(({ css }) => css.includes('@property'));

    expect(rules.map(({ css }) => css).join('\n')).toMatch(
      /--text-color \{ syntax: "\*"[^]*--label-color \{ syntax: "\*"/,
    );
    expect(second).toEqual(expect.arrayContaining(rules));
  });

  it('stay with the page when a style function shows the type', () => {
    const [styles] = renderInline([
      (scope) => emitGlobalStyles('.page', { $rot: '30deg' }, undefined, scope),
    ]);
    const type = styles.find(({ css }) => css.includes('@property --rot'));

    expect(type).toBeDefined();
    expect(type?.href).toBeUndefined();
  });

  it('are left to the collector for configured tokens', () => {
    configure({ tokens: { $rot: '10deg' } });

    const css = renderInline([rotated(1)])
      .flatMap(cssOf)
      .join('\n');

    expect(getInternals().join('\n')).toContain('@property --rot');
    expect(css).not.toContain('@property');
  });
});

it.each(functionCalls)(
  'each component gets the function that it defines, for %s',
  (_, value) => {
    configure(functionConfig);

    for (const factor of [2, 3]) {
      const { className, css } = computeStyles(growing(value, factor));
      expect(factorsIn(css!, className)).toEqual([`${factor}`, `${factor}`]);
    }
  },
);

it('autoPropertyTypes: false holds in another copy of the modules', async () => {
  configure({ autoPropertyTypes: false, tokens: { $lean: '10deg' } });

  vi.resetModules();
  const copy = await import('../compute-styles');
  // It takes the defaults for what it can't see.
  (await import('../config')).getConfig();
  const { createServerStyleCollector: create } = await import('./collector');
  const collector = create();
  copy.computeStylesWith({ $rot: '30deg' }, undefined, {
    getCollector: () => collector,
  });

  expect(collector.getCSS()).toContain('--rot: 30deg');
  expect(collector.getCSS()).not.toMatch(/@property --(?:rot|lean) /);
});
