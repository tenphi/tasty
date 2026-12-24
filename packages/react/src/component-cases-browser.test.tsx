/** The cases that every framework package shares, on a page. */

import { render } from '@testing-library/react';
import type { ElementType } from 'react';

import { resetConfig } from '@tastyle/core/src/config';
import { destroy } from '@tastyle/core/src/injector';
import {
  checkComponentCase,
  componentCases,
  createCaseComponent,
} from '@tastyle/core/src/test/component-cases';
import { tasty } from './tasty';

afterEach(() => {
  destroy();
  resetConfig();
});

for (const testCase of componentCases) {
  it(testCase.name, () =>
    checkComponentCase(testCase, (input) => {
      const Case = createCaseComponent<ElementType>(tasty, input);
      const { props, before = props } = input;
      const { container, rerender } = render(<Case {...before} />);
      // The second render takes the class names that the component kept.
      rerender(<Case {...props} />);
      return container.innerHTML;
    }),
  );
}
