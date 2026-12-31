/** The cases that every framework package shares, on a server. */

import { createElement } from 'react';
import type { ElementType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { runWithCollector } from '@tastyle/core/ssr';

import { resetConfig } from '@tastyle/core/src/config';
import {
  checkComponentCase,
  componentCases,
  createCaseComponent,
} from '@tastyle/core/src/test/component-cases';
import { tasty } from './tasty';

afterEach(resetConfig);

for (const testCase of componentCases) {
  it(testCase.name, () =>
    checkComponentCase(testCase, (input, collector) => {
      const Case = createCaseComponent<ElementType>(tasty, input);
      return runWithCollector(collector, () =>
        renderToStaticMarkup(createElement(Case, input.props)),
      );
    }),
  );
}
