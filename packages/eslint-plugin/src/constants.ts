// ---------------------------------------------------------------------------
// Enhanced logical style families, mirroring `@tastyle/core`'s `logical-list.ts`.
//
// Each logical axis/category pair has its own handler, named
// `<axis><Category>` — `blockPadding`, `inlineBorder` — which emits native
// logical CSS (`padding-block`, `border-inline`) rather than converting the
// value to a physical edge. The browser resolves `start`/`end` from the
// element's `writingMode` and `direction`.
//
// The native CSS spellings (`paddingBlock`, `insetInlineStart`, …) are valid
// keys, but *ordinary* CSS properties: no handler reads them, so they get no
// category defaults or directional behaviour. That is why they are absent from
// `KNOWN_TASTY_PROPERTIES` (they are still recognised, via
// `KNOWN_CSS_PROPERTIES`) and why `SHORTHAND_MAPPING` points them at the
// enhanced style instead.
//
// The groups are split by *vocabulary*, not for tidiness: each one is spread
// into a different set below, and the splits are what keep `true` off the size
// constraints and the single-value rule off the borders.
// ---------------------------------------------------------------------------

/** Logical edge modifiers, the `start`/`end` counterpart of {@link BOX_SIDES}. */
export const LOGICAL_EDGES = ['start', 'end'] as const;

/** Enhanced logical sizes. `min`/`max` variants are read by the same handler. */
export const LOGICAL_SIZE_STYLES = ['blockSize', 'inlineSize'] as const;
export const LOGICAL_SIZE_CONSTRAINT_STYLES = [
  'minBlockSize',
  'maxBlockSize',
  'minInlineSize',
  'maxInlineSize',
] as const;

/**
 * Enhanced logical spacing and inset axes — the categories that take a value
 * per logical edge, so they share the `start`/`end` modifier vocabulary and the
 * one-value-per-directional-group rule.
 */
export const LOGICAL_SPACING_STYLES = [
  'blockPadding',
  'inlinePadding',
  'blockMargin',
  'inlineMargin',
  'blockInset',
  'inlineInset',
  'blockScrollMargin',
  'inlineScrollMargin',
  'blockScrollPadding',
  'inlineScrollPadding',
] as const;

/**
 * Enhanced logical borders. Kept apart from {@link LOGICAL_SPACING_STYLES}
 * because a border group legitimately carries width + style + colour, exactly
 * as physical `border` does, so it is not subject to the single-value rule.
 */
export const LOGICAL_BORDER_STYLES = ['blockBorder', 'inlineBorder'] as const;

/** Every enhanced logical style, in the order tasty's own lists declare them. */
export const LOGICAL_STYLES = [
  ...LOGICAL_SIZE_STYLES,
  ...LOGICAL_SIZE_CONSTRAINT_STYLES,
  ...LOGICAL_SPACING_STYLES,
  ...LOGICAL_BORDER_STYLES,
] as const;

/** Tasty's `POSITION_STYLES`: style props that place an element. */
export const POSITION_STYLES = [
  'gridArea',
  'order',
  'gridColumn',
  'gridRow',
  'placeSelf',
  'alignSelf',
  'justifySelf',
  'zIndex',
  'margin',
  'blockMargin',
  'inlineMargin',
  'inset',
  'blockInset',
  'inlineInset',
  'position',
  'scrollMargin',
  'blockScrollMargin',
  'inlineScrollMargin',
  'scrollPadding',
  'blockScrollPadding',
  'inlineScrollPadding',
] as const;

/**
 * Tasty's `BASE_STYLES`: the style props every `tasty({ ... })` element takes,
 * on top of its own `styleProps` and those `configure({ baseStyleProps })`
 * promotes. Any other prop goes to the rendered element or `as` component.
 */
export const BASE_STYLES = [
  'display',
  'font',
  'preset',
  'hide',
  'whiteSpace',
  'opacity',
  'transition',
] as const;

/** Tasty's `DIMENSION_STYLES`: style props that size an element. */
export const DIMENSION_STYLES = [
  'width',
  'height',
  ...LOGICAL_SIZE_STYLES,
  'flexBasis',
  'flexGrow',
  'flexShrink',
  'flex',
] as const;

/**
 * Built-in tasty style properties that are always valid as style keys.
 */
export const KNOWN_TASTY_PROPERTIES = new Set([
  'display',
  'font',
  'preset',
  'hide',
  'whiteSpace',
  'opacity',
  'transition',
  'gridArea',
  'order',
  'gridColumn',
  'gridRow',
  'placeSelf',
  'alignSelf',
  'justifySelf',
  'zIndex',
  'margin',
  'inset',
  'position',
  'padding',
  'overflow',
  'scrollbar',
  'textAlign',
  'border',
  'radius',
  'shadow',
  'outline',
  'color',
  'fill',
  'svgFill',
  'fade',
  'image',
  'textTransform',
  'fontWeight',
  'fontStyle',
  'width',
  'height',
  'flexBasis',
  'flexGrow',
  'flexShrink',
  'flex',
  'flow',
  'place',
  'placeItems',
  'placeContent',
  'alignItems',
  'alignContent',
  'justifyItems',
  'justifyContent',
  'align',
  'justify',
  'gap',
  'columnGap',
  'rowGap',
  'gridColumns',
  'gridRows',
  'gridTemplate',
  'gridAreas',
  'recipe',
  'textOverflow',
  'textDecoration',
  'animation',
  'cursor',
  'pointerEvents',
  'userSelect',
  'transform',
  'transformOrigin',
  'filter',
  'backdropFilter',
  'mixBlendMode',
  'objectFit',
  'objectPosition',
  'resize',
  'appearance',
  'listStyle',
  'listStyleType',
  'content',
  'boxSizing',
  'verticalAlign',
  'wordBreak',
  'overflowWrap',
  'hyphens',
  'tabSize',
  'direction',
  'unicodeBidi',
  'writingMode',
  'lineClamp',
  'aspectRatio',
  'contain',
  'container',
  'containerType',
  'containerName',
  'interpolateSize',
  'willChange',
  'isolation',
  'touchAction',
  'scrollBehavior',
  'scrollSnapType',
  'scrollSnapAlign',
  'caretColor',
  'accentColor',
  'colorScheme',
  // Physical scroll shorthands take the padding vocabulary: modifiers, `true`,
  // one value per directional group.
  'scrollMargin',
  'scrollPadding',
  ...LOGICAL_STYLES,
]);

/**
 * Special top-level keys that are valid but not regular style properties.
 *
 * These match the real CSS at-rule names Tasty emits, so they are kebab-case.
 */
export const SPECIAL_STYLE_KEYS = new Set([
  '@keyframes',
  '@property',
  '@font-face',
  '@counter-style',
  '@function',
]);

/**
 * CSS property names, camelCase, derived from `known-css-properties` — the
 * MDN/W3C-sourced dataset stylelint uses for `property-no-unknown`.
 *
 * Generated. Run `pnpm generate:css-properties` after bumping the dataset rather
 * than editing this list; `constants.css-properties.test.ts` fails on drift.
 *
 * Tasty renders any camelCase style key straight through to its kebab-case CSS
 * declaration (`maskSize` -> `mask-size`), so anything absent here is a false
 * positive from `known-property` on valid CSS — which is why the list is derived
 * from data instead of maintained by hand.
 *
 * The dataset also carries at-rule descriptors (`src`, `prefix`, `syntax`,
 * `symbols`), which stylelint keeps. They are left out here: a style rule cannot
 * declare them, so as style keys they render declarations browsers drop, and as
 * JSX props (`<NumberInput prefix="$" />`) they would be read as style values.
 * `@webref/css` says which names are descriptors only; one that is also a
 * property (`fontWeight`, `speakAs`, `size`) stays. Inside an at-rule block
 * nothing validates them: `known-property` exempts every `@`-prefixed key and
 * does not descend.
 */
