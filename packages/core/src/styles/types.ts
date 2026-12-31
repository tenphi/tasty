import type {
  CounterStyleDescriptors,
  FontFaceInput,
  FunctionDefinition,
  KeyframesSteps,
  PropertyDefinition,
} from '../injector/types';
import type { CSSProperties } from '../utils/css-types';
import type {
  NoOldDefaultState,
  StateMap,
  StyleValue,
  StyleValueStateMap,
} from '../utils/styles';

/**
 * Extensible interface for named color tokens.
 * Augment this interface to register project-specific color names
 * for autocomplete in `fill`, `color`, `svgFill`, and other color style props.
 *
 * @example
 * ```typescript
 * declare module '@tastyle/react' {
 *   interface TastyNamedColors {
 *     primary: true;
 *     danger: true;
 *   }
 * }
 * ```
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface TastyNamedColors {}

type NamedColorKey = Extract<keyof TastyNamedColors, string>;
type NamedColor = [NamedColorKey] extends [never] ? string : NamedColorKey;

/**
 * Extensible interface for typography preset names.
 * Augment this interface to register project-specific preset names for autocomplete.
 *
 * @example
 * ```typescript
 * declare module '@tastyle/react' {
 *   interface TastyPresetNames {
 *     h1: true;
 *     t3: true;
 *   }
 * }
 * ```
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface TastyPresetNames {}

type PresetNameKey = Extract<keyof TastyPresetNames, string>;
type PresetName = [PresetNameKey] extends [never] ? string : PresetNameKey;

/**
 * What an editor suggests after a name. Others work too, but each one here is a
 * type for each registered color, which slows the check of every component.
 */
type Opacity = '' | `.${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9}0`;
type ColorValue =
  | `#${NamedColor}${Opacity}`
  | `rgb(${string})`
  | `hsl(${string})`
  | `okhsl(${string})`
  | `oklch(${string})`
  | (string & {});
export type NoType = false | null | undefined;

export interface StylesInterface extends Omit<
  CSSProperties,
  | 'color'
  | 'fill'
  | 'font'
  | 'outline'
  | 'type'
  | 'gap'
  | 'padding'
  | 'margin'
  | 'width'
  | 'height'
  | 'blockSize'
  | 'inlineSize'
  | 'border'
  | 'transition'
  | 'gridTemplate'
  | 'placeContent'
  | 'placeItems'
  | 'scrollMargin'
  | 'scrollMarginTop'
  | 'scrollMarginRight'
  | 'scrollMarginBottom'
  | 'scrollMarginLeft'
  | 'scrollPadding'
  | 'scrollPaddingTop'
  | 'scrollPaddingRight'
  | 'scrollPaddingBottom'
  | 'scrollPaddingLeft'
  | 'overscrollBehaviorBlock'
  | 'overscrollBehaviorInline'
  | 'overscrollBehaviorX'
  | 'overscrollBehaviorY'
