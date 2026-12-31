import { computeStylesWith } from '../compute-styles';
import { configure, resetConfig } from '../config';

import { createServerStyleCollector } from './collector';

const styles = { padding: { _: '1step', '@on': '2step' } };

function getCSS(): string {
  const collector = createServerStyleCollector();
  computeStylesWith(styles, undefined, { getCollector: () => collector });
  return collector.getCSS();
}

describe('configure() on a server that rendered before', () => {
  afterEach(() => {
    resetConfig();
  });

  // A dev server does this after an edit of the config.
  it('changes the CSS of styles that were there before', () => {
    configure({ units: { step: '7px' }, states: { '@on': '[data-on]' } });
    expect(getCSS()).toContain(':where([data-on]) { padding: 14px; }');

    configure({ units: { step: '9px' } });
    expect(getCSS()).toContain(':where([data-on]) { padding: 18px; }');

    configure({ states: { '@on': '[data-open]' } });
    expect(getCSS()).toContain(':where([data-open]) { padding: 18px; }');
  });
});