const DATASET_CSS_PROPERTIES = [
  'accelerator',
  'accentColor',
  'alignContent',
  'alignItems',
  'alignSelf',
  'alignmentBaseline',
  'all',
  'alt',
  'anchorName',
  'anchorScope',
  'animation',
  'animationComposition',
  'animationDelay',
  'animationDirection',
  'animationDuration',
  'animationFillMode',
  'animationIterationCount',
  'animationName',
  'animationPlayState',
  'animationRange',
  'animationRangeEnd',
  'animationRangeStart',
  'animationTimeline',
  'animationTimingFunction',
  'animationTrigger',
  'animationTriggerBehavior',
  'animationTriggerExitRange',
  'animationTriggerExitRangeEnd',
  'animationTriggerExitRangeStart',
  'animationTriggerRange',
  'animationTriggerRangeEnd',
  'animationTriggerRangeStart',
  'animationTriggerTimeline',
  'appRegion',
  'appearance',
  'aspectRatio',
  'audioLevel',
  'azimuth',
  'backdropFilter',
  'backfaceVisibility',
  'background',
  'backgroundAttachment',
  'backgroundBlendMode',
  'backgroundClip',
  'backgroundColor',
  'backgroundImage',
  'backgroundOrigin',
  'backgroundPosition',
  'backgroundPositionX',
  'backgroundPositionY',
  'backgroundRepeat',
  'backgroundRepeatX',
  'backgroundRepeatY',
  'backgroundSize',
  'baselineShift',
  'baselineSource',
  'behavior',
  'blockEllipsis',
  'blockSize',
  'blockStep',
  'blockStepAlign',
  'blockStepInsert',
  'blockStepRound',
  'blockStepSize',
  'bookmarkLabel',
  'bookmarkLevel',
  'bookmarkState',
  'border',
  'borderBlock',
  'borderBlockColor',
  'borderBlockEnd',
  'borderBlockEndColor',
  'borderBlockEndStyle',
  'borderBlockEndWidth',
  'borderBlockStart',
  'borderBlockStartColor',
  'borderBlockStartStyle',
  'borderBlockStartWidth',
  'borderBlockStyle',
  'borderBlockWidth',
  'borderBottom',
  'borderBottomColor',
  'borderBottomLeftRadius',
  'borderBottomRightRadius',
  'borderBottomStyle',
  'borderBottomWidth',
  'borderBoundary',
  'borderCollapse',
  'borderColor',
  'borderEndEndRadius',
  'borderEndStartRadius',
  'borderImage',
  'borderImageOutset',
  'borderImageRepeat',
  'borderImageSlice',
  'borderImageSource',
  'borderImageWidth',
  'borderInline',
  'borderInlineColor',
  'borderInlineEnd',
  'borderInlineEndColor',
  'borderInlineEndStyle',
  'borderInlineEndWidth',
  'borderInlineStart',
  'borderInlineStartColor',
  'borderInlineStartStyle',
  'borderInlineStartWidth',
  'borderInlineStyle',
  'borderInlineWidth',
  'borderLeft',
  'borderLeftColor',
  'borderLeftStyle',
  'borderLeftWidth',
  'borderRadius',
  'borderRight',
  'borderRightColor',
  'borderRightStyle',
  'borderRightWidth',
  'borderSpacing',
  'borderStartEndRadius',
  'borderStartStartRadius',
  'borderStyle',
  'borderTop',
  'borderTopColor',
  'borderTopLeftRadius',
  'borderTopRightRadius',
  'borderTopStyle',
  'borderTopWidth',
  'borderWidth',
  'bottom',
  'boxDecorationBreak',
  'boxShadow',
  'boxSizing',
  'boxSnap',
  'breakAfter',
  'breakBefore',
  'breakInside',
  'bufferedRendering',
  'captionSide',
  'caret',
  'caretAnimation',
  'caretColor',
  'caretShape',
  'chains',
  'clear',
  'clip',
  'clipPath',
  'clipRule',
  'color',
  'colorAdjust',
  'colorInterpolation',
  'colorInterpolationFilters',
  'colorProfile',
  'colorRendering',
  'colorScheme',
  'columnCount',
  'columnFill',
  'columnGap',
  'columnHeight',
  'columnProgression',
  'columnRule',
  'columnRuleBreak',
  'columnRuleColor',
  'columnRuleOutset',
  'columnRuleStyle',
  'columnRuleWidth',
  'columnSpan',
  'columnWidth',
  'columnWrap',
  'columns',
  'contain',
  'containIntrinsicBlockSize',
  'containIntrinsicHeight',
  'containIntrinsicInlineSize',
  'containIntrinsicSize',
  'containIntrinsicWidth',
  'container',
  'containerName',
  'containerType',
  'content',
  'contentVisibility',
  'continue',
  'counterIncrement',
  'counterReset',
  'counterSet',
  'cue',
  'cueAfter',
  'cueBefore',
  'cursor',
  'cx',
  'cy',
  'd',
  'direction',
  'display',
  'displayAlign',
  'dominantBaseline',
  'dynamicRangeLimit',
  'elevation',
  'emptyCells',
  'enableBackground',
  'epubCaptionSide',
  'epubHyphens',
  'epubTextCombine',
  'epubTextEmphasis',
  'epubTextEmphasisColor',
  'epubTextEmphasisStyle',
  'epubTextOrientation',
  'epubTextTransform',
  'epubWordBreak',
  'epubWritingMode',
  'fieldSizing',
  'fill',
  'fillBreak',
  'fillColor',
  'fillImage',
  'fillOpacity',
  'fillOrigin',
  'fillPosition',
  'fillRepeat',
  'fillRule',
  'fillSize',
  'filter',
  'flex',
  'flexBasis',
  'flexDirection',
  'flexFlow',
  'flexGrow',
  'flexShrink',
  'flexWrap',
  'float',
  'floatDefer',
  'floatOffset',
  'floatReference',
  'floodColor',
  'floodOpacity',
  'flow',
  'flowFrom',
  'flowInto',
  'font',
  'fontFamily',
  'fontFeatureSettings',
  'fontKerning',
  'fontLanguageOverride',
  'fontOpticalSizing',
  'fontPalette',
  'fontSize',
  'fontSizeAdjust',
  'fontStretch',
  'fontStyle',
  'fontSynthesis',
  'fontSynthesisPosition',
  'fontSynthesisSmallCaps',
  'fontSynthesisStyle',
  'fontSynthesisWeight',
  'fontVariant',
  'fontVariantAlternates',
  'fontVariantCaps',
  'fontVariantEastAsian',
  'fontVariantEmoji',
  'fontVariantLigatures',
  'fontVariantNumeric',
  'fontVariantPosition',
  'fontVariationSettings',
  'fontWeight',
  'fontWidth',
  'footnoteDisplay',
  'footnotePolicy',
  'forcedColorAdjust',
  'gap',
  'glyphOrientationHorizontal',
  'glyphOrientationVertical',
  'grid',
  'gridArea',
  'gridAutoColumns',
  'gridAutoFlow',
  'gridAutoRows',
  'gridColumn',
  'gridColumnEnd',
  'gridColumnGap',
  'gridColumnStart',
  'gridGap',
  'gridRow',
  'gridRowEnd',
  'gridRowGap',
  'gridRowStart',
  'gridTemplate',
  'gridTemplateAreas',
  'gridTemplateColumns',
  'gridTemplateRows',
  'hangingPunctuation',
  'height',
  'hyphenateCharacter',
  'hyphenateLimitChars',
  'hyphenateLimitLast',
  'hyphenateLimitLines',
  'hyphenateLimitZone',
  'hyphens',
  'imageOrientation',
  'imageRendering',
  'imageResolution',
  'imeMode',
  'initialLetter',
  'initialLetterAlign',
  'initialLetterWrap',
  'inlineSize',
  'inlineSizing',
  'inputFormat',
  'inputSecurity',
  'inset',
  'insetArea',
  'insetBlock',
  'insetBlockEnd',
  'insetBlockStart',
  'insetInline',
  'insetInlineEnd',
  'insetInlineStart',
  'interactivity',
  'interpolateSize',
  'isolation',
  'itemCross',
  'itemDirection',
  'itemFlow',
  'itemPack',
  'itemSlack',
  'itemTrack',
  'itemWrap',
  'justifyContent',
  'justifyItems',
  'justifySelf',
  'kerning',
  'layoutFlow',
  'layoutGrid',
  'layoutGridChar',
  'layoutGridLine',
  'layoutGridMode',
  'layoutGridType',
  'left',
  'letterSpacing',
  'lightingColor',
  'lineBreak',
  'lineClamp',
  'lineFitEdge',
  'lineGrid',
  'lineHeight',
  'lineHeightStep',
  'lineIncrement',
  'linePadding',
  'lineSnap',
  'listStyle',
  'listStyleImage',
  'listStylePosition',
  'listStyleType',
  'margin',
  'marginBlock',
  'marginBlockEnd',
  'marginBlockStart',
  'marginBottom',
  'marginBreak',
  'marginInline',
  'marginInlineEnd',
  'marginInlineStart',
  'marginLeft',
  'marginRight',
  'marginTop',
  'marginTrim',
  'marker',
  'markerEnd',
  'markerKnockoutLeft',
  'markerKnockoutRight',
  'markerMid',
  'markerOffset',
  'markerPattern',
  'markerSegment',
  'markerSide',
  'markerStart',
  'mask',
  'maskBorder',
  'maskBorderMode',
  'maskBorderOutset',
  'maskBorderRepeat',
  'maskBorderSlice',
  'maskBorderSource',
  'maskBorderWidth',
  'maskClip',
  'maskComposite',
  'maskImage',
  'maskMode',
  'maskOrigin',
  'maskPosition',
  'maskPositionX',
  'maskPositionY',
  'maskRepeat',
  'maskSize',
  'maskSourceType',
  'maskType',
  'mathDepth',
  'mathShift',
  'mathStyle',
  'maxBlockSize',
  'maxHeight',
  'maxInlineSize',
  'maxLines',
  'maxWidth',
  'maxZoom',
  'minBlockSize',
  'minHeight',
  'minInlineSize',
  'minIntrinsicSizing',
  'minWidth',
  'minZoom',
  'mixBlendMode',
  'motion',
  'motionOffset',
  'motionPath',
  'motionRotation',
  'navDown',
  'navIndex',
  'navLeft',
  'navRight',
  'navUp',
  'objectFit',
  'objectPosition',
  'objectViewBox',
  'offset',
  'offsetAnchor',
  'offsetBlockEnd',
  'offsetBlockStart',
  'offsetDistance',
  'offsetInlineEnd',
  'offsetInlineStart',
  'offsetPath',
  'offsetPosition',
  'offsetRotate',
  'offsetRotation',
  'opacity',
  'order',
  'orphans',
  'outline',
  'outlineColor',
  'outlineOffset',
  'outlineStyle',
  'outlineWidth',
  'overflow',
  'overflowAnchor',
  'overflowBlock',
  'overflowClipMargin',
  'overflowClipMarginBlock',
  'overflowClipMarginBlockEnd',
  'overflowClipMarginBlockStart',
  'overflowClipMarginBottom',
  'overflowClipMarginInline',
  'overflowClipMarginInlineEnd',
  'overflowClipMarginInlineStart',
  'overflowClipMarginLeft',
  'overflowClipMarginRight',
  'overflowClipMarginTop',
  'overflowInline',
  'overflowWrap',
  'overflowX',
  'overflowY',
  'overlay',
  'overscrollBehavior',
  'overscrollBehaviorBlock',
  'overscrollBehaviorInline',
  'overscrollBehaviorX',
  'overscrollBehaviorY',
  'padding',
  'paddingBlock',
  'paddingBlockEnd',
  'paddingBlockStart',
  'paddingBottom',
  'paddingInline',
  'paddingInlineEnd',
  'paddingInlineStart',
  'paddingLeft',
  'paddingRight',
  'paddingTop',
  'page',
  'pageBreakAfter',
  'pageBreakBefore',
  'pageBreakInside',
  'paintOrder',
  'pause',
  'pauseAfter',
  'pauseBefore',
  'penAction',
  'perspective',
  'perspectiveOrigin',
  'perspectiveOriginX',
  'perspectiveOriginY',
  'pitch',
  'pitchRange',
  'placeContent',
  'placeItems',
  'placeSelf',
  'playDuring',
  'pointerEvents',
  'position',
  'positionAnchor',
  'positionArea',
  'positionTry',
  'positionTryFallbacks',
  'positionTryOptions',
  'positionTryOrder',
  'positionVisibility',
  'printColorAdjust',
  'propertyName',
  'quotes',
  'r',
  'readingFlow',
  'readingOrder',
  'regionFragment',
  'resize',
  'rest',
  'restAfter',
  'restBefore',
  'richness',
  'right',
  'rotate',
  'rowGap',
  'rowRule',
  'rowRuleBreak',
  'rowRuleColor',
  'rowRuleOutset',
  'rowRuleStyle',
  'rowRuleWidth',
  'rubyAlign',
  'rubyMerge',
  'rubyOverhang',
  'rubyPosition',
  'rule',
  'ruleBreak',
  'ruleColor',
  'ruleOutset',
  'rulePaintOrder',
  'ruleStyle',
  'ruleWidth',
  'running',
  'rx',
  'ry',
  'scale',
  'scrollBehavior',
  'scrollInitialTarget',
  'scrollMargin',
  'scrollMarginBlock',
  'scrollMarginBlockEnd',
  'scrollMarginBlockStart',
  'scrollMarginBottom',
  'scrollMarginInline',
  'scrollMarginInlineEnd',
  'scrollMarginInlineStart',
  'scrollMarginLeft',
  'scrollMarginRight',
  'scrollMarginTop',
  'scrollMarkerGroup',
  'scrollPadding',
  'scrollPaddingBlock',
  'scrollPaddingBlockEnd',
  'scrollPaddingBlockStart',
  'scrollPaddingBottom',
  'scrollPaddingInline',
  'scrollPaddingInlineEnd',
  'scrollPaddingInlineStart',
  'scrollPaddingLeft',
  'scrollPaddingRight',
  'scrollPaddingTop',
  'scrollSnapAlign',
  'scrollSnapCoordinate',
  'scrollSnapDestination',
  'scrollSnapMargin',
  'scrollSnapMarginBottom',
  'scrollSnapMarginLeft',
  'scrollSnapMarginRight',
  'scrollSnapMarginTop',
  'scrollSnapPointsX',
  'scrollSnapPointsY',
  'scrollSnapStop',
  'scrollSnapType',
  'scrollSnapTypeX',
  'scrollSnapTypeY',
  'scrollStartTarget',
  'scrollTargetGroup',
  'scrollTimeline',
  'scrollTimelineAxis',
  'scrollTimelineName',
  'scrollbar3dLightColor',
  'scrollbar3dlightColor',
  'scrollbarArrowColor',
  'scrollbarBaseColor',
  'scrollbarColor',
  'scrollbarDarkShadowColor',
  'scrollbarDarkshadowColor',
  'scrollbarFaceColor',
  'scrollbarGutter',
  'scrollbarHighlightColor',
  'scrollbarShadowColor',
  'scrollbarTrackColor',
  'scrollbarWidth',
  'shapeImageThreshold',
  'shapeInside',
  'shapeMargin',
  'shapeOutside',
  'shapeRendering',
  'size',
  'sliderOrientation',
  'snapHeight',
  'solidColor',
  'solidOpacity',
  'spatialNavigationAction',
  'spatialNavigationContain',
  'spatialNavigationFunction',
  'speak',
  'speakAs',
  'speakHeader',
  'speakNumeral',
  'speakPunctuation',
  'speechRate',
  'stopColor',
  'stopOpacity',
  'stress',
  'stringSet',
  'stroke',
  'strokeAlign',
  'strokeAlignment',
  'strokeBreak',
  'strokeColor',
  'strokeDashCorner',
  'strokeDashJustify',
  'strokeDashadjust',
  'strokeDasharray',
  'strokeDashcorner',
  'strokeDashoffset',
  'strokeImage',
  'strokeLinecap',
  'strokeLinejoin',
  'strokeMiterlimit',
  'strokeOpacity',
  'strokeOrigin',
  'strokePosition',
  'strokeRepeat',
  'strokeSize',
  'strokeWidth',
  'supportedColorSchemes',
  'tabSize',
  'tableLayout',
  'textAlign',
  'textAlignAll',
  'textAlignLast',
  'textAnchor',
  'textAutospace',
  'textBox',
  'textBoxEdge',
  'textBoxTrim',
  'textCombineUpright',
  'textDecoration',
  'textDecorationBlink',
  'textDecorationColor',
  'textDecorationLine',
  'textDecorationLineThrough',
  'textDecorationNone',
  'textDecorationOverline',
  'textDecorationSkip',
  'textDecorationSkipBox',
  'textDecorationSkipInk',
  'textDecorationSkipInset',
  'textDecorationSkipSelf',
  'textDecorationSkipSpaces',
  'textDecorationStyle',
  'textDecorationThickness',
  'textDecorationTrim',
  'textDecorationUnderline',
  'textEmphasis',
  'textEmphasisColor',
  'textEmphasisPosition',
  'textEmphasisSkip',
  'textEmphasisStyle',
  'textGroupAlign',
  'textIndent',
  'textJustify',
  'textJustifyTrim',
  'textKashida',
  'textKashidaSpace',
  'textLineThrough',
  'textLineThroughColor',
  'textLineThroughMode',
  'textLineThroughStyle',
  'textLineThroughWidth',
  'textOrientation',
  'textOverflow',
  'textOverline',
  'textOverlineColor',
  'textOverlineMode',
  'textOverlineStyle',
  'textOverlineWidth',
  'textRendering',
  'textShadow',
  'textSizeAdjust',
  'textSpacing',
  'textSpacingTrim',
  'textTransform',
  'textUnderline',
  'textUnderlineColor',
  'textUnderlineMode',
  'textUnderlineOffset',
  'textUnderlinePosition',
  'textUnderlineStyle',
  'textUnderlineWidth',
  'textWrap',
  'textWrapMode',
  'textWrapStyle',
  'timelineScope',
  'top',
  'touchAction',
  'touchActionDelay',
  'transform',
  'transformBox',
  'transformOrigin',
  'transformOriginX',
  'transformOriginY',
  'transformOriginZ',
  'transformStyle',
  'transition',
  'transitionBehavior',
  'transitionDelay',
  'transitionDuration',
  'transitionProperty',
  'transitionTimingFunction',
  'translate',
  'ucAltSkin',
  'ucSkin',
  'unicodeBidi',
  'userSelect',
  'userZoom',
  'vectorEffect',
  'verticalAlign',
  'viewTimeline',
  'viewTimelineAxis',
  'viewTimelineInset',
  'viewTimelineName',
  'viewTransitionClass',
  'viewTransitionGroup',
  'viewTransitionName',
  'viewportFill',
  'viewportFillOpacity',
  'viewportFit',
  'visibility',
  'voiceBalance',
  'voiceDuration',
  'voiceFamily',
  'voicePitch',
  'voiceRange',
  'voiceRate',
  'voiceStress',
  'voiceVolume',
  'volume',
  'whiteSpace',
  'whiteSpaceCollapse',
  'whiteSpaceTrim',
  'widows',
  'width',
  'willChange',
  'wordBreak',
  'wordSpaceTransform',
  'wordSpacing',
  'wordWrap',
  'wrapAfter',
  'wrapBefore',
  'wrapFlow',
  'wrapInside',
  'wrapThrough',
  'writingMode',
  'x',
  'y',
  'zIndex',
  'zoom',
];

