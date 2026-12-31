/**
 * What `@tenphi/tasty` exported and v4 does not, by what to use now.
 * `tests/migrate-exports.test.ts` compares it with both.
 */
const INTERNAL = 'was internal and has no replacement';
const OF_DEBUG = 'was a type of tastyDebug and has no replacement';

const BY_REPLACEMENT = {
  'call configure({ states }) before the first styles are made': [
    'setGlobalPredefinedStates',
  ],
  'read inspectConfig().states': ['getGlobalPredefinedStates'],
  'read inspectConfig().replaceTokens': ['getGlobalPredefinedTokens'],
  'read inspectConfig().recipes, which is {} where this was null': [
    'getGlobalRecipes',
  ],
  'read inspectConfig().keyframes, which is {} where this was null': [
    'getGlobalKeyframes',
  ],
  'read inspectConfig().fontFaces, which is {} where this was null': [
    'getGlobalFontFaces',
  ],
  'read inspectConfig().counterStyles, which is {} where this was null': [
    'getGlobalCounterStyles',
  ],
  'read inspectConfig().cssFunctions, which is {} where this was null': [
    'getGlobalFunctions',
  ],
  'check Object.keys(inspectConfig().recipes).length > 0': ['hasGlobalRecipes'],
  'check Object.keys(inspectConfig().keyframes).length > 0': [
    'hasGlobalKeyframes',
  ],
  'read inspectConfig().units': ['CUSTOM_UNITS'],
  'read inspectConfig().namePrefix': ['getNamePrefix'],
  "write 't'": ['DEFAULT_NAME_PREFIX'],
  'use parseStyle(), with the units and functions in configure()': [
    'StyleParser',
    'getGlobalParser',
  ],
  "read parseColor('#name.5').color": ['color'],
  'read parseColor(value).color, which gives other colors as they are, not null':
    ['resolveFunctionColor'],
  'use the tokens prop': ['processTokens'],
  'use configure({ plugins: [okhslPlugin()] })': ['okhslFunction'],
  'use configure({ plugins: [okhstPlugin()] })': ['okhstFunction'],
  'use the functions, such as inject(), getCSSText() and cleanup()': [
    'injector',
  ],
  "use the browser's DevTools or getCSSTextForNode(element) for inspect() and css(element), getCSSText() for css('all') and gc({ force: true }) for cleanup(). The others have no replacement, so remove install(), summary(), chunks(), cache() and help()":
    ['tastyDebug'],
  [OF_DEBUG]: [
    'CacheMetrics',
    'CacheStatus',
    'ChunkBreakdown',
    'CSSOptions',
    'DebugChunkInfo',
    'DebugOptions',
    'InspectResult',
    'Summary',
  ],
  'use computeStyles() in every render': ['touch'],
  'use resetConfig()': ['resetStyleBatch'],
  "check process.env.NODE_ENV === 'test'": ['isTestEnvironment'],
  'read Component.displayName || Component.name. That works for functions: a tag, memo() and forwardRef() have no name':
    ['getDisplayName'],
  'did nothing: remove it': ['ColorSpace'],
  'use FunctionOptions': ['UseFunctionOptions'],
  'use PropertyOptions': ['UsePropertyOptions'],
  'use ReturnType<typeof defineHandler>': ['AnyStyleHandler'],
  'write Pick<Styles, (typeof INNER_STYLES)[number]>': ['InnerStyleProps'],
  'write Pick<Styles, (typeof BLOCK_INNER_STYLES)[number]>': [
    'BlockInnerStyleProps',
  ],
  'write Pick<Styles, (typeof BLOCK_OUTER_STYLES)[number]>': [
    'BlockOuterStyleProps',
  ],
  'write () => void': ['DisposeFunction'],
  [INTERNAL]: [
    'APPEARANCE_CHUNK_STYLES',
    'categorizeStyleKeys',
    'CHUNK_NAMES',
    'chunkSheetRegistry',
    'ChunkSheetRegistry',
    'createStateParserContext',
    'createStaticStyle',
    'DEFAULT_ZERO_NAME_PREFIX',
    'DIMENSION_CHUNK_STYLES',
    'DIRECTIONS',
    'DISPLAY_CHUNK_STYLES',
    'filterMods',
    'FONT_CHUNK_STYLES',
    'getNamedColorHex',
    'getRgbValuesFromRgbaString',
    'hasStylesGenerated',
    'hexToRgb',
    'holdKeyframes',
    'hslToRgbValues',
    'isConfigLocked',
    'isStaticStyle',
    'LAYOUT_CHUNK_STYLES',
    'normalizeColorTokenValue',
    'ownKeyframes',
    'parseStateKey',
    'POSITION_CHUNK_STYLES',
    'SheetManager',
    'stringifyStyles',
    'strToRgb',
    'STYLE_TO_CHUNK',
    // Types
    'AtRuleContext',
    'ChunkInfo',
    'ChunkName',
    'ConditionNode',
    'InjectionMode',
    'KeyframesCacheEntry',
    'KeyframesInfo',
    'NotSelector',
    'NoType',
    'ParsedAdvancedState',
    'ParserOptions',
    'ParseStateKeyOptions',
    'QueuedWrite',
    'RootRegistry',
    'RuleInfo',
    'Selector',
    'SheetInfo',
    'StateParserContext',
    'StyleMap',
    'StyleRule',
    'StyleUsage',
    'SuffixForSelector',
  ],
};

/** Name → what to use in its place. */
export const REMOVED_EXPORTS = new Map(
  Object.entries(BY_REPLACEMENT).flatMap(([replacement, names]) =>
    names.map((name) => [name, replacement]),
  ),
);

/** Names that other code has too, so a comment with one says nothing. */
const COMMON =
  /^(color|ColorSpace|DisposeFunction|getDisplayName|injector|isTestEnvironment|touch)$/;

/** The names that a text can only have from Tasty, and that have a replacement. */
export const REMOVED_NAME = new RegExp(
  `\\b(${[...REMOVED_EXPORTS]
    .filter(
      ([name, use]) =>
        ![INTERNAL, OF_DEBUG].includes(use) && !COMMON.test(name),
    )
    .map(([name]) => name)
    .join('|')})\\b`,
  'g',
);

/**
 * What to use in place of an export of an entry of Tasty 3. Undefined when v4
 * still has it.
 */
export function replacementOf(name, entry) {
  // The other entries still have this one.
  if (name === 'mergeStyles' && entry === '@tenphi/tasty/static') {
    return 'use tastyStatic(base, styles)';
  }
  return REMOVED_EXPORTS.get(name);
}
