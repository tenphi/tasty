/**
 * A token that refers to one whose value depends on the element. The value has
 * to follow each element, whichever way the styles get to the page.
 */
import { render } from '@testing-library/react';

import { computeStylesWith } from '@tastyle/core/src/compute-styles';
import { configure, resetConfig } from '@tastyle/core/src/config';
import { destroy } from '@tastyle/core/src/injector';
import { createPropertyGraph } from '@tastyle/core/src/properties/infer-types';
import { createServerStyleCollector } from '@tastyle/core/src/ssr/collector';
import { formatPropertyTypes } from '@tastyle/core/src/ssr/format-property';
import type { ConfigTokens, Styles } from '@tastyle/core/src/styles/types';
import { hashString } from '@tastyle/core/src/utils/hash';
import { tasty } from '@tastyle/react';

import {
  configuredStyles,
  configureZero,
  resetZeroConfig,
} from './zero/config';
import {
  extractChunks,
  extractPropertiesFromStyles,
  extractSelectorCSS,
} from './zero/extractor';

// The extractor names classes with Node's `crypto`, which the browser lacks.
vi.mock('crypto', () => {
  const createHash = () => {
    let input = '';
    const hash = {
      update: (data: string) => {
        input += data;
        return hash;
      },
      digest: () => hashString(input),
    };
    return hash;
  };
  return { createHash, default: { createHash } };
});

const tokens: ConfigTokens = { '#text': 'light-dark(black, white)' };
const box: Styles = { '#label': '#text', color: '#label' };
const kid: Styles = { color: '#label', colorScheme: 'dark' };

/** Puts the CSS on the page, and gives the class of each styles object. */
const paths: Record<string, (all: Styles[]) => string[]> = {
  'on the server': (all) => {
    configure({ tokens });
    const collector = createServerStyleCollector();
    const classNames = all.map(
      (styles) =>
        computeStylesWith(styles, undefined, { getCollector: () => collector })
          .className,
    );
    addCSS(collector.getCSS());
    return classNames;
  },
  'with tastyStatic()': (all) => {
    const configured = configuredStyles(configureZero({ tokens }));
    const graph = createPropertyGraph(() => configured.graph);
    addCSS(
      ...configured.properties.values(),
      formatPropertyTypes(configured.types.values()),
      extractSelectorCSS(':root', tokens as Styles),
    );
    return all.map((styles) => {
      const chunks = extractChunks(styles);
      const properties = extractPropertiesFromStyles(styles, {
        configured,
        graph,
      });
      addCSS(...[...properties, ...chunks].map(({ css }) => css));
      return chunks.map(({ className }) => className).join(' ');
    });
  },
};

function addCSS(...css: string[]): void {
  const style = document.createElement('style');
  style.dataset.propertyReferences = '';
  style.textContent = css.join('\n');
  document.head.append(style);
}

const colorsOf = (container: Element) =>
  [...container.querySelectorAll('div')].map(
    (element) => getComputedStyle(element).color,
  );

const expected = ['rgb(0, 0, 0)', 'rgb(255, 255, 255)'];

beforeEach(() => {
  document.documentElement.style.colorScheme = 'light';
});

afterEach(() => {
  document
    .querySelectorAll('[data-property-references]')
    .forEach((style) => style.remove());
  document.documentElement.removeAttribute('style');
  destroy();
  resetConfig();
  resetZeroConfig();
});

it('follows each element in the browser', () => {
  configure({ tokens });
  const Box = tasty({ styles: box });
  const Kid = tasty({ styles: kid });

  const { container } = render(
    <Box>
      <Kid />
    </Box>,
  );

  expect(colorsOf(container)).toEqual(expected);
});

it.each(Object.entries(paths))('follows each element %s', (_, write) => {
  const [boxClass, kidClass] = write([box, kid]);

  const { container } = render(
    <div className={boxClass}>
      <div className={kidClass} />
    </div>,
  );

  expect(colorsOf(container.firstElementChild!.parentElement!)).toEqual(
    expected,
  );
});
