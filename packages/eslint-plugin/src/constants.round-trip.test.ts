import { readFileSync } from 'node:fs';

import * as tasty from '@tastyle/react';
import { renderStyles } from '@tastyle/react';
import type { Styles } from '@tastyle/react';

import { categorizeStyleKeys } from '../../core/src/chunks/definitions.js';
import { DEFAULT_PROPERTIES } from '../../core/src/properties/defaults.js';
import { predefine } from '../../core/src/styles/predefined.js';
import { CUSTOM_UNITS, DIRECTIONS } from '../../core/src/utils/styles.js';
import {
  BASE_STYLES,
  BOOLEAN_TRUE_PROPERTIES,
  BUILT_IN_COLOR_TOKENS,
  BUILT_IN_CUSTOM_PROPERTIES,
  BUILT_IN_UNITS,
  COLOR_BEARING_PROPERTIES,
  DEFAULT_IMPORT_SOURCES,
  DIMENSION_STYLES,
  DIRECTIONAL_MODIFIERS,
  KNOWN_CSS_PROPERTIES,
  KNOWN_TASTY_PROPERTIES,
  POSITION_STYLES,
  PRESET_MODIFIERS,
  PROPERTIES_WITHOUT_COLOR_TOKEN_EXPANSION,
  RADIUS_SHAPES,
  SEMANTIC_TRANSITIONS,
  SHORTHAND_MAPPING,
  SPECIAL_STYLE_KEYS,
  TRANSITION_SEMANTIC_MAPPING,
} from './constants.js';
import { TASTY_FUNCTION_NAMES } from './context.js';
import { importsFrom } from '../harness/dev.harnesspm/scripts/lint.mjs';

/**
 * The sync guard for the expansion exceptions.
 *
 * `prefer-custom-property-syntax` suppresses a rewrite when the property does not
 * expand the token form it would produce. That list is an exception to tasty's
 * general behaviour, so it can only be right if it is derived from tasty itself —
 * a hand-maintained copy drifts the moment a style handler changes, and the
 * failure mode is an autofix that deletes a declaration with no error.
 *
 * If it fails, paste the printed set into `constants.ts` — do not edit it by hand.
 */

const ALL_PROPERTIES = [
  ...new Set([...KNOWN_TASTY_PROPERTIES, ...KNOWN_CSS_PROPERTIES]),
].sort();

/** Render a single declaration, or null when the property throws or emits nothing. */
function render(property: string, value: string): string | null {
  try {
    const out = renderStyles({ [property]: value })
      .rules.map((rule) => rule.declarations)
      .join('');

    return out || null;
  } catch {
    return null;
  }
}

/**
 * A property "swallows" a token when the rendered CSS still contains the literal
 * `$name` / `#name`, meaning tasty passed it through instead of expanding it. That
 * is an invalid declaration, so any rewrite producing that form is unsafe.
 */
function propertiesSwallowing(token: string): string[] {
  return ALL_PROPERTIES.filter((property) => {
    const out = render(property, token);

    return out !== null && out.includes(token);
  });
}

describe('token expansion exceptions', () => {
  it('finds no property that swallows a $name custom property', () => {
    // The rule writes `$name` for every property, so each has to expand it.
    expect(propertiesSwallowing('$test-token')).toEqual([]);
  });

  it('matches the properties that swallow a #name color token', () => {
    expect(propertiesSwallowing('#test-token')).toEqual(
      [...PROPERTIES_WITHOUT_COLOR_TOKEN_EXPANSION].sort(),
    );
  });

  it('confirms tasty substitutes $name in pass-through values', () => {
    // Each of these is a rewrite that --fix makes in real code.
    expect(render('fontFamily', '$font-sans')).toBe(
      'font-family: var(--font-sans);',
    );
    expect(render('fill', '$purple-color-rgb')).toBe(
      'background-color: var(--purple-color-rgb);',
    );
    expect(render('color', '$cui-text-color-secondary')).toContain(
      'color: var(--cui-text-color-secondary);',
    );
  });

  it('still passes a #name colour token through a dimension property', () => {
    // This is the rewrite that the list suppresses.
    expect(render('fontSize', '#test-token')).toBe('font-size: #test-token;');
  });
});

