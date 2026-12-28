/**
 * What a value can have, for the styles that Tasty passes on to CSS as they
 * are. Tasty itself says what is wrong in the value of any other style, such as
 * `padding` and `border`: `tasty-warnings.ts` reads it.
 *
 * - `acceptsColor`: whether a color is valid
 * - `acceptsMods`: whether a word is valid, and if so which one
 *   - `false` = no word
 *   - `true` = any word
 *   - `string[]` = only these words
 *
 * A property that is not listed here accepts everything.
 */

export interface PropertyExpectation {
  acceptsColor: boolean;
  acceptsMods: boolean | string[];
  /** Whether an unspaced `<ratio>` token (`16/10`) is a value here. */
  acceptsRatio?: boolean;
  /**
   * Whether it is an SVG `<paint>`. Tasty passes a value led by `url()` through
   * as plain CSS.
   */
  paint?: boolean;
}

const FLOW_MODS = [
  'row',
  'column',
  'wrap',
  'nowrap',
  'wrap-reverse',
  'dense',
  'row-reverse',
  'column-reverse',
];
const OVERFLOW_MODS = [
  'visible',
  'hidden',
  'scroll',
  'clip',
  'auto',
  'overlay',
];
const POSITION_MODS = ['static', 'relative', 'absolute', 'fixed', 'sticky'];

const COLOR_ONLY: PropertyExpectation = {
  acceptsColor: true,
  acceptsMods: false,
};

const VALUE_ONLY: PropertyExpectation = {
  acceptsColor: false,
  acceptsMods: false,
};

const PASSTHROUGH: PropertyExpectation = {
  acceptsColor: true,
  acceptsMods: true,
};

/**
 * Every `display` keyword, one word at a time: values are checked word by
 * word, so the two-value syntax (`block flex`, `inline flow-root`,
 * `list-item block`) is covered by its outside, inside and `list-item` words.
 * `grid-lanes` is CSS Grid Level 3 masonry.
 */
const DISPLAY_MODS = [
  // <display-outside>
  'block',
  'inline',
  'run-in',
  // <display-inside>
  'flow',
  'flow-root',
  'table',
  'flex',
  'grid',
  'grid-lanes',
  'ruby',
  'math',
  // <display-listitem>
  'list-item',
  // <display-internal>
  'table-row-group',
  'table-header-group',
  'table-footer-group',
  'table-row',
  'table-cell',
  'table-column-group',
  'table-column',
  'table-caption',
  'ruby-base',
  'ruby-text',
  'ruby-base-container',
  'ruby-text-container',
  // <display-box>
  'contents',
  'none',
  // <display-legacy>
  'inline-block',
  'inline-table',
  'inline-flex',
  'inline-grid',
  'inline-grid-lanes',
  // The old flexbox boxes, kept because `-webkit-line-clamp` only truncates
  // inside one.
  '-webkit-box',
  '-webkit-inline-box',
];

export const PROPERTY_EXPECTATIONS: Record<string, PropertyExpectation> = {
  fill: { acceptsColor: true, acceptsMods: ['none', 'transparent'] },
  // Tasty's `fill` is the background; `svgFill` is the native SVG `fill`, so it
  // also takes the SVG paint keywords.
  svgFill: {
    acceptsColor: true,
    acceptsMods: ['none', 'transparent', 'context-fill', 'context-stroke'],
    paint: true,
  },
  color: { acceptsColor: true, acceptsMods: ['none', 'transparent'] },
  caretColor: COLOR_ONLY,
  accentColor: COLOR_ONLY,

  // Native logical CSS shorthands: one or two lengths. `blockPadding` and
  // `inlinePadding` are what take directions.
  paddingInline: VALUE_ONLY,
  paddingBlock: VALUE_ONLY,

  flexBasis: VALUE_ONLY,
  flexGrow: VALUE_ONLY,
  flexShrink: VALUE_ONLY,
  flex: VALUE_ONLY,
  order: VALUE_ONLY,
  zIndex: VALUE_ONLY,
  opacity: VALUE_ONLY,
  // `<ratio>` allows optional whitespace around the slash: `16/10`, `16 / 10`.
  aspectRatio: { ...VALUE_ONLY, acceptsRatio: true },
  lineClamp: VALUE_ONLY,
  tabSize: VALUE_ONLY,

  flow: { acceptsColor: false, acceptsMods: FLOW_MODS },
  display: { acceptsColor: false, acceptsMods: DISPLAY_MODS },
  overflow: { acceptsColor: false, acceptsMods: OVERFLOW_MODS },
  position: { acceptsColor: false, acceptsMods: POSITION_MODS },
};

/**
 * Get expectations for a property. Properties not in the map
 * are treated as passthrough (accept everything).
 */
export function getExpectation(property: string): PropertyExpectation {
  return PROPERTY_EXPECTATIONS[property] ?? PASSTHROUGH;
}