/**
 * Properties that ship in browsers or sit in a spec, but have not landed in
 * `known-css-properties` yet. Hand-maintained, and pruned as the dataset catches
 * up — the guard test fails on any entry the dataset already covers.
 */
export const EMERGING_CSS_PROPERTIES = [
  // CSS Borders and Box Decorations 4 — squircles and notched corners, shipped in
  // Chromium 139.
  'cornerShape',
  'cornerTopShape',
  'cornerRightShape',
  'cornerBottomShape',
  'cornerLeftShape',
  'cornerBlockStartShape',
  'cornerBlockEndShape',
  'cornerInlineStartShape',
  'cornerInlineEndShape',
  'cornerTopLeftShape',
  'cornerTopRightShape',
  'cornerBottomRightShape',
  'cornerBottomLeftShape',
  'cornerStartStartShape',
  'cornerStartEndShape',
  'cornerEndStartShape',
  'cornerEndEndShape',
  // The `border-shape` of CSS Borders and Box Decorations 4.
  'borderShape',
  // CSS Gap Decorations 1.
  'columnRuleInset',
  'columnRuleInsetCap',
  'columnRuleInsetCapEnd',
  'columnRuleInsetCapStart',
  'columnRuleInsetEnd',
  'columnRuleInsetJunction',
  'columnRuleInsetJunctionEnd',
  'columnRuleInsetJunctionStart',
  'columnRuleInsetStart',
  'columnRuleVisibilityItems',
  'rowRuleInset',
  'rowRuleInsetCap',
  'rowRuleInsetCapEnd',
  'rowRuleInsetCapStart',
  'rowRuleInsetEnd',
  'rowRuleInsetJunction',
  'rowRuleInsetJunctionEnd',
  'rowRuleInsetJunctionStart',
  'rowRuleInsetStart',
  'rowRuleVisibilityItems',
  'ruleInset',
  'ruleInsetCap',
  'ruleInsetEnd',
  'ruleInsetJunction',
  'ruleInsetStart',
  'ruleOverlap',
  'ruleVisibilityItems',
  // Animation Triggers 1.
  'timelineTrigger',
  'timelineTriggerActivationRange',
  'timelineTriggerActivationRangeEnd',
  'timelineTriggerActivationRangeStart',
  'timelineTriggerActiveRange',
  'timelineTriggerActiveRangeEnd',
  'timelineTriggerActiveRangeStart',
  'timelineTriggerName',
  'timelineTriggerSource',
  'triggerScope',
  // Others that Chromium 159 has.
  'flexLineCount',
  'frameSizing',
  'interestDelay',
  'interestDelayEnd',
  'interestDelayStart',
  'scrollAxisLock',
  'textDecorationInset',
  'textFit',
  'viewTransitionScope',
  'windowDrag',
];