/**
 * The sync guard for `prefer-shorthand-property`'s auto-fixable renames.
 *
 * `safeFix` claims a rename is a pure key edit — that the native property and the
 * Tasty one emit the same CSS for the same value, so `eslint --fix` can apply it
 * unattended. That claim is about the *runtime*, not about this repo, so it can
 * only be checked against the runtime. A handler that starts adding a default
 * (the way `blockBorder` fills in style and colour, which is exactly why
 * `borderBlock` is not auto-fixable) would otherwise turn a green test suite into
 * an autofix that changes what the browser renders.
 */
const DIMENSION_VALUES = ['1x', '1x 2x', '0', 'auto', '10px', '50%', 'inherit'];

/**
 * Colours are checked only against a rename whose target actually takes one.
 *
 * Feeding `#purple` to a spacing property is not a shared no-op: the enhanced
 * axis handlers bucket colours separately from values, so `blockPadding:
 * '#purple'` finds no value and falls back to `0` while the native
 * `padding-block` passes the colour straight through. Both are garbage in, but
 * not the *same* garbage — and asserting on that would be testing the parser's
 * bucketing, not whether the rename is safe.
 */
const COLOR_VALUES = ['#purple', 'red'];

/** `fill` is a color and nothing else: `'1x'` is garbage in it. */
const FILL_VALUES = [...COLOR_VALUES, '$my-color', 'inherit'];

describe('auto-fixable shorthand renames', () => {
  const safeFixRenames = Object.entries(SHORTHAND_MAPPING).filter(
    ([, mapping]) => mapping.safeFix,
  );

  it('has renames to check', () => {
    // Guards against the filter silently matching nothing.
    expect(safeFixRenames.length).toBeGreaterThan(10);
  });

  it.each(safeFixRenames)('%s emits identical CSS', (native, mapping) => {
    const values =
      mapping.property === 'fill'
        ? FILL_VALUES
        : COLOR_BEARING_PROPERTIES.has(mapping.property)
          ? [...DIMENSION_VALUES, ...COLOR_VALUES]
          : DIMENSION_VALUES;

    for (const value of values) {
      expect(render(mapping.property, value), `${native}: '${value}'`).toBe(
        render(native, value),
      );
    }
  });

  it('change nothing next to another style, but for `background`', () => {
    const css = (styles: Styles) =>
      renderStyles(styles)
        .rules.flatMap(({ selector, declarations }) =>
          declarations.split(';').map((declaration) => selector + declaration),
        )
        .sort();
    const changed = safeFixRenames.flatMap(([native, { property }]) => {
      const value = COLOR_BEARING_PROPERTIES.has(property) ? '#a' : '2x';
      return ALL_PROPERTIES.filter(
        (other) =>
          other !== native &&
          other !== property &&
          `${css({ [other]: '1x', [native]: value })}` !==
            `${css({ [other]: '1x', [property]: value })}`,
      ).map((other) => `${native} next to ${other}`);
    });
    // The rule has no fix there.
    expect(changed).toEqual(['backgroundColor next to background']);
  });
});

/**
 * The sync guard for the property list itself.
 *
 * Tasty exports its public style lists (`CONTAINER_STYLES`, `FLOW_STYLES`, …),
 * which is the documented user-facing surface. Every name in them has to be in
 * `KNOWN_TASTY_PROPERTIES`, or `known-property` reports valid code, as it did
 * for `place`, which has no CSS property of the same name to fall back on. A
 * name that is CSS too, such as `padding`, has to be there for
 * `no-protected-restyle`, which reads this list only.
 *
 * Deliberately reads the exported lists rather than the `STYLE_TO_CHUNK`
 * registry. That registry also carries chunk-routing entries with no user-facing
 * handler — `boldFontWeight` renders `bold-font-weight: 700`, the same dead
 * passthrough any unknown camelCase key gets — and adding those would suppress a
 * correct report.
 */