> {
  // csstype's longhand unions do not yet include the CSS `chain` keyword.
  overscrollBehaviorBlock?: CSSProperties['overscrollBehaviorBlock'] | 'chain';
  overscrollBehaviorInline?:
    CSSProperties['overscrollBehaviorInline'] | 'chain';
  overscrollBehaviorX?: CSSProperties['overscrollBehaviorX'] | 'chain';
  overscrollBehaviorY?: CSSProperties['overscrollBehaviorY'] | 'chain';

  /**
   * @deprecated Use `flow` style instead.
   */
  flexDirection: CSSProperties['flexDirection'];
  /**
   * @deprecated Use `placeContent`, `placeItems`, `gridColumns`, `gridRows`, and `gridTemplate` styles instead.
   */
  grid: CSSProperties['grid'];
  /**
   * @deprecated Use `flexShrink`, `flexGrow`, and `flexBasis` styles instead.
   */
  flex: CSSProperties['flex'];
  /**
   * Set the background color of the element. Shortcut for `background-color` with enhanced support for Tasty color tokens and syntaxes.
   *
   * To paint one color over another, use a compound color: `#surface+#dark.04` is `#dark` at 4% opacity over `#surface`, as one background color.
   *
   * Examples:
   * - `fill="#purple.10"` // purple background with 10% opacity
   * - `fill="#danger"` // danger theme color
   * - `fill="rgb(255 128 0)"` // custom RGB color
   * - `fill="rgb(255 128 0 / 0.5)"` // RGB with opacity
   * - `fill="hsl(200 100% 50%)"` // HSL color
   * - `fill="okhsl(200 100% 50%)"` // perceptually uniform OKHSL color
   * - `fill="oklch(0.7 0.15 200)"` // OKLCH color
   * - `fill="#surface+#dark.04"` // `#dark` at 4% opacity over `#surface`, as one color
   *
   * `fill="none"` is transparent, and `fill={false}` sets no fill. `fill={true}` names no color and is ignored, and so are an image, which goes in `image`, and two colors with a space or a comma between them.
   */
  fill?: ColorValue | boolean;
  /**
   * Plain CSS `background-color`, of one color like `fill`. It wins over `fill`, and `false` is no color.
   * @deprecated Use `fill` instead.
   */
  backgroundColor?: CSSProperties['backgroundColor'];
  /**
   * Set the background image of the element. Shortcut for `background-image` with enhanced support for Tasty tokens.
   *
   * Examples:
   * - `image="url(/path/to/image.png)"` // image from URL
   * - `image="linear-gradient(to right, #purple, #danger)"` // gradient
   */
  image?: CSSProperties['backgroundImage'];
  /**
   * Plain CSS `background-image`. It wins over `image`.
   * @deprecated Use `image` instead.
   */
  backgroundImage?: CSSProperties['backgroundImage'];
  /**
   * Plain CSS `background`. It wins over `fill` and `image`.
   * @deprecated Use separate background styles (`fill`, `image`, `backgroundSize`, etc.) instead.
   */
  background?: CSSProperties['background'];
  /**
   * Set the fill color of SVG elements. Outputs the native CSS `fill` property with enhanced support for Tasty color tokens and syntaxes.
   *
   * Examples:
   * - `svgFill="#purple.10"` // purple fill with 10% opacity
   * - `svgFill="#danger"` // danger theme color
   * - `svgFill="rgb(255 128 0)"` // custom RGB color
   * - `svgFill="hsl(200 100% 50%)"` // HSL color
   * - `svgFill="okhsl(200 100% 50%)"` // OKHSL color
   * - `svgFill="oklch(0.7 0.15 200)"` // OKLCH color
   * - `svgFill="currentColor"` // inherit from parent color
   */
  svgFill?: ColorValue;
  /**
   * Set the text (current) color of the element. Shortcut for `color` with enhanced support for Tasty color tokens and syntaxes.
   *
   * Examples:
   * - `color="#purple"` // purple text color
   * - `color="#danger.6"` // danger color with 60% opacity
   * - `color="rgb(255 128 0)"` // custom RGB color
   * - `color="hsl(200 100% 50%)"` // HSL color
   * - `color="okhsl(200 100% 50%)"` // OKHSL color
   * - `color="oklch(0.7 0.15 200)"` // OKLCH color
   * - `color="red"` // CSS color name
   * - `color={true}` // currentColor
   */
  color?: ColorValue | boolean;
  /**
   * The fade style applies gradient-based fading masks to the edges of an element. Replaces complex CSS mask gradients with a simple, declarative API.
   *
   * Syntax: `[width] [direction...] [#from-color] [#to-color]`
   *
   * Multiple groups can be separated by commas to specify different widths and
   * colors per direction. A group that names edges takes a single width, applied
   * to every edge it names; a group that names none covers all four edges and
   * keeps plain CSS shorthand order.
   *
   * Color tokens (optional):
   * - First color: transparent start of gradient (default: `rgb(0 0 0 / 0)`)
   * - Second color: opaque end of gradient (default: `rgb(0 0 0 / 1)`)
   *
   * Examples:
   * - `fade="top"` // fade only top edge with default width
   * - `fade="2x left right"` // fade left and right edges with 2x width
   * - `fade={true}` // all edges at the design-system default width
   * - `fade="1x top"` // fade only top edge with 1x width
   * - `fade="3x 1x"` // all edges: top/bottom 3x, left/right 1x
   * - `fade="3x top, 1x bottom"` // top: 3x width, bottom: 1x width
   * - `fade="1x top #clear #solid"` // top edge with custom mask colors
   * - `fade="top #clear #black, bottom #black.5 #black"` // different colors per direction
   * - `fade="2x top #clear #black, 1x bottom #black.5 #black"` // different widths and colors per direction
   *
   * Only the opacity of a color counts.
   */
  fade?: 'top' | 'right' | 'bottom' | 'left' | string | boolean;
  /**
   * Scrollbar styling using standard CSS properties (`scrollbar-width`, `scrollbar-color`, `scrollbar-gutter`).
   *
   * Syntax: `[width] [modifiers...] [thumb-color] [track-color]`
   *
   * Width values: `thin` (default), `auto`, `none`
   * Modifiers: `stable`, `both-edges`, `always`
   *
   * Examples:
   * - `scrollbar={true}` // thin scrollbar, default colors
   * - `scrollbar="thin #purple.40 #dark.04"`
   * - `scrollbar="auto #red #blue"`
   * - `scrollbar="none"`
   * - `scrollbar="always #primary.50 #white.02"`
   * - `scrollbar="thin stable #red #blue"`
   */
  scrollbar?: string | boolean;
  /**
   * The gap style is a powerful, cross-layout shorthand for spacing between child elements. Works with flex, grid, and block layouts.
   *
   * For flex/grid: sets native `gap` property
   * For block layouts: emulated using margin on children
   *
   * Examples:
   * - `gap="2x"` // gap: 2x (or margin-bottom: 2x for block)
   * - `gap="1x 2x"` // row gap: 1x, column gap: 2x
   * - `gap={true}` // default gap (1x)
   */
  gap?: CSSProperties['gap'] | string | boolean;
  /**
   * Shorthand for element padding. Supports custom units, directional modifiers, and design-system-driven defaults.
   *
   * A group that names directions takes a single value, applied to every
   * direction it names — use comma groups for per-side values.
   *
   * Examples:
   * - `padding="2x 1x"` // top/bottom: 2x, left/right: 1x
   * - `padding="2x top"` // top: 2x, the other sides: 0
   * - `padding="1x left right"` // left and right: 1x, top/bottom: 0
   * - `padding="2x top, 4x right"` // top: 2x, right: 4x, bottom/left: 0
   * - `padding="2x inherit"` // top/bottom: 2x, left/right: as in the parent element
   * - `padding={true}` // default padding on all sides
   */
  padding?: CSSProperties['padding'] | string | boolean;
  /** Logical block-axis padding with `start`/`end` modifiers. */
  blockPadding?: CSSProperties['paddingBlock'] | string | boolean;
  /** Logical inline-axis padding with `start`/`end` modifiers. */
  inlinePadding?: CSSProperties['paddingInline'] | string | boolean;
  /**
   * Shorthand for element margin. Supports custom units, directional modifiers, and design-system-driven defaults.
   *
   * A group that names directions takes a single value, applied to every
   * direction it names — use comma groups for per-side values.
   *
   * Examples:
   * - `margin="2x 1x"` // top/bottom: 2x, left/right: 1x
   * - `margin="2x top"` // top: 2x, the other sides: 0
   * - `margin="1x left right"` // left and right: 1x, top/bottom: 0
   * - `margin="2x top, 4x right"` // top: 2x, right: 4x, bottom/left: 0
   * - `margin={true}` // default margin on all sides
   */
  margin?: CSSProperties['margin'] | string | boolean;
  /** Logical block-axis margin with `start`/`end` modifiers. */
  blockMargin?: CSSProperties['marginBlock'] | string | boolean;
  /** Logical inline-axis margin with `start`/`end` modifiers. */
  inlineMargin?: CSSProperties['marginInline'] | string | boolean;
  /**
   * Concise shorthand for setting element width, including min-width and max-width. Supports custom units and advanced sizing keywords.
   *
   * Syntax: `[value]` | `[min max]` | `[min value max]` | `[modifier value]`
   *
   * Modifiers: `min`, `max`, `fixed`
   * Keywords: `stretch`, `max-content`, `min-content`, `fit-content`
   *
   * Examples:
   * - `width="10x"` // width: 10x
   * - `width="1x 10x"` // min-width: 1x; max-width: 10x
   * - `width="min 2x"` // min-width: 2x; width: auto. To set only the limit, use `minWidth`
   * - `width="fixed 10x"` // width, min-width and max-width: 10x
   * - `width="stretch"` // width: stretch (fill-available)
   * - `width={true}` // width: auto
   */
  width?: CSSProperties['width'] | string | boolean;
  /**
   * Concise shorthand for setting element height, including min-height and max-height. Supports custom units and advanced sizing keywords.
   *
   * Syntax: `[value]` | `[min max]` | `[min value max]` | `[modifier value]`
   *
   * Modifiers: `min`, `max`, `fixed`
   * Keywords: `stretch`, `max-content`, `min-content`, `fit-content`
   *
   * Examples:
   * - `height="100px"` // height: 100px
   * - `height="1x 5x 10x"` // min-height: 1x; height: 5x; max-height: 10x
   * - `height="min 2x"` // min-height: 2x; height: auto. To set only the limit, use `minHeight`
   * - `height={true}` // height: auto
   */
  height?: CSSProperties['height'] | string | boolean;
  /**
   * Logical block size with the same enhanced min/max/fixed syntax as `width`.
   * Emits native `block-size`, `min-block-size`, and `max-block-size` declarations.
   */
  blockSize?: CSSProperties['blockSize'] | string | boolean;
  /**
   * Logical inline size with the same enhanced min/max/fixed syntax as `width`.
   * Emits native `inline-size`, `min-inline-size`, and `max-inline-size` declarations.
   */
  inlineSize?: CSSProperties['inlineSize'] | string | boolean;
  /**
   * Shorthand for border width, style, and color. Supports directional modifiers and design-system defaults.
   *
   * Syntax: `[width] [style] [color] [directions]` | `[directions]` | `true`
   *
   * Multiple groups can be separated by commas. Later groups override earlier groups for conflicting directions.
   *
   * Examples:
   * - `border={true}` // default border on all sides (1bw solid)
   * - `border="2bw dashed #purple"` // 2bw dashed purple border
   * - `border="2bw top"` // top: 2bw solid, the other sides: 0
   * - `border="dotted #danger left right"` // left/right: 1bw dotted danger
   * - `border="1bw #red, 2bw #blue top"` // all sides red 1bw, top overridden to blue 2bw
   * - `border="2bw dashed #red, #blue top"` // a side keeps what its group leaves out: top is 2bw dashed blue
   * - `border="1bw $my-style"` // custom property in the style slot
   *
   * A `$name` reference fills the first free slot — width, then style, then
   * color. Colors are authored as `#name`; to point the color slot at a raw
   * custom property directly, name it `$name-color`.
   */
  border?: CSSProperties['border'] | string | boolean;
  /** Logical block-axis border with `start`/`end` modifiers. */
  blockBorder?: CSSProperties['borderBlock'] | string | boolean;
  /** Logical inline-axis border with `start`/`end` modifiers. */
  inlineBorder?: CSSProperties['borderInline'] | string | boolean;
  /**
   * Powerful shorthand for CSS transitions using semantic names and design tokens. Supports grouped transitions for common UI effects.
   *
   * A name is a style, such as `fill`, `image`, `radius`, `preset` or `gridColumns`, or the group `theme` or `text`. Any other name is a CSS property.
   * Multiple transitions: separated by commas. A single property wins over a group that covers it, in either order.
   *
   * Examples:
   * - `transition="fill, radius"` // transitions background-color and border-radius
   * - `transition="fade $transition ease-in"` // transitions mask with explicit timing token
   * - `transition="fill 0.2s ease-in 0.1s"` // the first time is the duration, the second is the delay
   * - `transition="theme"` // transitions all theme-related properties
   * - `transition="borderTop 1s, theme"` // the top border keeps its own time
   * - `transition="preset"` // transitions typography properties
   */
  transition?: CSSProperties['transition'] | string;
  /**
   * Whether the element is hidden using `display: none`. Boolean shortcut for conditional element visibility.
   *
   * Examples:
   * - `hide={true}` // display: none
   * - `hide={false}` // element remains visible
   */
  hide?: boolean;
  /**
   * The shadow style adds shadow effects around an element's frame. Supports multiple effects separated by commas with X/Y offsets, blur, spread radius, and color.
   *
   * Examples:
   * - `shadow="1x .5x .5x #dark.50"` // custom shadow with Tasty units and colors
   * - `shadow="0 1x 2x #dark.20"` // standard shadow syntax
   * - `shadow={true}` // default shadow from design system
   */
  shadow?: string | boolean;
  /**
   * The radius style rounds the corners of an element's outer border edge. Supports custom units, advanced shapes, and directional modifiers.
   *
   * Syntax: `[value] [modifiers]` | `[shape]` | `true`
   *
   * Shapes: `round` (fully rounded), `ellipse` (50%), `leaf`, `backleaf` (asymmetric), `inherit` (inherit from parent)
   * Edge modifiers: `top`, `right`, `bottom`, `left` — the corner pair along that edge
   * Corner modifiers: `top-left`, `top-right`, `bottom-right`, `bottom-left` — a single corner
   *
   * Examples:
   * - `radius="2r"` // border-radius: 12px
   * - `radius={true}` // default radius (1r)
   * - `radius="round"` // fully rounded (9999rem)
   * - `radius="leaf"` // asymmetric leaf shape
   * - `radius="1r top"` // round both top corners, the others: 0
   * - `radius="top-right"` // the top-right corner: 1r, the others: 0
   * - `radius="4px top-left"` // the top-left corner: 4px, the others: 0
   * - `radius="50% / 10%"` // elliptical corners, as in CSS
   * - `radius="inherit"` // inherit border-radius from parent
   * - `radius="inherit right"` // inherit only the right corners, leave the others as they are
   */
  radius?:
    'round' | 'ellipse' | 'leaf' | 'backleaf' | 'inherit' | string | true;
  /**
   * The flow style is a unified shorthand for controlling layout direction and wrapping in both flex and grid containers. Replaces `flexDirection` and `gridAutoFlow`.
   *
   * For flex: sets `flex-flow` (direction + wrapping)
   * For grid: sets `grid-auto-flow` (direction + density)
   * For block: determines gap direction (row/column)
   *
   * Syntax: `[direction] [wrap|dense]`
   *
   * Examples:
   * - `flow="row wrap"` // flex-flow: row wrap
   * - `flow="column dense"` // grid-auto-flow: column dense
   * - `flow="row"` // primary axis direction
   */
  flow?: CSSProperties['flexFlow'] | CSSProperties['gridAutoFlow'] | string;
  /**
   * The gridAreas style specifies named grid areas, establishing cells in the grid and assigning them names.
   *
   * Examples:
   * - `gridAreas='"header header" "sidebar content" "footer footer"'`
   */
  gridAreas?: CSSProperties['gridTemplateAreas'];
  /**
   * The gridColumns style defines line names and track sizing functions of grid columns.
   *
   * Examples:
   * - `gridColumns="1fr 2fr 1fr"` // three columns with flex ratios
   * - `gridColumns={3}` // three equal columns (shorthand)
   * - `gridColumns="repeat(auto-fit, minmax(200px, 1fr))"` // responsive columns
   */
  gridColumns?: CSSProperties['gridTemplateColumns'] | number;
  /**
   * The gridRows style defines line names and track sizing functions of grid rows.
   *
   * Examples:
   * - `gridRows="auto 1fr auto"` // header, content, footer layout
   * - `gridRows={4}` // four `auto` rows, each as high as its content
   * - `gridRows="repeat(3, 100px)"` // three 100px rows
   */
  gridRows?: CSSProperties['gridTemplateRows'] | number;
  /**
   * The gridTemplate style is a shorthand property for defining grid columns, rows, and areas simultaneously.
   *
   * Examples:
   * - `gridTemplate='"header header" auto "content sidebar" 1fr / 2fr 1fr'`
   */
  gridTemplate?: CSSProperties['gridTemplate'] | number;
  /**
   * The font style specifies a prioritized list of font family names with design-system-driven defaults and fallbacks.
   *
   * Examples:
   * - `font="monospace"` // monospace font stack
   * - `font="Helvetica, Arial, sans-serif"` // custom font list
   * - `font={true}` // default design system font
   */
  font?: CSSProperties['fontFamily'] | boolean;
  /**
   * The outline style sets the outline for the element.
   *
   * Syntax: `[width] [style] [color] / [offset]` | `true`
   *
   * Examples:
   * - `outline="2ow dashed #purple"` // 2ow dashed purple outline
   * - `outline="2ow #danger / 1x"` // 2ow solid danger outline, 1x offset
   * - `outline="auto"` // the focus ring of the browser
   * - `outline={true}` // default outline (1ow solid)
   * - `outline="2ow $my-style"` // custom property in the style slot
   *
   * A `$name` reference fills the first free slot — width, then style, then
   * color. Colors are authored as `#name`; to point the color slot at a raw
   * custom property directly, name it `$name-color`.
   */
  outline?: string | boolean;
  /**
   * The outline offset style sets the offset of the outline.
   *
   * Examples:
   * - `outlineOffset="4px"` // 4px offset
   * - `outlineOffset="1x"` // 1x (8px) offset
   */
  outlineOffset?: string | number;
  /**
   * The preset style sets base text settings according to named presets. It sets `font-size`, `line-height`, `letter-spacing`, `font-weight`, `font-style`, `text-transform`, and `font-family`, unless `font` or `fontFamily` is set.
   *
   * Syntax: `name`, `name / modifier...`, or `modifier...` (shorthand, name defaults to `inherit`).
   * Multiple modifiers are space-separated and combine freely (e.g. `strong italic tight`).
   * Preset names are project-specific. Augment `TastyPresetNames` to register them for autocomplete.
   *
   * Examples:
   * - `preset="h1"` // heading 1 typography
   * - `preset="h2 / strong"` // bold heading 2
   * - `preset="h2 / strong italic"` // bold + italic heading 2
   * - `preset="t2 / strong tight"` // bold text 2 with tight line-height
   * - `preset="bold"` // inherit with bold (shorthand)
   * - `preset="bold italic"` // inherit with bold + italic (shorthand)
   * - `preset="t3"` // text size 3
   */
  preset?: PresetName | (string & {});
  /**
   * Shorthand for `align-items` and `align-content`. Sets both properties for unified vertical alignment in flex/grid layouts.
   *
   * Examples:
   * - `align="center"` // align-items: center; align-content: center
   * - `align="flex-start"` // align both to start
   * - `align="space-between"` // distribute space between items
   */
  align?: CSSProperties['alignItems'] | CSSProperties['alignContent'];
  /**
   * Shorthand for `justify-items` and `justify-content`. Sets both properties for unified horizontal alignment in flex/grid layouts.
   *
   * Examples:
   * - `justify="center"` // justify-items: center; justify-content: center
   * - `justify="space-between"` // distribute space between items
   * - `justify="flex-end"` // align both to end
   */
  justify?: CSSProperties['justifyItems'] | CSSProperties['justifyContent'];
  /**
   * Shorthand for all placement properties. Sets all 4 longhands: align-items, justify-items, align-content, justify-content.
   *
   * Examples:
   * - `place="center"` // all 4 longhands: center
   * - `place="start end"` // align-*: start; justify-*: end
   * - `place="stretch"` // all 4 longhands: stretch
   */
  place?: CSSProperties['placeItems'] | CSSProperties['placeContent'] | string;
  /**
   * Sets `place-content` property for aligning and distributing content in grid/flex containers.
   *
   * Examples:
   * - `placeContent="center"` // center content in both axes
   * - `placeContent="space-between"` // distribute content with space between
   */
  placeContent?: CSSProperties['placeContent'];
  /**
   * Sets `place-items` property for aligning items in grid/flex containers.
   *
   * Examples:
   * - `placeItems="center"` // center items in both axes
   * - `placeItems="start end"` // start on block axis, end on inline axis
   */
  placeItems?: CSSProperties['placeItems'];
  /**
   * Shorthand for scroll-margin on all sides. Supports custom units and directional modifiers.
   *
   * Examples:
   * - `scrollMargin="2x"` // scroll-margin on all sides: 2x
   * - `scrollMargin="2x top"` // top: 2x, the other sides: 0
   * - `scrollMargin="2x top, 4x bottom"` // top: 2x, bottom: 4x
   * - `scrollMargin={true}` // default scroll-margin on all sides
   */
  scrollMargin?: CSSProperties['scrollMargin'] | string | boolean;
  scrollMarginTop?: string | number | boolean;
  scrollMarginRight?: string | number | boolean;
  scrollMarginBottom?: string | number | boolean;
  scrollMarginLeft?: string | number | boolean;
  /** Logical block-axis scroll margin with `start`/`end` modifiers. */
  blockScrollMargin?: CSSProperties['scrollMarginBlock'] | string | boolean;
  /** Logical inline-axis scroll margin with `start`/`end` modifiers. */
  inlineScrollMargin?: CSSProperties['scrollMarginInline'] | string | boolean;
  /**
   * Shorthand for physical scroll padding. Supports custom units and the same
   * physical direction modifiers as `padding`.
   */
  scrollPadding?: CSSProperties['scrollPadding'] | string | boolean;
  scrollPaddingTop?: string | number | boolean;
  scrollPaddingRight?: string | number | boolean;
  scrollPaddingBottom?: string | number | boolean;
  scrollPaddingLeft?: string | number | boolean;
  /** Logical block-axis scroll padding with `start`/`end` modifiers. */
  blockScrollPadding?: CSSProperties['scrollPaddingBlock'] | string | boolean;
  /** Logical inline-axis scroll padding with `start`/`end` modifiers. */
  inlineScrollPadding?: CSSProperties['scrollPaddingInline'] | string | boolean;
  /**
   * Shorthand for `top`, `right`, `bottom`, and `left` offsets. Supports custom units, directional modifiers, and positioning.
   *
   * Examples:
   * - `inset="0"` // all sides: 0
   * - `inset="2x top"` // top: 2x, the other sides: auto
   * - `inset="1x left right"` // left and right: 1x, top/bottom: auto
   * - `inset="2x top, 4x right"` // top: 2x, right: 4x, bottom/left: auto
   * - `inset="bottom dock"` // bottom-anchored, full width: auto 0 0 0
   * - `inset={true}` // all sides: 0
   *
   * A group that names directions takes a single value, applied to every
   * direction it names — use comma groups for per-side values.
   *
   * The `dock` modifier pins the named edge and spans its full length, applying
   * the value to the two perpendicular sides as well. `dock` is the one case
   * where a directional group takes two values: the second applies to those
   * spanned sides, so `inset="2x 4x bottom dock"` pins the bottom at `2x` and
   * insets the sides by `4x`. Without `dock` a second value is ignored.
   */
  inset?:
    | 'top'
    | 'right'
    | 'bottom'
    | 'left'
    | 'dock'
    | string
    | CSSProperties['inset'];
  /** Logical block-axis inset with `start`/`end` modifiers. */
  blockInset?: CSSProperties['insetBlock'] | string | boolean;
  /** Logical inline-axis inset with `start`/`end` modifiers. */
  inlineInset?: CSSProperties['insetInline'] | string | boolean;
  /**
   * Local keyframes definitions for this component.
   * Keys are animation names, values are keyframes step definitions.
   * Local keyframes override global keyframes with the same name.
   *
   * Examples:
   * - `'@keyframes': { fadeIn: { from: { opacity: 0 }, to: { opacity: 1 } } }`
   * - `'@keyframes': { pulse: { '0%, 100%': { transform: 'scale(1)' }, '50%': { transform: 'scale(1.05)' } } }`
   */
  '@keyframes'?: Record<string, KeyframesSteps>;
  /**
   * CSS @property definitions for custom properties using tasty token syntax.
   * Properties are registered once and are permanent (never removed).
   *
   * Token formats:
   * - `$name` for regular properties → `--name` (requires syntax to be specified)
   * - `#name` for color properties → `--name-color` (auto-sets syntax: '<color>', defaults initialValue: 'transparent')
   *
   * Examples:
   * - `'@property': { '$rotation': { syntax: '<angle>', inherits: false, initialValue: '45deg' } }`
   * - `'@property': { '#theme': { initialValue: 'purple' } }` // syntax: '<color>' is auto-set
   */
  '@property'?: Record<string, PropertyDefinition>;
  /**
   * Local @font-face definitions for this component.
   * Keys are font-family names, values are descriptors or arrays of descriptors
   * (for multiple weights/styles of the same family).
   *
   * Examples:
   * - `'@font-face': { Icons: { src: 'url("/fonts/icons.woff2") format("woff2")', fontDisplay: 'block' } }`
   * - `'@font-face': { 'Brand Sans': [{ src: '...', fontWeight: 400 }, { src: '...', fontWeight: 700 }] }`
   */
  '@font-face'?: Record<string, FontFaceInput>;
  /**
   * Local @counter-style definitions for this component.
   * Keys are counter-style names, values are descriptor objects.
   *
   * Examples:
   * - `'@counter-style': { thumbs: { system: 'cyclic', symbols: '"👍"', suffix: '" "' } }`
   */
  '@counter-style'?: Record<string, CounterStyleDescriptors>;
  /**
   * Local @function definitions (CSS custom functions) for this component.
   * Keys are function names using `$$name` (the literal callable `--name`),
   * matching the call site `$$name(...)`. Values are function definitions.
   *
   * Local variables are declared directly as `$name` keys on the descriptor;
   * `result`, local-var values, and parameter defaults are parsed through the
   * Tasty DSL (units, color tokens, auto-calc, fallbacks).
   *
   * Examples:
   * - `'@function': { '$$negative': { args: ['$value'], result: '(-1 * $value)' } }`
   * - `'@function': { '$$shadow': { args: { '$color': { syntax: '<color>', default: '#dark' } }, '$offset': '2px', result: '$offset $offset $color' } }`
   */
  '@function'?: Record<string, FunctionDefinition>;
  /**
   * Apply one or more predefined style recipes by name.
   * Recipes are defined globally via `configure({ recipes: { ... } })`.
   * Multiple recipes are space-separated. Use `/` to separate base recipes
   * (applied before component styles) from post recipes (applied after, via mergeStyles).
   * Use `none` to explicitly skip base recipes.
   *
   * Examples:
   * - `recipe: 'card'` // Apply the 'card' recipe
   * - `recipe: 'card elevated'` // Apply 'card' then 'elevated', then component styles
   * - `recipe: 'reset input / input-autofill'` // Base recipes, then post recipe
   * - `recipe: 'none / disabled'` // No base recipes, only post recipe
   * - `recipe: ''` // Clear recipes from base styles when extending
   */
  recipe?: string;
}