/**
 * Every CSS property `known-property` accepts as a camelCase style key.
 */
export const KNOWN_CSS_PROPERTIES = new Set([
  ...DATASET_CSS_PROPERTIES,
  ...EMERGING_CSS_PROPERTIES,
]);

/**
 * Built-in custom units recognized by the tasty parser.
 */
export const BUILT_IN_UNITS = new Set(['x', 'r', 'cr', 'bw', 'ow', 'sf']);

/**
 * Custom properties that Tasty defines, so they are known whatever the config's
 * `tokens` list says. The scale tokens match their built-in units; style handlers
 * read the rest as bare `var()`s (`radius: 'leaf'`, `preset: 'h1 / strong'`, the
 * font fallbacks, timings).
 */
export const BUILT_IN_CUSTOM_PROPERTIES = new Set([
  '$gap',
  '$radius',
  '$border-width',
  '$outline-width',
  '$transition',
  '$sharp-radius',
  '$bold-font-weight',
  '$font-sans-fallback',
  '$font-mono-fallback',
  // Each `preset` sets it.
  '$icon-size',
  // The color that `color` publishes. `#current` is the keyword instead.
  '$current-color',
]);

/**
 * Standard CSS units (always valid), in lower case. CSS reads them in any.
 */
export const CSS_UNITS = new Set([
  'px',
  'em',
  'rem',
  '%',
  'ch',
  'ex',
  'cap',
  'ic',
  'lh',
  'rlh',
  'rch',
  'rex',
  'rcap',
  'ric',
  'cm',
  'mm',
  'q',
  'in',
  'pt',
  'pc',
  'fr',
  'deg',
  'rad',
  'turn',
  'grad',
  's',
  'ms',
  'dpi',
  'dpcm',
  'dppx',
  ...['', 's', 'l', 'd'].flatMap((size) =>
    ['vw', 'vh', 'vi', 'vb', 'vmin', 'vmax'].map((unit) => size + unit),
  ),
  'cqw',
  'cqh',
  'cqi',
  'cqb',
  'cqmin',
  'cqmax',
]);