const PUBLIC_STYLE_LISTS = [
  'BASE_STYLES',
  'COLOR_STYLES',
  'TEXT_STYLES',
  'DIMENSION_STYLES',
  'POSITION_STYLES',
  'BLOCK_STYLES',
  'BLOCK_INNER_STYLES',
  'BLOCK_OUTER_STYLES',
  'FLOW_STYLES',
  'CONTAINER_STYLES',
  'INNER_STYLES',
  'OUTER_STYLES',
] as const;

describe('tasty public style lists', () => {
  const exported = tasty as unknown as Record<string, unknown>;

  it.each(PUBLIC_STYLE_LISTS)('%s is still exported as an array', (name) => {
    // A renamed or withdrawn list would otherwise make the check below vacuous.
    expect(Array.isArray(exported[name]), name).toBe(true);
  });

  it('recognises every style in them', () => {
    const names = new Set<string>();
    for (const list of PUBLIC_STYLE_LISTS) {
      for (const name of exported[list] as string[]) names.add(name);
    }

    const unrecognised = [...names]
      .filter((name) => !KNOWN_TASTY_PROPERTIES.has(name))
      .sort();

    expect(unrecognised).toEqual([]);
  });

  it('matches the base style props every tasty() element takes', () => {
    expect(BASE_STYLES).toEqual(exported.BASE_STYLES);
  });

  it('matches the copies that allowedStyleProps groups expand to', () => {
    expect(POSITION_STYLES).toEqual(exported.POSITION_STYLES);
    expect(DIMENSION_STYLES).toEqual(exported.DIMENSION_STYLES);
  });
});

/**
 * The lists of `constants.ts` against the lists that Tasty's engine reads. They
 * are written by hand, so each has to hold every name the engine takes, and no
 * name of Tasty's own that the engine does not.
 */
describe('the names the engine takes', () => {
  const taken = Object.keys(predefine());

  it('every style of a built-in handler is known', () => {
    // Guards against a map that is empty until something fills it.
    expect(taken.length).toBeGreaterThan(80);
    expect(
      taken.filter(
        (name) =>
          !KNOWN_TASTY_PROPERTIES.has(name) && !KNOWN_CSS_PROPERTIES.has(name),
      ),
    ).toEqual([]);
  });

  it('every style that is not CSS has a built-in handler', () => {
    const handled = new Set([
      ...taken,
      // Replaced with the styles of the recipe before any handler runs.
      'recipe',
    ]);
    expect(
      [...KNOWN_TASTY_PROPERTIES].filter(
        (name) => !KNOWN_CSS_PROPERTIES.has(name) && !handled.has(name),
      ),
    ).toEqual([]);
  });

  it('the built-in units are the same', () => {
    expect([...BUILT_IN_UNITS].sort()).toEqual(
      Object.keys(CUSTOM_UNITS).sort(),
    );
  });

  it('the built-in custom properties are the same', () => {
    expect([...BUILT_IN_CUSTOM_PROPERTIES].sort()).toEqual(
      [
        ...Object.keys(DEFAULT_PROPERTIES).filter((name) =>
          name.startsWith('$'),
        ),
        // Registered as `#current`, a name that styles read as the keyword.
        '$current-color',
      ].sort(),
    );
  });

  it('the built-in color tokens are the same', () => {
    expect([...BUILT_IN_COLOR_TOKENS].sort()).toEqual(
      [
        ...Object.keys(DEFAULT_PROPERTIES).filter((name) =>
          name.startsWith('#'),
        ),
        // A name for `transparent`, replaced before the CSS is written.
        '#clear',
      ].sort(),
    );
    expect(render('fill', '#clear')).toBe('background-color: transparent;');
  });

  it('the special keys are the same', () => {
    // Read from the code of the function that keeps them out of the styles: a
    // list next to it would slow down a path that runs on every render.
    const special = [
      ...categorizeStyleKeys.toString().matchAll(/['"](@[^'"]+)['"]/g),
    ].map(([, key]) => key);
    expect(special.sort()).toEqual([...SPECIAL_STYLE_KEYS].sort());
    for (const key of special) {
      expect(categorizeStyleKeys({ [key]: {} }).size, key).toBe(0);
    }
  });
});

