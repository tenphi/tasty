import {
  CSS_SIZE_STYLES,
  LOGICAL_BORDER_STYLES,
  LOGICAL_INSET_STYLES,
  LOGICAL_MARGIN_STYLES,
  LOGICAL_PADDING_STYLES,
  LOGICAL_SCROLL_MARGIN_STYLES,
  LOGICAL_SCROLL_PADDING_STYLES,
  LOGICAL_SIZE_HANDLER_STYLES,
} from '../styles/logical-list';
import { dropVendorPrefix, getShorterNames } from '../utils/string';

/**
 * Chunk names, the built-in chunk style lists, and the style→chunk lookup.
 *
 * This module only imports data-only style-name lists. It exists separately
 * from `definitions.ts` for two reasons:
 *
 * 1. The style handler registry (`styles/predefined.ts`) needs to assign chunk
 *    membership for custom handlers. Reaching for `definitions.ts` would create an
 *    import cycle (`definitions` -> `pipeline` -> `styles` -> `predefined`).
 * 2. `STYLE_TO_CHUNK` is populated as a side effect of module load, so it must be
 *    populated by the module that *owns* it. Otherwise an importer that only pulls
 *    in this module would see an empty map and misclassify every style as `misc`.
 *
 * `definitions.ts` re-exports everything here, so existing import paths and the
 * public API surface are unchanged.
 */

export const CHUNK_NAMES = {
  /** Special chunk for styles that cannot be split */
  COMBINED: 'combined',
  SUBCOMPONENTS: 'subcomponents',
  APPEARANCE: 'appearance',
  FONT: 'font',
  DIMENSION: 'dimension',
  DISPLAY: 'display',
  LAYOUT: 'layout',
  POSITION: 'position',
  MISC: 'misc',
} as const;

export type ChunkName = (typeof CHUNK_NAMES)[keyof typeof CHUNK_NAMES];

// ============================================================================
// Built-in Chunk Style Lists
// ============================================================================

/**
 * Appearance chunk - visual styling
 *
 * Handler dependencies (all styles in each handler MUST stay in this chunk):
 * ⚠️ fillStyle: fill, backgroundColor, background
 * ⚠️ imageStyle: image, backgroundImage, background
 * ⚠️ borderStyle: border, borderTop/Right/Bottom/Left
 *
 * @public
 */
export const APPEARANCE_CHUNK_STYLES = [
  // fillStyle and imageStyle handlers - MUST stay together, and with the plain
  // CSS properties that the `background` shorthand resets
  'fill',
  'backgroundColor',
  'image',
  'backgroundImage',
  'backgroundPosition',
  'backgroundSize',
  'backgroundRepeat',
  'backgroundAttachment',
  'backgroundOrigin',
  'backgroundClip',
  'background',
  'color', // colorStyle (independent)
  'opacity', // independent
  // borderStyle handler - MUST stay together
  'border',
  'borderTop',
  'borderRight',
  'borderBottom',
  'borderLeft',
  ...LOGICAL_BORDER_STYLES,
  'radius', // radiusStyle (independent)
  'outline', // outlineStyle: outline ↔ outlineOffset
  'outlineOffset', // outlineStyle: outline ↔ outlineOffset
  'shadow', // shadowStyle, which writes `boxShadow`
  'boxShadow',
  'fade', // fadeStyle, which writes `mask`
  'mask',
] as const;

/**
 * Font chunk - typography styles
 *
 * Handler dependencies (all styles in each handler MUST stay in this chunk):
 * ⚠️ presetStyle: preset, fontSize, lineHeight, letterSpacing, textTransform,
 *    fontWeight, fontStyle, font
 */
/** @public */
export const FONT_CHUNK_STYLES = [
  // All from presetStyle handler - MUST stay together
  'preset',
  'font',
  'fontWeight',
  'fontStyle',
  'fontSize',
  'lineHeight',
  'letterSpacing',
  'textTransform',
  // Independent text styles grouped for cohesion
  'fontFamily', // independent alias (logical grouping with font styles)
  'textAlign',
  'textDecoration',
  'wordBreak',
  'boldFontWeight',
] as const;