/**
 * Properties that accept `true` as a value (means "use default").
 *
 * `fill` has no default color, so Tasty ignores `fill: true` and it stays an
 * error. The runtime guard in `constants.round-trip.test.ts`
 * checks that accepted properties resolve their defaults and fill stays absent.
 */
export const BOOLEAN_TRUE_PROPERTIES = new Set([
  'border',
  'borderTop',
  'borderRight',
  'borderBottom',
  'borderLeft',
  'radius',
  'padding',
  'margin',
  'gap',
  'color',
  'shadow',
  'outline',
  'inset',
  'width',
  'height',
  // `fade: true` falls back to `2x`, which follows `configure({ units })`.
  'fade',
  'hide',
  'preset',
  'font',
  'textOverflow',
  'scrollbar',
  'scrollMargin',
  'scrollPadding',
  // One side has the default of its shorthand.
  ...['padding', 'margin', 'scrollMargin', 'scrollPadding'].flatMap((name) =>
    ['Top', 'Right', 'Bottom', 'Left'].map((side) => name + side),
  ),
  'top',
  'right',
  'bottom',
  'left',
  'columnGap',
  'rowGap',
  'align',
  'alignContent',
  'alignItems',
  'justify',
  'justifyContent',
  'justifyItems',
  'place',
  'placeContent',
  'placeItems',
  'fontStyle',
  // Every enhanced logical *category* carries the same design-system default as
  // its physical counterpart: `1x` for spacing and scroll edges, `0` for inset,
  // `1bw` for border, a reset for the sizes. The limits, such as `minWidth` and
  // `minBlockSize`, have none: `true` removes the limit, and `'initial'` says
  // so.
  ...LOGICAL_SIZE_STYLES,
  ...LOGICAL_SPACING_STYLES,
  ...LOGICAL_BORDER_STYLES,
]);

/** The styles whose value can name the sides or the corners it is for. */
export const DIRECTIONAL_STYLES = new Set<string>([
  'border',
  'borderTop',
  'borderRight',
  'borderBottom',
  'borderLeft',
  'radius',
  'padding',
  'margin',
  'fade',
  'inset',
  'scrollMargin',
  'scrollPadding',
  ...LOGICAL_SPACING_STYLES,
  ...LOGICAL_BORDER_STYLES,
]);

/**
 * Position names a 4-value box maps onto, in source order.
 */
export const BOX_SIDES = ['top', 'right', 'bottom', 'left'] as const;
export const BOX_CORNERS = [
  'top-left',
  'top-right',
  'bottom-right',
  'bottom-left',
] as const;

export interface DirectionalBoxConfig {
  /**
   * The token that marks an unset position — dropping it from the shorthand
   * leaves the emitted CSS unchanged. This is the CSS initial value of the
   * longhand, which is not always `0`: `inset` initialises to `auto`, so a `0`
   * there is a real offset the shorthand must not drop.
   */
  identity: string;
  /** Modifier names for each of the four positions, in source order. */
  positions: readonly string[];
  /**
   * Whether `eslint --fix` may apply the rewrite. False when the rewrite is
   * still an improvement but changes what the browser renders, so a human has
   * to opt in.
   */
  fixable: boolean;
  /**
   * Set when the 4-value form is not interpreted per-position at all, so the
   * current output is wrong rather than merely verbose. Surfaced in the report.
   */
  note?: string;
}

/**
 * Properties whose 4-value box syntax has a directional-shorthand equivalent.
 *
 * `radius` uses corner names rather than sides: a directional modifier
 * addresses the corner *pair* along an edge, so only `top-left` & co. can
 * express a single corner.
 */
export const DIRECTIONAL_BOX: Record<string, DirectionalBoxConfig> = {
  margin: { identity: '0', positions: BOX_SIDES, fixable: true },
  padding: { identity: '0', positions: BOX_SIDES, fixable: true },
  inset: { identity: 'auto', positions: BOX_SIDES, fixable: true },
  radius: { identity: '0', positions: BOX_CORNERS, fixable: true },
  fade: { identity: '0', positions: BOX_SIDES, fixable: true },
  // Four `border` tokens parse as a single border value (width/style/color),
  // not as a box: `border: '0 0 1bw 0'` emits `border: 0 solid …` — no border
  // on any side. The directional form is what the author meant, but applying
  // it changes rendering, so it stays a manual fix.
  border: {
    identity: '0',
    positions: BOX_SIDES,
    fixable: false,
    note: 'four border tokens parse as one border value, so the current style sets no border at all',
  },
};

