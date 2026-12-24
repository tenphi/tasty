/**
 * Server Components write the at-rules that the browser and the collector write
 * in `property-parity.test.ts`. Here there is no `document`, so the styles come
 * back inline.
 */
import { computeStylesWith } from '../compute-styles';
import { configure, resetConfig } from '../config';
import { createRSCCache } from '../rsc-cache';
import type { InlineStyle } from '../rsc-cache';
import { emitGlobalStyles } from '../style-functions/global-styles';
import { atRuleCases, atRulesIn } from '../test/at-rule-cases';
import type { Render } from '../test/at-rule-cases';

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

describe('the @property rules of Server Components', () => {
  const rotated =
    (order: number): Render =>
    (scope) =>
      computeStylesWith({ $rot: '30deg', order }, undefined, scope);

  it('come with every element that sets the property', () => {
    // React can remove the first element, with a Suspense fallback.
    const [first, second] = renderInline([rotated(1), rotated(2)]);
    const type = first.find(({ css }) => css.startsWith('@property --rot'));

    expect(type?.href).toBeDefined();
    expect(second).toContain(type);
  });

  it('stay with the page when a style function shows the type', () => {
    const [styles] = renderInline([
      (scope) => emitGlobalStyles('.page', { $rot: '30deg' }, undefined, scope),
    ]);
    const type = styles.find(({ css }) => css.startsWith('@property --rot'));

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
