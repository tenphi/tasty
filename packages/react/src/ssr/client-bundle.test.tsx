import { render } from '@testing-library/react';

import { tasty } from '../tasty';

import * as ssr from '@tastyle/core/ssr';

/**
 * A browser bundle stubs `node:async_hooks`, which `@tastyle/core/ssr` imports
 * for `runWithCollector()`. Vite does here what an app's bundler does, so this
 * suite is that bundle: importing the entry for `hydrateTastyClasses()` must
 * not break rendering.
 */
describe('@tastyle/core/ssr in a browser bundle', () => {
  it('renders tasty() components after the entry is imported', () => {
    const Box = tasty({ styles: { color: '#purple' } });

    expect(() => render(<Box data-qa="box" />)).not.toThrow();
    expect(ssr.getSSRCollector()).toBeNull();
  });
});