/** Special style keys that should not be wrapped in StyleValue/StyleValueStateMap */
type SpecialStyleKeys =
  | '@keyframes'
  | '@property'
  | '@font-face'
  | '@counter-style'
  | '@function'
  | 'recipe';

export type StylesWithoutSelectors = {
  [
    key in keyof StylesInterface as key extends SpecialStyleKeys ? never : key
  ]?:
    StyleValue<StylesInterface[key]> | StyleValueStateMap<StylesInterface[key]>;
};

/** The at-rules that styles can define next to their properties. */
type AtRuleStyles = Pick<
  StylesInterface,
  '@keyframes' | '@property' | '@font-face' | '@counter-style' | '@function'
>;

/**
 * Index signature for recipe-specific arbitrary keys.
 * Supports local predefined states (`@name`), vendor-prefixed CSS properties (`-webkit-*`),
 * CSS custom properties (`$name`), and color tokens (`#name`).
 * Unlike StylesIndexSignature, does NOT allow sub-element selectors (recipes are flat).
 */
export type RecipeIndexSignature = Record<
  string,
  | StyleValue<string | number | boolean | undefined>
  | StyleValueStateMap<string | number | boolean | undefined>
  // An index signature covers the at-rules too.
  | AtRuleStyles[keyof AtRuleStyles]