/**
 * Properties that support a `dock` modifier — pin one edge and span its full
 * length. Lets a 4-value box with a single `identity` side collapse, e.g.
 * `inset: 'auto 0 0 0'` -> `inset: '0 bottom dock'`.
 */
export const DOCK_PROPERTIES = new Set(['inset']);

/**
 * Valid radius shape keywords.
 */
export const RADIUS_SHAPES = new Set(['round', 'ellipse', 'leaf', 'backleaf']);

/**
 * Mapping of native CSS properties to tasty shorthand alternatives.
 * `extensionOnly` reports the key only in an extension layer, where it changes
 * one part of the base: in a complete style the longhand is the intended form.
 */
export const SHORTHAND_MAPPING: Record<
  string,
  {
    property: string;
    hint: string;
    safeFix?: boolean;
    extensionOnly?: boolean;
    /** One side or one limit of `property`, which sets nothing else alone. */
    part?: boolean;
  }
> = {
  backgroundColor: { property: 'fill', hint: "fill: '...'", safeFix: true },
  borderColor: { property: 'border', hint: "border: '...'" },
  borderWidth: { property: 'border', hint: "border: '...'" },
  borderStyle: { property: 'border', hint: "border: '...'" },
  borderTop: { property: 'border', hint: "border: '..., ... top'", part: true },
  borderRight: {
    property: 'border',
    hint: "border: '..., ... right'",
    part: true,
  },
  borderBottom: {
    property: 'border',
    hint: "border: '..., ... bottom'",
    part: true,
  },
  borderLeft: {
    property: 'border',
    hint: "border: '..., ... left'",
    part: true,
  },
  borderRadius: { property: 'radius', hint: "radius: '...'", safeFix: true },
  maxWidth: {
    property: 'width',
    hint: "width: '{min} {size} {max}'",
    part: true,
  },
  minWidth: {
    property: 'width',
    hint: "width: '{min} {size} {max}'",
    part: true,
  },
  maxHeight: {
    property: 'height',
    hint: "height: '{min} {size} {max}'",
    part: true,
  },
  minHeight: {
    property: 'height',
    hint: "height: '{min} {size} {max}'",
    part: true,
  },
  flexDirection: { property: 'flow', hint: "flow: '...'" },
  flexWrap: { property: 'flow', hint: "flow: '...'" },
  flexFlow: { property: 'flow', hint: "flow: '...'" },
  gridAutoFlow: { property: 'flow', hint: "flow: '...'" },
  outlineOffset: { property: 'outline', hint: "outline: '... / offset'" },
  paddingTop: {
    property: 'padding',
    hint: "padding: '..., ... top'",
    part: true,
  },
  paddingRight: {
    property: 'padding',
    hint: "padding: '..., ... right'",
    part: true,
  },
  paddingBottom: {
    property: 'padding',
    hint: "padding: '..., ... bottom'",
    part: true,
  },
  paddingLeft: {
    property: 'padding',
    hint: "padding: '..., ... left'",
    part: true,
  },
  marginTop: { property: 'margin', hint: "margin: '..., ... top'", part: true },
  marginRight: {
    property: 'margin',
    hint: "margin: '..., ... right'",
    part: true,
  },
  marginBottom: {
    property: 'margin',
    hint: "margin: '..., ... bottom'",
    part: true,
  },
  marginLeft: {
    property: 'margin',
    hint: "margin: '..., ... left'",
    part: true,
  },
  fontSize: { property: 'preset', hint: "preset: '...'" },
  fontWeight: {
    property: 'preset',
    hint: "preset: 'name / strong' (with strong modifier)",
  },
  // No preset reproduces an arbitrary line height (`tight` is `1em`, `normal`
  // is `normal`), every preset also sets the font size, family, weight and the
  // rest, and Tasty's preset handler lets `lineHeight` override the preset's.
  lineHeight: {
    property: 'preset',
    hint: "preset: 'name / tight' (with tight modifier)",
    extensionOnly: true,
  },
  boxShadow: { property: 'shadow', hint: "shadow: '...'" },
  backgroundImage: { property: 'image', hint: "image: '...'" },
  fontFamily: { property: 'font', hint: "font: '...'" },
  fontStyle: {
    property: 'preset',
    hint: "preset: 'name / italic' (with italic modifier)",
  },
  letterSpacing: { property: 'preset', hint: "preset: '...'" },
  textTransform: { property: 'preset', hint: "preset: '...'" },
  flexGap: { property: 'gap', hint: "gap: '...'" },
  // The `gap` handler reads both longhands, so next to `gap` one overrides its
  // part, but `gap: '{row} {column}'` is the form to write. The
  // rule skips `columnGap` in a multi-column layout: there `gap` would become
  // margins on the children.
  rowGap: { property: 'gap', hint: "gap: '{row} {column}'" },
  columnGap: { property: 'gap', hint: "gap: '{row} {column}'" },
  scrollbarWidth: { property: 'scrollbar', hint: "scrollbar: '...'" },
  scrollbarColor: { property: 'scrollbar', hint: "scrollbar: '...'" },
  scrollbarGutter: { property: 'scrollbar', hint: "scrollbar: '...'" },
  gridTemplateColumns: {
    property: 'gridColumns',
    hint: "gridColumns: '...'",
  },
  gridTemplateRows: { property: 'gridRows', hint: "gridRows: '...'" },
  gridTemplateAreas: { property: 'gridAreas', hint: "gridAreas: '...'" },
  top: { property: 'inset', hint: "inset: '..., ... top'", part: true },
  right: { property: 'inset', hint: "inset: '..., ... right'", part: true },
  bottom: { property: 'inset', hint: "inset: '..., ... bottom'", part: true },
  left: { property: 'inset', hint: "inset: '..., ... left'", part: true },
  outlineColor: { property: 'outline', hint: "outline: '...'" },
  outlineWidth: { property: 'outline', hint: "outline: '...'" },
  outlineStyle: { property: 'outline', hint: "outline: '...'" },
  lineClamp: {
    property: 'textOverflow',
    hint: "textOverflow: 'ellipsis / {lines}'",
  },

  // --- Native logical CSS -> the enhanced Tasty logical style. ---
  //
  // These mirror the physical rows above one for one. The enhanced behaviour is
  // on the `<axis><Category>` names, and `paddingBlock` is a plain CSS
  // declaration with no category default: the rename is the same advice as
  // `paddingTop` -> `padding: '... top'`, not a new opinion.
  //
  // Only the axis shorthands carry `safeFix`. `paddingBlock: '1x 2x'` and
  // `blockPadding: '1x 2x'` both emit `padding-block: 1x 2x`, so the key rename
  // is the whole edit — `constants.round-trip.test.ts` asserts that against the
  // installed runtime rather than trusting this comment. An edge longhand needs
  // a `start`/`end` modifier added to the value, and a `border-*` rename also
  // gains the style/colour defaults `border-block` never had (`border-block:
  // 1bw` renders nothing at all), so those stay report-only.
  paddingBlock: {
    property: 'blockPadding',
    hint: "blockPadding: '...'",
    safeFix: true,
  },
  paddingBlockStart: {
    property: 'blockPadding',
    hint: "blockPadding: '..., ... start'",
    part: true,
  },
  paddingBlockEnd: {
    property: 'blockPadding',
    hint: "blockPadding: '..., ... end'",
    part: true,
  },
  paddingInline: {
    property: 'inlinePadding',
    hint: "inlinePadding: '...'",
    safeFix: true,
  },
  paddingInlineStart: {
    property: 'inlinePadding',
    hint: "inlinePadding: '..., ... start'",
    part: true,
  },
  paddingInlineEnd: {
    property: 'inlinePadding',
    hint: "inlinePadding: '..., ... end'",
    part: true,
  },
  marginBlock: {
    property: 'blockMargin',
    hint: "blockMargin: '...'",
    safeFix: true,
  },
  marginBlockStart: {
    property: 'blockMargin',
    hint: "blockMargin: '..., ... start'",
    part: true,
  },
  marginBlockEnd: {
    property: 'blockMargin',
    hint: "blockMargin: '..., ... end'",
    part: true,
  },
  marginInline: {
    property: 'inlineMargin',
    hint: "inlineMargin: '...'",
    safeFix: true,
  },
  marginInlineStart: {
    property: 'inlineMargin',
    hint: "inlineMargin: '..., ... start'",
    part: true,
  },
  marginInlineEnd: {
    property: 'inlineMargin',
    hint: "inlineMargin: '..., ... end'",
    part: true,
  },
  insetBlock: {
    property: 'blockInset',
    hint: "blockInset: '...'",
    safeFix: true,
  },
  insetBlockStart: {
    property: 'blockInset',
    hint: "blockInset: '..., ... start'",
    part: true,
  },
  insetBlockEnd: {
    property: 'blockInset',
    hint: "blockInset: '..., ... end'",
    part: true,
  },
  insetInline: {
    property: 'inlineInset',
    hint: "inlineInset: '...'",
    safeFix: true,
  },
  insetInlineStart: {
    property: 'inlineInset',
    hint: "inlineInset: '..., ... start'",
    part: true,
  },
  insetInlineEnd: {
    property: 'inlineInset',
    hint: "inlineInset: '..., ... end'",
    part: true,
  },
  scrollMarginBlock: {
    property: 'blockScrollMargin',
    hint: "blockScrollMargin: '...'",
    safeFix: true,
  },
  scrollMarginBlockStart: {
    property: 'blockScrollMargin',
    hint: "blockScrollMargin: '..., ... start'",
    part: true,
  },
  scrollMarginBlockEnd: {
    property: 'blockScrollMargin',
    hint: "blockScrollMargin: '..., ... end'",
    part: true,
  },
  scrollMarginInline: {
    property: 'inlineScrollMargin',
    hint: "inlineScrollMargin: '...'",
    safeFix: true,
  },
  scrollMarginInlineStart: {
    property: 'inlineScrollMargin',
    hint: "inlineScrollMargin: '..., ... start'",
    part: true,
  },
  scrollMarginInlineEnd: {
    property: 'inlineScrollMargin',
    hint: "inlineScrollMargin: '..., ... end'",
    part: true,
  },
  scrollPaddingBlock: {
    property: 'blockScrollPadding',
    hint: "blockScrollPadding: '...'",
    safeFix: true,
  },
  scrollPaddingBlockStart: {
    property: 'blockScrollPadding',
    hint: "blockScrollPadding: '..., ... start'",
    part: true,
  },
  scrollPaddingBlockEnd: {
    property: 'blockScrollPadding',
    hint: "blockScrollPadding: '..., ... end'",
    part: true,
  },
  scrollPaddingInline: {
    property: 'inlineScrollPadding',
    hint: "inlineScrollPadding: '...'",
    safeFix: true,
  },
  scrollPaddingInlineStart: {
    property: 'inlineScrollPadding',
    hint: "inlineScrollPadding: '..., ... start'",
    part: true,
  },
  scrollPaddingInlineEnd: {
    property: 'inlineScrollPadding',
    hint: "inlineScrollPadding: '..., ... end'",
    part: true,
  },
  borderBlock: { property: 'blockBorder', hint: "blockBorder: '...'" },
  borderBlockColor: { property: 'blockBorder', hint: "blockBorder: '...'" },
  borderBlockWidth: { property: 'blockBorder', hint: "blockBorder: '...'" },
  borderBlockStyle: { property: 'blockBorder', hint: "blockBorder: '...'" },
  borderBlockStart: {
    property: 'blockBorder',
    hint: "blockBorder: '..., ... start'",
    part: true,
  },
  borderBlockEnd: {
    property: 'blockBorder',
    hint: "blockBorder: '..., ... end'",
    part: true,
  },
  borderInline: { property: 'inlineBorder', hint: "inlineBorder: '...'" },
  borderInlineColor: { property: 'inlineBorder', hint: "inlineBorder: '...'" },
  borderInlineWidth: { property: 'inlineBorder', hint: "inlineBorder: '...'" },
  borderInlineStyle: { property: 'inlineBorder', hint: "inlineBorder: '...'" },
  borderInlineStart: {
    property: 'inlineBorder',
    hint: "inlineBorder: '..., ... start'",
    part: true,
  },
  borderInlineEnd: {
    property: 'inlineBorder',
    hint: "inlineBorder: '..., ... end'",
    part: true,
  },
  minBlockSize: {
    property: 'blockSize',
    hint: "blockSize: '{min} {size} {max}'",
    part: true,
  },
  maxBlockSize: {
    property: 'blockSize',
    hint: "blockSize: '{min} {size} {max}'",
    part: true,
  },
  minInlineSize: {
    property: 'inlineSize',
    hint: "inlineSize: '{min} {size} {max}'",
    part: true,
  },
  maxInlineSize: {
    property: 'inlineSize',
    hint: "inlineSize: '{min} {size} {max}'",
    part: true,
  },
};