/**
 * Dimension chunk - sizing and spacing
 *
 * Handler dependencies (all styles in each handler MUST stay in this chunk):
 * ⚠️ paddingStyle: padding, paddingTop/Right/Bottom/Left
 * ⚠️ marginStyle: margin, marginTop/Right/Bottom/Left
 * ⚠️ widthStyle: width, minWidth, maxWidth
 * ⚠️ heightStyle: height, minHeight, maxHeight
 * ⚠️ blockSizeStyle: blockSize, minBlockSize, maxBlockSize
 * ⚠️ inlineSizeStyle: inlineSize, minInlineSize, maxInlineSize
 */
/** @public */
export const DIMENSION_CHUNK_STYLES = [
  // Physical and logical padding handlers
  'padding',
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
  ...LOGICAL_PADDING_STYLES,
  // Physical and logical margin handlers
  'margin',
  'marginTop',
  'marginRight',
  'marginBottom',
  'marginLeft',
  ...LOGICAL_MARGIN_STYLES,
  // widthStyle handler - MUST stay together
  'width',
  'minWidth',
  'maxWidth',
  // heightStyle handler - MUST stay together
  'height',
  'minHeight',
  'maxHeight',
  ...LOGICAL_SIZE_HANDLER_STYLES,
  ...CSS_SIZE_STYLES,
  // The start of `-webkit-logical-width`, `-webkit-min-logical-width` and so on
  'logical',
  'minLogical',
  'maxLogical',
  'flexBasis',
  'flexGrow',
  'flexShrink',
  'flex',
] as const;

/**
 * Display chunk - display mode, layout flow, text overflow, and scrollbar
 *
 * Handler dependencies, handled and read (all MUST stay in this chunk):
 * ⚠️ displayStyle: display, hide, textOverflow, whiteSpace
 * ⚠️ flowStyle: flow; reads display
 * ⚠️ gapStyle: gap, rowGap, columnGap; reads display, flow
 * ⚠️ overflowStyle: overflow; reads textOverflow, scrollbar
 * ⚠️ scrollbarStyle: scrollbar; reads overflow, textOverflow
 */
/** @public */
export const DISPLAY_CHUNK_STYLES = [
  // displayStyle handler
  'display',
  'hide',
  'textOverflow', // also read by overflowStyle and scrollbarStyle
  // `textOverflow` writes them, with a prefix
  'lineClamp',
  'boxOrient',
  'overflow', // overflowStyle handler (reads textOverflow, scrollbar)
  'wordWrap', // the old name of `overflowWrap`, which starts with `overflow`
  'whiteSpace',
  'textWrap', // a part of `whiteSpace`
  // flowStyle handler (reads display), and the properties it writes
  'flow',
  'flexDirection',
  'flexFlow',
  'flexWrap',
  'gridAutoFlow',
  // gapStyle handler (reads display, flow), and the old names of the gaps
  'gap',
  'rowGap',
  'columnGap',
  'gridGap',
  'gridRowGap',
  'gridColumnGap',
  // scrollbarStyle handler (reads overflow, textOverflow)
  'scrollbar',
] as const;

/**
 * Layout chunk - flex/grid alignment and grid templates
 *
 * Note: flow, gap, rowGap and columnGap are in DISPLAY chunk due to handler
 * dependencies (flowStyle and gapStyle both require 'display' prop).
 */
/** @public */
export const LAYOUT_CHUNK_STYLES = [
  // Alignment styles (all independent handlers)
  'placeItems',
  'placeContent',
  'alignItems',
  'alignContent',
  'justifyItems',
  'justifyContent',
  'align', // placementStyle
  'justify', // placementStyle
  'place', // placementStyle
  // Grid template styles
  'gridColumns',
  'gridRows',
  'gridTemplate',
  'gridAreas',
  'gridAutoColumns',
  'gridAutoRows',
] as const;

/**
 * Position chunk - element positioning
 *
 * Handler dependencies (all styles in each handler MUST stay in this chunk):
 * ⚠️ insetStyle: inset, top, right, bottom, left
 */
