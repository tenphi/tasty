import '@testing-library/jest-dom/vitest';
import { configure } from '@testing-library/react';
import { expect } from 'vitest';

import { getCSSTextForNode } from '@tastyle/core/src/injector';

configure({ testIdAttribute: 'data-qa' });

declare module 'vitest' {
  // Merging requires Vitest's exact type parameter list, including `T`.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface Matchers<R, T> {
    toMatchTastySnapshot(): R;
  }
}

expect.extend({
  toMatchTastySnapshot(received: ParentNode | Element | DocumentFragment) {
    if (!received || typeof received.querySelectorAll !== 'function') {
      return {
        pass: false,
        message: () =>
          'Expected a DOM node with querySelectorAll method (container from render)',
      };
    }

    try {
      const css = getCSSTextForNode(received);
      expect(css).toMatchSnapshot();

      return {
        pass: true,
        message: () => 'CSS snapshot matched',
      };
    } catch (error) {
      return {
        pass: false,
        message: () => `Failed to match CSS snapshot: ${error}`,
      };
    }
  },
});

const tastySerializer: Parameters<typeof expect.addSnapshotSerializer>[0] = {
  test(val: unknown): val is ParentNode {
    return !!(
      val &&
      typeof val === 'object' &&
      typeof (val as ParentNode).querySelectorAll === 'function'
    );
  },

  print(val: unknown, serialize: (v: unknown) => string): string {
    const node = val as ParentNode;
    const markup = serialize(node);
    const css = getCSSTextForNode(node);

    if (!css.trim()) {
      return markup;
    }

    return `${markup}\n\n/* Tasty styles */\n${css}`;
  },
};

expect.addSnapshotSerializer(tastySerializer);