/**
 * CSS shorthands whose *longhands* are the preferred Tasty form — the reverse
 * of `SHORTHAND_MAPPING`.
 *
 * `flex` is lossy in a way the longhands are not: it resets the two components
 * you did not write to values that are not their CSS initial. `flex: '0'`
 * expands to `flex-grow: 0; flex-shrink: 1; flex-basis: 0%`, so it cannot
 * express "do not shrink" (`flexShrink: 0`) at all, and it silently changes
 * `flex-basis`. Writing the longhands keeps each component independent, which
 * also lets them carry separate state maps.
 */
export const LONGHAND_MAPPING: Record<
  string,
  { longhands: string[]; hint: string }
> = {
  flex: {
    longhands: ['flexGrow', 'flexShrink', 'flexBasis'],
    hint: 'flexGrow / flexShrink / flexBasis',
  },
};

/**
 * CSS transition property names mapped to Tasty semantic transition names.
 */
export const TRANSITION_SEMANTIC_MAPPING: Record<string, string> = {
  backgroundColor: 'fill',
  'background-color': 'fill',
  backgroundImage: 'image',
  'background-image': 'image',
  borderRadius: 'radius',
  'border-radius': 'radius',
  borderColor: 'border',
  'border-color': 'border',
  borderWidth: 'border',
  'border-width': 'border',
  borderStyle: 'border',
  'border-style': 'border',
  boxShadow: 'shadow',
  'box-shadow': 'shadow',
  outlineColor: 'outline',
  'outline-color': 'outline',
  outlineWidth: 'outline',
  'outline-width': 'outline',
  outlineOffset: 'outline',
  'outline-offset': 'outline',
  fontSize: 'preset',
  'font-size': 'preset',
  lineHeight: 'preset',
  'line-height': 'preset',
  letterSpacing: 'preset',
  'letter-spacing': 'preset',
};

