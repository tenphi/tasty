/** The `tasty()` for Vue on a page. `server.test.ts` renders it on a server. */

import {
  createApp,
  createSSRApp,
  h,
  nextTick,
  onMounted,
  onUpdated,
  reactive,
  ref,
  shallowRef,
} from 'vue';
import type { App, Component } from 'vue';
import type { MockInstance } from 'vitest';
import { renderToString } from 'vue/server-renderer';

import { configure, resetConfig } from '../../config';
import {
  destroy,
  hasPendingStyleWrites,
  resetStyleBatch,
} from '../../injector';
import { ServerStyleCollector } from '../../ssr/collector';
import {
  checkComponentCase,
  componentCases,
  createCaseComponent,
} from '../component-cases';
import { COLLECTOR, tasty, TastyBatchProvider } from './tasty';

let app: App | undefined;
let warn: MockInstance<typeof console.warn>;

function mount(component: Component): HTMLElement {
  const container = document.body.appendChild(document.createElement('div'));
  app = createApp(component);
  app.mount(container);
  return container.firstElementChild as HTMLElement;
}

beforeEach(() => {
  warn = vi.spyOn(console, 'warn').mockReturnValue(undefined);
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  document.body.innerHTML = '';
  destroy();
  resetConfig();
  resetStyleBatch();
  // Vue warns about an attribute that reaches no element, and about markup of
  // the server that is not what the page renders.
  const messages = warn.mock.calls
    .map(String)
    .filter((message) => !message.startsWith('Feature flags'));
  warn.mockRestore();
  expect(messages).toEqual([]);
});

describe('the shared cases', () => {
  for (const testCase of componentCases) {
    it(testCase.name, () =>
      checkComponentCase(testCase, async (input) => {
        const Case = createCaseComponent<Component>(tasty, input);
        const current = shallowRef(input.before ?? input.props ?? {});
        const element = mount(() => {
          const { className, ...props } = current.value;
          return h(Case, { ...props, class: className });
        });

        // The second render takes the class names that the component kept.
        current.value = { ...input.props };
        await nextTick();
        return element.parentElement!.innerHTML;
      }),
    );
  }
});

it('calls a listener once, and fills a ref and the slots', () => {
  const Card = tasty({
    as: 'section',
    styles: { Title: { color: 'rgb(1 2 3)' } },
    elements: { Title: 'h2' },
  });
  const Extended = tasty(Card, { class: 'mine' });
  const onClick = vi.fn();
  const element = ref<HTMLElement>();
  const card = mount(() =>
    h(Extended, { ref: element, onClick }, () => h(Extended.Title, () => 'Hi')),
  );

  card.click();
  expect(onClick).toHaveBeenCalledTimes(1);
  expect(element.value).toBe(card);

  const title = card.firstElementChild!;
  expect(title.outerHTML).toBe('<h2 data-element="Title">Hi</h2>');
  expect(getComputedStyle(title).color).toBe('rgb(1, 2, 3)');
});

it('follows a reactive styles object that changes in place', async () => {
  const Card = tasty({ styles: { padding: '1x', opacity: 0.5 } });
  const styles = reactive({ padding: '2x' });
  const card = mount(() => h(Card, { styles }));
  expect(getComputedStyle(card).padding).toBe('16px');

  styles.padding = '3x';
  await nextTick();
  expect(getComputedStyle(card).padding).toBe('24px');
  expect(getComputedStyle(card).opacity).toBe('0.5');
});

it('writes a batch after the render and before a hook can measure', async () => {
  configure({ batchInjection: true });
  const Box = tasty({ styles: { height: '10px' } });
  const width = ref(20);
  const seen: unknown[] = [];

  const Measured = {
    props: ['width'],
    setup(props: { width: number }) {
      const box = ref<HTMLElement>();
      const measure = () => seen.push(box.value!.offsetWidth);
      onMounted(measure);
      onUpdated(measure);
      return () => [
        h(Box, { ref: box, styles: { width: `${props.width}px` } }),
        h(() => {
          seen.push(hasPendingStyleWrites());
          return null;
        }),
      ];
    },
  };
  mount(() =>
    h('main', [
      h(TastyBatchProvider, () => h(Measured, { width: width.value })),
    ]),
  );
  expect(seen).toEqual([true, 20]);

  width.value = 30;
  await nextTick();
  expect(seen).toEqual([true, 20, true, 30]);
});

it('hydrates what the server rendered', async () => {
  // The server and the page each load the modules of the app.
  function loadApp() {
    const Card = tasty({
      as: 'section',
      tokens: { $size: '2x' },
      styles: { padding: '$size' },
      elements: { Title: 'h2' },
    });
    return createSSRApp(() =>
      h(Card, { class: 'mine' }, () => h(Card.Title, () => 'Hi')),
    );
  }

  const server = loadApp();
  server.provide(COLLECTOR, new ServerStyleCollector());
  const container = document.body.appendChild(document.createElement('div'));
  container.innerHTML = await renderToString(server);
  const card = container.firstElementChild!;
  const { className } = card;

  app = loadApp();
  app.mount(container);
  expect(container.firstElementChild).toBe(card);
  expect(card.className).toBe(className);
  expect(getComputedStyle(card).padding).toBe('16px');
});
