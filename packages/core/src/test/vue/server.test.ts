/** The `tasty()` for Vue on a server. `browser.test.ts` has what needs a page. */

import { createSSRApp, h } from 'vue';
import type { Component } from 'vue';
import { renderToString } from 'vue/server-renderer';

import { resetConfig } from '../../config';
import { ServerStyleCollector } from '../../ssr/collector';
import {
  checkComponentCase,
  componentCases,
  createCaseComponent,
} from '../component-cases';
import { COLLECTOR, tasty } from './tasty';

function render(
  component: Component,
  collector = new ServerStyleCollector(),
): Promise<string> {
  const app = createSSRApp(component);
  app.provide(COLLECTOR, collector);
  return renderToString(app);
}

describe('the shared cases', () => {
  afterEach(resetConfig);

  for (const testCase of componentCases) {
    it(testCase.name, () =>
      checkComponentCase(testCase, (input, collector) => {
        const Case = createCaseComponent<Component>(tasty, input);
        const { className, ...props } = input.props ?? {};
        return render(() => h(Case, { ...props, class: className }), collector);
      }),
    );
  }
});

it('gives each of two overlapping requests its own CSS', async () => {
  const Card = tasty({ styles: { padding: '2x' } });
  const waiting: (() => void)[] = [];
  const page = (margin: string) => ({
    async setup() {
      await new Promise<void>((resolve) => waiting.push(resolve));
      return () => h(Card, { styles: { margin } });
    },
  });

  const collectors = [new ServerStyleCollector(), new ServerStyleCollector()];
  const pages = [
    render(page('1x'), collectors[0]),
    render(page('3x'), collectors[1]),
  ];
  // Both have started, and the second one ends first.
  await vi.waitFor(() => expect(waiting).toHaveLength(2));
  waiting[1]();
  await pages[1];
  waiting[0]();
  await pages[0];

  const [first, second] = collectors.map((collector) => collector.getCSS());
  expect(first).toContain('padding: 16px');
  expect(first).toContain('margin: 8px');
  expect(first).not.toContain('margin: 24px');
  expect(second).toContain('padding: 16px');
  expect(second).toContain('margin: 24px');
  expect(second).not.toContain('margin: 8px');
});

describe('a template', () => {
  const Button = tasty({
    as: 'button',
    mods: { isLoading: true },
    modProps: { isLoading: Boolean, isPrimary: Boolean, size: ['s', 'l'] },
    tokenProps: { progressWidth: '$progress' },
    styleProps: ['paddingInline'],
  });
  const Extended = tasty(Button, { modProps: ['isActive'] });
  const renderTemplate = (template: string) =>
    render({ template, components: { Button, Extended } });

  it('leaves out a Boolean prop that nobody passes', async () => {
    // Vue makes `false` of it, which would hide the option's `true`.
    expect(await renderTemplate('<Button />')).toBe(
      '<button data-is-loading class=""></button>',
    );
  });

  it('turns a mod off', async () => {
    expect(await renderTemplate('<Button :is-loading="false" />')).toBe(
      '<button class=""></button>',
    );
  });

  it('takes props with dashes, and attributes without a value', async () => {
    const html = await renderTemplate(
      '<Button is-primary disabled hide size="l" progress-width="3x" padding-inline="7px" data-id="1">Go</Button>',
    );
    expect(html).toMatch(
      /^<button data-is-loading data-is-primary data-size="l" data-id="1" disabled class="t\w+ t\w+" style="--progress:24px;" data-disabled>Go<\/button>$/,
    );
  });

  it('takes the props of the base on an extension', async () => {
    expect(await renderTemplate('<Extended is-primary is-active />')).toBe(
      '<button data-is-loading data-is-active data-is-primary class=""></button>',
    );
  });
});
