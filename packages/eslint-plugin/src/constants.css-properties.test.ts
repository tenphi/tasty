import { all } from 'known-css-properties';
import webref from '@webref/css';

import {
  CONTAINER_FEATURES,
  EMERGING_CSS_PROPERTIES,
  KNOWN_CSS_PROPERTIES,
  MEDIA_FEATURES,
} from './constants.js';

/**
 * The sync guard for the CSS property list.
 *
 * `known-property` is the only thing standing between a style key and a report, and
 * tasty renders every camelCase key straight through to CSS — so a property missing
 * from the list is a false positive on valid CSS, and the list only stays right if
 * it is derived from data. This re-derives it from `known-css-properties`, minus
 * the at-rule descriptors `@webref/css` lists, and fails on drift. Regenerate with `pnpm generate:css-properties`, do not edit by hand.
 */

const kebabToCamel = (name: string) =>
  name.replace(/-([a-z])/g, (_, char: string) => char.toUpperCase());

const { atrules, properties } = await webref.listAll();
const specProperties = new Set(properties.map(({ name }) => name));
const descriptorsOnly = new Set(
  atrules
    .flatMap(({ descriptors = [] }) => descriptors.map(({ name }) => name))
    .filter((name) => !specProperties.has(name)),
);

const dataset = all.filter(
  (name) => !name.startsWith('-') && !descriptorsOnly.has(name),
);
const datasetCamel = new Set(dataset.map(kebabToCamel));
const EMERGING = new Set(EMERGING_CSS_PROPERTIES);

describe('KNOWN_CSS_PROPERTIES', () => {
  it('covers every non-prefixed property in the dataset', () => {
    const missing = [...datasetCamel].filter(
      (name) => !KNOWN_CSS_PROPERTIES.has(name),
    );

    expect(missing).toEqual([]);
  });

  it('prunes emerging properties the dataset now covers', () => {
    // Entries only earn their place while the dataset lacks them. Once it catches
    // up, the generated list carries them and the hand-maintained copy is drift
    // waiting to happen — so it has to go.
    const stale = [...KNOWN_CSS_PROPERTIES].filter(
      (name) => !datasetCamel.has(name) && !EMERGING.has(name),
    );

    expect(stale).toEqual([]);
  });

  it('holds no vendor-prefixed spellings', () => {
    // `known-property` exempts keys starting with `-`, and tasty emits a vendor
    // declaration from the literal kebab-case key — never from `webkitMask`.
    const prefixed = [...KNOWN_CSS_PROPERTIES].filter((name) =>
      /^(webkit|moz|ms|o)[A-Z]/.test(name),
    );

    expect(prefixed).toEqual([]);
  });

  it('accepts the modern properties the hand-maintained list used to reject', () => {
    // Each of these was reported as an unknown property while the list was
    // maintained by hand, on code tasty renders correctly.
    for (const property of [
      'mask',
      'maskSize',
      'anchorName',
      'positionArea',
      'fieldSizing',
      'viewTransitionName',
      'textBox',
      'textWrapStyle',
      'cornerShape',
      'interestDelay',
      'ruleInset',
      'timelineTrigger',
      'readingFlow',
      'itemFlow',
    ]) {
      expect(KNOWN_CSS_PROPERTIES.has(property)).toBe(true);
    }
  });

  it('leaves out at-rule descriptors that are not properties', () => {
    // A style rule cannot declare these, so tasty would render a declaration the
    // browser drops; as JSX props they are a component's own (`prefix="$"`).
    for (const descriptor of [
      'prefix',
      'suffix',
      'src',
      'syntax',
      'symbols',
      'inherits',
      'unicodeRange',
      'fontDisplay',
      'orientation',
    ]) {
      expect(KNOWN_CSS_PROPERTIES.has(descriptor)).toBe(false);
    }
    // Names that are also properties stay.
    for (const property of [
      'fontWeight',
      'fontStyle',
      'fontFeatureSettings',
      'speakAs',
      'page',
    ]) {
      expect(KNOWN_CSS_PROPERTIES.has(property)).toBe(true);
    }
  });

  it('still rejects misspellings', () => {
    for (const typo of ['colour', 'boarder', 'paddng', 'bakcground']) {
      expect(KNOWN_CSS_PROPERTIES.has(typo)).toBe(false);
    }
  });
});

describe('the features of queries', () => {
  /** The features of an at-rule that can be compared, and the others. */
  const featuresOf = (atRule: string) => {
    const features = atrules
      .find(({ name }) => name === atRule)!
      .descriptors!.filter(({ name }) => !name.startsWith('-'));
    const namesOf = (type: string) =>
      features
        .filter((feature) => feature.type === type)
        .map(({ name }) => name)
        .sort();
    return { sizes: namesOf('range'), words: namesOf('discrete') };
  };

  it('knows each media feature', () => {
    const { sizes, words } = featuresOf('@media');
    expect([...MEDIA_FEATURES.sizes].sort()).toEqual(sizes);
    // `device-posture` is on MDN only.
    expect([...MEDIA_FEATURES.words].sort()).toEqual(
      [...words, 'device-posture'].sort(),
    );
  });

  it('knows each size feature of a container', () => {
    const { sizes, words } = featuresOf('@container');
    expect([...CONTAINER_FEATURES.sizes].sort()).toEqual(sizes);
    // The others belong in a function: `scroll-state(stuck: top)`.
    expect(words).toEqual(
      expect.arrayContaining([...CONTAINER_FEATURES.words]),
    );
  });
});
