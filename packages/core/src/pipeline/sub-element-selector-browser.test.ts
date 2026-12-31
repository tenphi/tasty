import { renderStyles } from './index';

const PAGE = `
  <div class="t x" data-x>
    <h1 class="active" role="none">
      <a class="active x" role="link"><span></span></a>
      <a class="x"></a>
    </h1>
    <p class="active x"><a></a></p>
    <div class="t"><h1><i role="none"></i></h1></div>
  </div>
  <h1 class="active t"></h1>
  <p class="x"></p>`;

const PSEUDO_ELEMENTS = [null, '::before', '::after'];

describe('the selector `$` in a browser', () => {
  let host: HTMLElement;
  let style: HTMLStyleElement;

  beforeEach(() => {
    host = document.createElement('div');
    host.innerHTML = PAGE;
    style = document.createElement('style');
    document.body.append(host);
    document.head.append(style);
  });

  afterEach(() => {
    host.remove();
    style.remove();
  });

  /** What this CSS applies to: elements by their index, and their pseudos. */
  function targetsOf(css: string): string[] {
    style.textContent = `.t *, .t, h1, p { order: 1 }
      :is(.t *, .t)::before, :is(.t *, .t)::after { content: ''; order: 1 }
      ${css}`;
    return [...host.querySelectorAll('*')].flatMap((element, index) =>
      PSEUDO_ELEMENTS.filter(
        (pseudo) => getComputedStyle(element, pseudo).order === '7',
      ).map((pseudo) => `${index}${pseudo ?? ''}`),
    );
  }

  // Every space here changes what the selector is about.
  it.each([
    'h1.active',
    'h1 .active',
    '> h1 .active',
    '> .active.x',
    '> .active .x',
    'h1[role]',
    'h1 [role]',
    'h1::before',
    'h1 ::before',
    'h1 :first-child',
    'h1:first-child',
    'a:not(.active) , h1 > .active',
    '& h1',
    '& .x',
    '&.x',
    '&[data-x] h1',
    '& [role]',
    '& > h1',
    '&::before',
    '& ::before',
    '&:first-child > h1, & h1::after',
    '*::before',
  ])('gives %j the meaning it has in nested CSS', ($) => {
    const nested = targetsOf(`.t { ${$} { order: 7 !important } }`);
    const rules = renderStyles({ Cell: { $, order: '7 !important' } }, '.t');
    const written = targetsOf(
      rules.map((rule) => `${rule.selector} { ${rule.declarations} }`).join(''),
    );

    expect(nested).not.toEqual([]);
    expect(written).toEqual(nested);
  });
});