/** @public */
export const POSITION_CHUNK_STYLES = [
  'position',
  // Physical and logical inset handlers
  'inset',
  ...LOGICAL_INSET_STYLES,
  'top',
  'right',
  'bottom',
  'left',
  // Physical and logical scroll offset handlers
  'scrollMargin',
  'scrollPadding',
  ...LOGICAL_SCROLL_MARGIN_STYLES,
  ...LOGICAL_SCROLL_PADDING_STYLES,
  'zIndex',
  'gridArea',
  'gridColumn',
  'gridRow',
  'order',
  'placeSelf',
  'alignSelf',
  'justifySelf',
  'transform',
  'transition',
  'animation',
] as const;

// ============================================================================
// Style-to-Chunk Lookup Map (O(1) categorization)
// ============================================================================

/**
 * Map for O(1) style-to-chunk lookup. Seeded with the built-in lists above and
 * extended by {@link assignStyleChunk} when a custom handler declares style names
 * the built-in lists don't know.
 */
export const STYLE_TO_CHUNK = new Map<string, ChunkName>();

/** Built-in assignments, captured so `resetStyleChunks()` can restore them. */
let builtinSnapshot: Map<string, ChunkName> | null = null;

function populateStyleToChunkMap(): void {
  for (const style of APPEARANCE_CHUNK_STYLES) {
    STYLE_TO_CHUNK.set(style, CHUNK_NAMES.APPEARANCE);
  }
  for (const style of FONT_CHUNK_STYLES) {
    STYLE_TO_CHUNK.set(style, CHUNK_NAMES.FONT);
  }
  for (const style of DIMENSION_CHUNK_STYLES) {
    STYLE_TO_CHUNK.set(style, CHUNK_NAMES.DIMENSION);
  }
  for (const style of DISPLAY_CHUNK_STYLES) {
    STYLE_TO_CHUNK.set(style, CHUNK_NAMES.DISPLAY);
  }
  for (const style of LAYOUT_CHUNK_STYLES) {
    STYLE_TO_CHUNK.set(style, CHUNK_NAMES.LAYOUT);
  }
  for (const style of POSITION_CHUNK_STYLES) {
    STYLE_TO_CHUNK.set(style, CHUNK_NAMES.POSITION);
  }
}

// Populate at module load and record the result as the baseline that
// resetStyleChunks() restores.
populateStyleToChunkMap();
builtinSnapshot = new Map(STYLE_TO_CHUNK);

/**
 * The chunk of a style. A name in no list goes with the listed style that it
 * starts with, because that one can reset it: `textDecorationColor` with
 * `textDecoration`, `-webkit-mask-image` with `mask`. The class that came to
 * the page last would decide between two chunks.
 */
export function getStyleChunk(name: string): ChunkName {
  let chunk = STYLE_TO_CHUNK.get(name);

  if (!chunk) {
    for (const start of [dropVendorPrefix(name), ...getShorterNames(name)]) {
      chunk ??= STYLE_TO_CHUNK.get(start);
    }

    // Kept, so that each name is looked for once.
    STYLE_TO_CHUNK.set(name, (chunk ??= CHUNK_NAMES.MISC));
  }

  return chunk;
}

/**
 * Assign a style name to a chunk.
 *
 * Used to keep a custom handler's dependencies in one chunk: chunks are rendered
 * and cached independently, and a chunk's cache key covers only its own style
 * values, so a handler whose names straddle two chunks is invoked once
 * per chunk with a subset of its inputs and can emit stale CSS.
 */
export function assignStyleChunk(styleName: string, chunk: ChunkName): void {
  STYLE_TO_CHUNK.set(styleName, chunk);
}

/**
 * Drop custom chunk assignments and restore the built-in baseline.
 *
 * Called by `resetConfig()`. Without this, a custom handler's chunk assignments
 * would leak across tests the same way custom handlers themselves did before
 * `resetHandlers()` existed.
 *
 * @internal
 */
export function resetStyleChunks(): void {
  if (!builtinSnapshot) return;

  STYLE_TO_CHUNK.clear();

  for (const [style, chunk] of builtinSnapshot) {
    STYLE_TO_CHUNK.set(style, chunk);
  }
}
