import { cloneElement, createElement, lazy, Suspense, useState } from 'react';
import type {
  ComponentType,
  ElementType,
  ReactElement,
  ReactNode,
} from 'react';
import { act, render } from '@testing-library/react';
import { hydrateRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';

import { computeStyles, configure, resetConfig } from '@tastyle/core';
import { destroy, getCSSText } from '@tastyle/core/src/injector';
import type { KeyframesSteps } from '@tastyle/core/src/injector/types';
import {
  createRSCCache,
  rscAtRules,
  rscHashedKeyframes,
} from '@tastyle/core/src/rsc-cache';

import { createStyledElement } from './inline-styles';

/**
 * What React makes of an element of a Server Component. In a browser `tasty()`
 * writes to the page itself, so these elements are made without it.
 */
const createRequest = () => {
  const page = { css: '.inline-page { order: 7; }' };
  const flex = { href: 'tinline', css: '.tinline.tinline { display: flex; }' };
  const wide = { href: 'tinwide', css: '.tinwide.tinwide { width: 90px; }' };
  return { page, flex, wide };
};

function Tile({ id }: { id: string }) {
  const { page, flex } = createRequest();
  return createStyledElement('div', { id, className: 'tinline inline-page' }, [
    page,
    flex,
  ]);
}

const byId = (id: string) => document.getElementById(id) as HTMLElement;
const styleOf = (id: string) => getComputedStyle(byId(id));

const tags = () =>
  [...document.querySelectorAll('style')].filter((style) =>
    style.textContent?.includes('inline'),
  );

describe('createStyledElement', () => {
  it('keeps the styles that a Suspense fallback had first', async () => {
    let arrive!: (content: { default: ComponentType }) => void;
    const Content = lazy(
      () =>
        new Promise<{ default: ComponentType }>((resolve) => {
          arrive = resolve;
        }),
    );

    render(
      <Suspense fallback={<Tile id="wait" />}>
        <Content />
      </Suspense>,
    );
    expect(styleOf('wait').display).toBe('flex');

    // Content that needs the class without a tag of its own.
    await act(async () =>
      arrive({ default: () => <div id="content" className="tinline" /> }),
    );
    expect(document.getElementById('wait')).toBeNull();
    expect(styleOf('content').display).toBe('flex');
  });

  it('keeps them with a nonce too', () => {
    configure({ nonce: 'abc' });
    const css = '.tinonce.tinonce { display: grid; }';
    const props = { id: 'nonce', className: 'tinonce' };
    const { rerender } = render(
      createStyledElement('p', props, [{ href: 'tinonce', css }]),
    );
    rerender(<div {...props} />);
    resetConfig();

    expect(styleOf('nonce').display).toBe('grid');
    expect(
      [...document.querySelectorAll('style')]
        .filter((style) => style.textContent === css)
        .map((style) => style.nonce),
    ).toEqual(['abc']);
  });

  it('hydrates in an <svg> with a nonce, where React moves no tags', async () => {
    configure({ nonce: 'abc' });
    const onRecoverableError = vi.fn();
    const container = document.body.appendChild(document.createElement('div'));
    // `TastyRegistry` writes the styles outside of the element.
    container.innerHTML =
      '<svg><path id="svg-nonce" class="tisvg"></path></svg>';
    const root = await act(async () =>
      hydrateRoot(
        container,
        <svg>
          {createStyledElement(
            'path',
            { id: 'svg-nonce', className: 'tisvg' },
            [{ href: 'tisvg', css: '.tisvg.tisvg { order: 7; }' }],
          )}
        </svg>,
        { onRecoverableError },
      ),
    );
    resetConfig();

    expect(styleOf('svg-nonce').order).toBe('7');
    expect(onRecoverableError).not.toHaveBeenCalled();
    act(() => root.unmount());
    container.remove();
  });

  it('has one tag of a class for the page, and global rules only while their element is there', () => {
    const { rerender } = render(
      <>
        <Tile id="one" />
        <Tile id="two" />
      </>,
    );
    expect(styleOf('two').display).toBe('flex');
    expect(styleOf('two').order).toBe('7');
    expect(
      tags().filter((tag) => tag.parentNode === document.head),
    ).toHaveLength(1);

    rerender(<div id="next" className="tinline inline-page" />);
    expect(styleOf('next').display).toBe('flex');
    expect(styleOf('next').order).toBe('0');
  });

  it.each(['form', 'input'])(
    'keeps the state of a <%s> when another element has its styles first',
    (type) => {
      /** One response of the server. `above` is what an element above renders. */
      const respond = (above: ('page' | 'flex' | 'wide')[]) => {
        const request = createRequest();
        const field = <input id="field" />;
        return (
          <>
            {createStyledElement(
              'div',
              {},
              above.map((name) => request[name]),
            )}
            {createStyledElement(
              type,
              type === 'form' ? { children: field } : { id: 'field' },
              [
                // The next element renders what a style function wrote.
                ...(above.includes('page') ? [] : [request.page]),
                request.flex,
                request.wide,
              ],
            )}
          </>
        );
      };

      const { rerender } = render(respond([]));
      const field = byId('field') as HTMLInputElement;
      field.value = 'hello';
      field.focus();

      for (const above of [
        ['flex'],
        ['page', 'flex', 'wide'],
        ['page'],
        [],
      ] as const) {
        rerender(respond([...above]));
        expect(byId('field')).toBe(field);
        expect(document.activeElement).toBe(field);
      }
      expect(field.value).toBe('hello');
    },
  );

  /**
   * `render` props of component libraries: the element's own props win over the
   * ones that the library adds, `children` too.
   */
  function Trigger({
    render: element,
    ...props
  }: {
    render: ReactElement<object>;
    children?: ReactNode;
  }) {
    const [tag, setTag] = useState('');
    const ref = (node: HTMLElement | null) => setTag(node?.tagName ?? '');
    return cloneElement(element, { id: tag, ref, ...props, ...element.props });
  }

  it.each(['button', 'input'])(
    'gives a client component one <%s> to clone',
    (type) => {
      const { page, wide } = createRequest();
      const element = createStyledElement(
        type,
        { className: 'tinwide inline-page' },
        [page, wide],
      );
      const children = type === 'button' ? 'Open' : undefined;

      render(<Trigger render={element}>{children}</Trigger>);

      // The ref got the element, not a wrapper.
      const id = type.toUpperCase();
      expect(byId(id).innerText).toBe(children ?? '');
      expect(styleOf(id).width).toBe('90px');
      expect(styleOf(id).order).toBe('7');
    },
  );

  it('gives a client component the children that the author wrote', () => {
    const { page, flex } = createRequest();
    const element = createStyledElement(
      'button',
      { id: 'text', className: 'tinline inline-page', children: 'Save' },
      [page, flex],
    ) as ReactElement<{ children: string }>;
    expect(element.props.children).toBe('Save');

    render(cloneElement(element, undefined, 'Saved'));
    expect(byId('text').innerText).toBe('Saved');
    expect(styleOf('text').display).toBe('flex');
    expect(styleOf('text').order).toBe('7');
  });

  it.each([
    ['div', {}],
    ['button', { children: 'Save' }],
    ['ul', { children: [<li key="1">One</li>, <li key="2">Two</li>] }],
    ['input', { defaultValue: 'One' }],
    ['textarea', { defaultValue: 'One' }],
    ['pre', { children: '\n  code' }],
    ['svg', { children: <path d="M0 0" /> }],
    ['div', { dangerouslySetInnerHTML: { __html: '<b>Raw</b>' } }],
    [({ children }) => <p>{typeof children}</p>, { children: 'One' }],
  ] as [ElementType, object][])(
    'changes nothing in the HTML of an element: %s %o',
    (type, props) => {
      const { flex } = createRequest();
      const html = renderToStaticMarkup(
        createStyledElement(type, props, [flex]),
      );
      const tag = `<style data-precedence="tasty" data-href="tinline">${flex.css}</style>`;

      expect(html).toBe(tag + renderToStaticMarkup(createElement(type, props)));
    },
  );
});

describe('the at-rules of Server Components', () => {
  const steps: KeyframesSteps = { to: { opacity: 0 } };
  const styles = {
    '@property': {
      '$inline-turn': { syntax: '<angle>', initialValue: '0deg' },
    },
    '@font-face': { Inline: { src: 'local("Arial")' } },
    '@counter-style': { inline: { system: 'cyclic', symbols: '"-"' } },
    '@function': { $$inline: { args: ['$value'], result: '(2 * $value)' } },
    '@keyframes': { inline: steps },
    animation: 'inline 1s',
  };

  /** A page with their HTML, which then renders the same in the browser. */
  function hydrate(): string {
    computeStyles(styles);
    const [, name] = /@keyframes (\S+)/.exec(getCSSText())!;
    destroy();

    const cache = createRSCCache();
    const page = document.createElement('div');
    page.innerHTML = renderToStaticMarkup(
      createStyledElement('p', {}, [
        ...rscAtRules(cache, styles),
        rscHashedKeyframes(cache, name, steps),
      ]),
    );
    document.body.append(page);
    computeStyles(styles);
    page.remove();
    return getCSSText();
  }

  const AT_RULES =
    /@(?:property --inline-turn|font-face|counter-style|function|keyframes)/g;

  afterEach(() => {
    destroy();
    resetConfig();
  });

  it('are written again only under a name that is no hash', () => {
    // Another rule can have such a name, and come later on the page.
    expect(hydrate().match(AT_RULES)).toEqual([
      '@property --inline-turn',
      '@font-face',
      '@counter-style',
      '@function',
    ]);
  });
});
