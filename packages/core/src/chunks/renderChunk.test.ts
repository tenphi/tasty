import type { Styles } from '../styles/types';

import { categorizeStyleKeys } from './definitions';
import { renderStylesForChunk } from './renderChunk';

describe('renderStylesForChunk()', () => {
  it('gives no rule for a `$` next to sub-elements', () => {
    // Only a sub-element has a `$`.
    const styles: Styles = {
      $: '>',
      '@big': 'size=big',
      fill: 'red',
      Title: { fill: { '@big': 'blue' } },
    };

    expect(
      [...categorizeStyleKeys(styles)].flatMap(([chunk, keys]) =>
        renderStylesForChunk(styles, chunk, keys).rules.map(
          ({ selector, declarations }) => `${selector} { ${declarations} }`,
        ),
      ),
    ).toEqual([
      ' { background-color: red; }',
      ':where([data-size="big"]) [data-element="Title"] { background-color: blue; }',
    ]);
  });
});