>;

/**
 * Style type for recipe definitions.
 * Like StylesWithoutSelectors but also allows the at-rules, local predefined
 * states, and vendor-prefixed CSS properties.
 * Excludes `recipe` to prevent recursive references.
 */
export type RecipeStyles = StylesWithoutSelectors &
  RecipeIndexSignature &
  NoSelectorKeys &
  AtRuleStyles;

/** Special properties that are not regular style values */
export interface SpecialStyleProperties {
  '@keyframes'?: StylesInterface['@keyframes'];
  '@property'?: StylesInterface['@property'];
  '@font-face'?: StylesInterface['@font-face'];
  '@counter-style'?: StylesInterface['@counter-style'];
  '@function'?: StylesInterface['@function'];
  recipe?: StylesInterface['recipe'];
}

/** The styles of a sub-element: `Styles` under a name of its own. */
// TypeScript 5 and 6 explain an error in a sub-element by the type that they
// created last. Without this one, that is the type of `@function`.
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface NestedStyles extends Styles {}

/** Index signature for arbitrary style keys (sub-elements, CSS variables, etc.) */
export interface StylesIndexSignature {
  [key: string]:
    | StyleValue<string | number | boolean | undefined>
    | StyleValueStateMap<string | number | boolean | undefined>
    | false // Removes all styles for this sub-element when extending
    | StylesInterface['@keyframes']
    | StylesInterface['@property']
    | StylesInterface['@font-face']
    | StylesInterface['@counter-style']
    | StylesInterface['@function']
    | Styles
    | NestedStyles;
  /**
   * The selector of this sub-element inside the element, as in CSS. It ends with
   * a combinator to select this sub-element by its name: `'>'` for a child, or
   * `'> Body >'` for one inside another sub-element. `@` is this sub-element in
   * another place, and `&` is the element: `'&::before'`.
   */
  $?: string;
}