/**
 * The words that one style takes. They stand in the code of its handler and in
 * no list that Tasty exports, so the names are read from the source, and what
 * they do is rendered.
 */
describe('the words the style handlers take', () => {
  const source = (name: string) =>
    readFileSync(
      new URL(`../../core/src/styles/${name}.ts`, import.meta.url),
      'utf8',
    );
  const words = (code: string, pattern: RegExp) =>
    [...new Set([...code.matchAll(pattern)].map(([, word]) => word))].sort();

  it('the preset modifiers are the same', () => {
    expect([...PRESET_MODIFIERS].sort()).toEqual(
      words(source('preset'), /mods\.includes\('([\w-]+)'\)/g),
    );
  });

  it('the radius shapes are the same', () => {
    expect(
      // Every box style takes `longhand`: it is no shape.
      [...RADIUS_SHAPES, 'longhand'].sort(),
    ).toEqual(words(source('radius'), /mods\.includes\('([\w-]+)'\)/g));
  });

  it('the names of transitions are the same', () => {
    const [, map] = source('transition').split(/const MAP\b.*|\n};/);
    expect(
      // An alias of the CSS name, and not a group of properties.
      [...SEMANTIC_TRANSITIONS].filter((name) => name !== 'zIndex').sort(),
    ).toEqual(words(map, /^ {2}(\w+): \[/gm));
    expect(render('transition', 'zIndex')).toMatch(/^transition: z-index /);
  });

  it.each(Object.entries(TRANSITION_SEMANTIC_MAPPING))(
    'a transition of %s is part of %s',
    (key, name) => {
      const property = key.replace(
        /[A-Z]/g,
        (char) => `-${char.toLowerCase()}`,
      );
      // A longhand such as `border-color` is part of its shorthand, `border`.
      const shorthand = property.replace(/-(color|width|style)$/, '');
      const transitioned = words(
        render('transition', name) ?? '',
        /(?:: |, )([a-z-]+) var/g,
      );
      expect(
        transitioned.includes(property) || transitioned.includes(shorthand),
      ).toBe(true);
    },
  );

  it('the direction modifiers are the same', () => {
    const list = (code: string, name: string) =>
      words(
        code.match(new RegExp(`${name}\\W+\\[(.*?)\\]`, 's'))![1],
        /'([\w-]+)'/g,
      );
    // `dock` spans the edge that another modifier names.
    const spans = list(source('inset'), 'spanModifiers');
    const directions = [
      ...DIRECTIONS,
      ...list(source('radius'), 'CORNERS'),
      ...list(source('logical'), 'LOGICAL_DIRECTIONS'),
      ...spans,
    ];
    // `preset` and `font` take any word for a name.
    const styles = [...KNOWN_TASTY_PROPERTIES].filter(
      (name) => name !== 'preset' && name !== 'font',
    );

    for (const style of styles) {
      const accepted = directions.filter((direction) => {
        const rest = spans.includes(direction) ? '1x top' : '1x';
        const css = render(style, `${rest} ${direction}`);
        // A style that takes no such word ignores it, or writes it as it is.
        return (
          css !== render(style, rest) &&
          !css?.split(/[\s:;]+/).includes(direction)
        );
      });
      expect(accepted.sort(), style).toEqual(
        [...(DIRECTIONAL_MODIFIERS[style] ?? [])].sort(),
      );
    }
  });
});