/**
 * Known preset modifiers, mirroring Tasty's preset handler. `normal` sets
 * `line-height: normal`.
 */
export const PRESET_MODIFIERS = new Set([
  'strong',
  'bold',
  'italic',
  'icon',
  'tight',
  'normal',
]);

/**
 * Libraries whose functions and `styles` props take plain CSS, which a file can
 * use next to Tasty. `tastyle migrate` has the same list.
 */
export const CSS_LIBRARY =
  /^(?:@(?:chakra-ui|compiled|emotion|fluentui|griffel|linaria|mantine|material-ui|mui|pandacss|stitches|stylexjs|theme-ui|vanilla-extract)\/|styled-|(?:antd|aphrodite|goober|jss|react-jss|react-native|react-select|theme-ui|tss-react)(?:\/|$))/;

/**
 * The entries of Tasty's packages that export a function which takes styles.
 */
export const DEFAULT_IMPORT_SOURCES = [
  '@tastyle/react',
  '@tastyle/core',
  '@tastyle/compiler/static',
  '@tastyle/compiler/zero',
];

/**
 * Where the types of styles come from. An app lists only the first; a project
 * without React has the second.
 */
export const TASTY_MODULES = ['@tastyle/react', '@tastyle/core'];

/**
 * What `@media(…)` can ask about: the media features of `@webref/css`, and
 * `device-posture`, which only MDN has. A size can be compared, `w < 600px`,
 * and takes `min-` and `max-`. The others have a word as the value.
 */
export const MEDIA_FEATURES = {
  sizes: new Set([
    'width',
    'height',
    'aspect-ratio',
    'resolution',
    'color',
    'color-index',
    'monochrome',
    'horizontal-viewport-segments',
    'vertical-viewport-segments',
    'device-width',
    'device-height',
    'device-aspect-ratio',
    'front-limit',
  ]),
  words: new Set([
    'any-hover',
    'any-pointer',
    'color-gamut',
    'device-posture',
    'display-mode',
    'display-state',
    'dynamic-range',
    'environment-blending',
    'forced-colors',
    'grid',
    'hover',
    'inverted-colors',
    'nav-controls',
    'orientation',
    'overflow-block',
    'overflow-inline',
    'pointer',
    'prefers-bold-text',
    'prefers-color-scheme',
    'prefers-contrast',
    'prefers-reduced-data',
    'prefers-reduced-motion',
    'prefers-reduced-transparency',
    'resizable',
    'scan',
    'scripting',
    'shape',
    'ua-color-scheme',
    'update',
    'video-color-gamut',
    'video-dynamic-range',
  ]),
};

/** What `@(…)` can ask about the size of a container. */
export const CONTAINER_FEATURES = {
  sizes: new Set([
    'width',
    'height',
    'inline-size',
    'block-size',
    'aspect-ratio',
  ]),
  words: new Set(['orientation']),
};

/**
 * Known CSS pseudo-classes: every standard element pseudo-class in MDN's
 * browser-compat-data (`css.selectors`), plus the Selectors Level 4 ones it
 * does not list yet (`:local-link`, `:target-within`, `:blank`, `:current`).
 * Functional pseudo-classes are listed by name, so `:dir` covers `:dir(rtl)`.
 * The `@page` pseudo-classes (`:first`, `:left`, `:right`) never match elements.
 */
export const KNOWN_PSEUDO_CLASSES = new Set([
  // User action
  ':hover',
  ':active',
  ':focus',
  ':focus-visible',
  ':focus-within',
  // Location
  ':any-link',
  ':link',
  ':visited',
  ':local-link',
  ':target',
  ':target-within',
  ':target-current',
  ':target-before',
  ':target-after',
  ':scope',
  // Linguistic
  ':dir',
  ':lang',
  // Input
  ':autofill',
  ':enabled',
  ':disabled',
  ':read-only',
  ':read-write',
  ':placeholder-shown',
  ':default',
  ':checked',
  ':indeterminate',
  ':blank',
  ':valid',
  ':invalid',
  ':user-valid',
  ':user-invalid',
  ':in-range',
  ':out-of-range',
  ':required',
  ':optional',
  // Element display state
  ':open',
  ':popover-open',
  ':modal',
  ':fullscreen',
  ':picture-in-picture',
  // Media resource state
  ':playing',
  ':paused',
  ':seeking',
  ':buffering',
  ':stalled',
  ':muted',
  ':volume-locked',
  // Time-dimensional
  ':current',
  ':past',
  ':future',
  // Tree-structural
  ':root',
  ':empty',
  ':first-child',
  ':last-child',
  ':only-child',
  ':first-of-type',
  ':last-of-type',
  ':only-of-type',
  ':nth-child',
  ':nth-last-child',
  ':nth-of-type',
  ':nth-last-of-type',
  ':heading',
  // Logical combinations
  ':is',
  ':not',
  ':where',
  ':has',
  // Custom elements and shadow DOM
  ':defined',
  ':state',
  ':host',
  ':host-context',
  ':has-slotted',
  // View transitions, interest invokers, navigation and WebXR
  ':active-view-transition',
  ':active-view-transition-type',
  ':interest-source',
  ':interest-target',
  ':navigation-source',
  ':xr-overlay',
  // Pseudo-elements
  '::before',
  '::after',
  '::placeholder',
  '::selection',
  '::first-line',
  '::first-letter',
  '::marker',
  '::backdrop',
]);

/**
 * Color tokens Tasty provides without any project configuration, so they are
 * always defined whatever the config's `tokens` list says.
 *
 * `#current` compiles to the `currentcolor` keyword, `#clear` is a default
 * replace token for `transparent`, and the rest are registered as default
 * `@property` rules (`#white`, `#black`, and `#border`/`#outline`, which fall
 * back to `currentcolor`). `prefer-custom-property-syntax` rewrites
 * `transparent` / `currentColor` to `#clear` / `#current`, so both must stay here.
 */
export const BUILT_IN_COLOR_TOKENS = new Set([
  '#current',
  '#clear',
  '#white',
  '#black',
  '#border',
  '#outline',
]);

/**
 * Properties that accept color values. Used to scope named-color checks so
 * string properties like `content` or `cursor` don't false-positive.
 */
export const COLOR_BEARING_PROPERTIES = new Set<string>([
  // Tasty enhanced properties
  'fill',
  'svgFill',
  'color',
  'caretColor',
  'accentColor',
  'shadow',
  'border',
  'blockBorder',
  'inlineBorder',
  'outline',
  'fade',
  // CSS background
  'background',
  'backgroundColor',
  // CSS border colors
  'borderColor',
  'borderTopColor',
  'borderRightColor',
  'borderBottomColor',
  'borderLeftColor',
  // CSS logical border colors — the `block`/`inline` counterparts of the four
  // above, which a writing-mode-aware codebase reaches for just as often.
  'borderBlockColor',
  'borderBlockStartColor',
  'borderBlockEndColor',
  'borderInlineColor',
  'borderInlineStartColor',
  'borderInlineEndColor',
  // CSS shadows
  'boxShadow',
  'textShadow',
  // CSS text decoration
  'textDecorationColor',
  // CSS outline / misc
  'outlineColor',
  'scrollbarColor',
  'columnRuleColor',
  // SVG
  'stroke',
  'stopColor',
  'floodColor',
  'lightingColor',
]);