type WriteState =
  "Write the state in the value of a style: `fill: { ':hover': '#hover' }`.";
type WriteSubElement = "Write a sub-element: `Before: { $: '&::before', … }`.";

/**
 * Makes the common selectors an error as a style key. The type is the text that
 * TypeScript prints. An index signature for every `&…` key would also reject
 * `{ [name]: { … } }`, so the others only warn at run time.
 *
 * `@deprecated` keeps them out of the way in the suggestions of an editor.
 */
interface NoSelectorKeys {
  /** @deprecated */
  '&:hover'?: WriteState;
  /** @deprecated */
  '&:focus'?: WriteState;
  /** @deprecated */
  '&:focus-visible'?: WriteState;
  /** @deprecated */
  '&:focus-within'?: WriteState;
  /** @deprecated */
  '&:active'?: WriteState;
  /** @deprecated */
  '&:disabled'?: WriteState;
  /** @deprecated */
  '&:checked'?: WriteState;
  /** @deprecated */
  '&:first-child'?: WriteState;
  /** @deprecated */
  '&:last-child'?: WriteState;
  /** @deprecated */
  '&::before'?: WriteSubElement;
  /** @deprecated */
  '&::after'?: WriteSubElement;
  /** @deprecated */
  '&::placeholder'?: WriteSubElement;
  /** @deprecated */
  '&::marker'?: WriteSubElement;
  /** @deprecated */
  '&::selection'?: WriteSubElement;
  /** @deprecated */
  '&::backdrop'?: WriteSubElement;
  /** @deprecated */
  '&::-webkit-scrollbar'?: WriteSubElement;
}

export type Styles = StylesWithoutSelectors &
  SpecialStyleProperties &
  StylesIndexSignature &
  NoSelectorKeys &
  NoOldDefaultState;

/**
 * Value type for design tokens passed to `configure({ tokens })`.
 * Can be a direct value or a state map for responsive/theme-aware tokens.
 */
export type ConfigTokenValue =
  | string
  | number
  | boolean
  | StateMap<string | number | boolean | undefined | null | '@inherit'>;

/**
 * Design tokens injected as CSS custom properties on `:root`.
 * Keys must start with `$` (value tokens) or `#` (color tokens).
 *
 * - `$name` keys become `--name` CSS custom properties
 * - `#name` keys become `--name-color` properties
 */
export type ConfigTokens = Record<
  `$${string}` | `#${string}`,
  ConfigTokenValue
>;