/**
 * A file is checked when it imports from an entry that takes styles, so no such
 * entry may be missing. The snapshot lists what every entry exports.
 */
describe('the entries the engine is imported from', () => {
  const entries = readFileSync(
    new URL('../../../tests/__snapshots__/public-api.md', import.meta.url),
    'utf8',
  )
    .split(/^## /m)
    .slice(1)
    .map((section) => {
      const [name, ...lines] = section.split('\n');
      return {
        name: name.trim(),
        takesStyles: lines.some((line) => {
          const [kind, exported] = line.split(/\s+/);
          return kind === 'value' && TASTY_FUNCTION_NAMES.has(exported);
        }),
      };
    })
    // For Tasty's own packages.
    .filter(({ name }) => !name.includes('/internal/'));

  it('are the import sources of the rules', () => {
    const names = entries.filter((e) => e.takesStyles).map((e) => e.name);
    expect(names.sort()).toEqual([...DEFAULT_IMPORT_SOURCES].sort());
  });

  it.each(DEFAULT_IMPORT_SOURCES)('%s is found by the harness', (name) => {
    expect(importsFrom(`import { mergeStyles } from '${name}';`)).toBe(true);
  });
});

/**
 * The sync guard for `BOOLEAN_TRUE_PROPERTIES`.
 *
 * `true` means "use the design-system default", which only works if the handler
 * actually resolves it. When one does not, the boolean reaches CSS verbatim —
 * `background-color: true` — and the browser drops the declaration, so the style
 * silently disappears. That is indistinguishable from a typo at lint time, which
 * is why the list has to be checked against the runtime rather than the docs.
 */
function swallowsTrue(property: string): boolean {
  return /(^|[^-\w])true([^-\w]|$)/.test(render(property, true as never) ?? '');
}

describe('`true` support', () => {
  it('is real for every property the plugin accepts it on', () => {
    expect([...BOOLEAN_TRUE_PROPERTIES].filter(swallowsTrue).sort()).toEqual(
      [],
    );
  });

  it('is left out only where the docs name no default', () => {
    // Their handlers read `true`: as `center`, as a reset of the whole axis…
    expect(
      [...KNOWN_TASTY_PROPERTIES]
        .filter(
          (name) =>
            !BOOLEAN_TRUE_PROPERTIES.has(name) &&
            render(name, true as never) !== null &&
            !swallowsTrue(name),
        )
        .sort(),
    ).toEqual([
      'align',
      'alignContent',
      'alignItems',
      'columnGap',
      'fontStyle',
      'justify',
      'justifyContent',
      'justifyItems',
      'maxBlockSize',
      'maxInlineSize',
      'minBlockSize',
      'minInlineSize',
      'place',
      'placeContent',
      'placeItems',
      'rowGap',
      'textOverflow',
    ]);
  });

  it('has no default on `fill`, which is why `fill` is excluded', () => {
    // Tasty drops the boolean: there is no default background, so accepting it
    // would hide a missing color.
    expect(render('fill', true as never)).toBeNull();
    expect(BOOLEAN_TRUE_PROPERTIES.has('fill')).toBe(false);
  });

  it('resolves to a real declaration for a representative spread', () => {
    // Spot-checks that the guard above is not vacuous — these are the values a
    // reader would want to see written down.
    expect(render('padding', true as never)).toBe('padding: 8px;');
    expect(render('radius', true as never)).toBe('border-radius: 6px;');
    expect(render('color', true as never)).toBe('color: currentColor;');
    expect(render('hide', true as never)).toBe('display: none;');
    expect(render('blockPadding', true as never)).toBe('padding-block: 8px;');
    expect(render('inlineInset', true as never)).toBe('inset-inline: 0;');
  });
});
