import { test } from 'vitest';

import * as batching from '../test/bench';
import { filterBaseProps } from './filter-base-props';

const { BATCH, sink } = batching;

const props = {
  id: 'trigger',
  role: 'button',
  tabIndex: 0,
  className: 'trigger',
  style: { color: 'red' },
  children: 'Open',
  hidden: false,
  disabled: false,
  'aria-label': 'Open menu',
  'aria-expanded': false,
  'data-testid': 'trigger',
  'data-state': 'closed',
  onClick: () => undefined,
  onKeyDown: () => undefined,
  onPress: () => undefined,
  name: 'discarded',
  value: 'discarded',
  type: 'discarded',
  title: 'discarded',
  autoFocus: true,
};

const customProps = new Set(['name', 'value', 'type']);

test(`filterBaseProps, ${BATCH} operations per sample`, async ({ bench }) => {
  await bench.compare(
    bench('common component props', () => {
      for (let i = 0; i < BATCH; i++) {
        sink[i & 7] = filterBaseProps(props);
      }
    }),

    bench('events and custom props', () => {
      for (let i = 0; i < BATCH; i++) {
        sink[i & 7] = filterBaseProps(props, {
          eventProps: true,
          propNames: customProps,
        });
      }
    }),
  );
});
