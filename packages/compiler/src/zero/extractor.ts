import { createHash } from 'crypto';

import type {
  CounterStyleDescriptors,
  FontFaceInput,
  FunctionDefinition,
  KeyframesSteps,
  PropertyDefinition,
  StyleResult,
  Styles,
} from '@tastyle/core';
import {
  applyKeyframeNames,
  categorizeStyleKeys,
  createPropertyGraph,
  DEFAULT_PROPERTIES,
  DEFAULT_ZERO_NAME_PREFIX,
  formatAtRules,
  formatKeyframesCSS,
  formatKeyframesSteps,
  formatPropertyRule,
  formatPropertyTypes,
  formatWeakRule,
  generateChunkCacheKey,
  getAnimatedRules,
  getEffectiveDefinition,
  getFunctionsKey,
  getUsedKeyframes,
  hasPropertyType,
  indexPropertiesByName,
  inferPropertyTypes,
  makeClassName,
  makeKeyframeName,
  renderStyles,
  renderStylesForChunk,
  resolveRecipesWith,
  validateNamePrefix,
} from '@tastyle/core/internal/build';
import type { Configured, PropertyGraph } from '@tastyle/core/internal/build';

import type { ResolvedZeroConfig } from './config';
import {
  getActiveZeroConfig,
  reapplyZeroConfig,
  setActiveZeroConfig,
} from './config';

export interface ExtractedChunk {
  className: string;
  css: string;
}

export interface ExtractedSelector {
  selector: string;
  css: string;
}

export interface ExtractedKeyframes {
  name: string;
  css: string;
}

interface KeyframesExtractionResult {
  /** Keyframes to inject (deduplicated by content) */
  keyframes: ExtractedKeyframes[];
  /** Map from original animation name to canonical name (for replacement) */
  nameMap: Map<string, string>;
}

/**
 * Module-level prefix used by the zero-runtime extractor.
 * Defaults to `'ts'` so static classes never collide with the runtime
 * `'t'` classes when both are loaded on the same page. Override via
 * `setExtractorNamePrefix()` from the Babel plugin so user config flows
 * into the extractor.
 */
let currentNamePrefix: string = DEFAULT_ZERO_NAME_PREFIX;

/**
 * Set the prefix used by the zero-runtime extractor.
 * Called by the Babel plugin after resolving user config so that
 * generated class and keyframe names match the user's configuration.
 */
export function setExtractorNamePrefix(prefix: string): void {
  validateNamePrefix(prefix);
  currentNamePrefix = prefix;
}

/**
 * The hash in a generated name. It has 8 digits, and 6 in `@tenphi/tasty` 3, so
 * the same styles have another name when both are on one page.
 */
function hashContent(content: string): string {
  return createHash('md5').update(content).digest('hex').slice(0, 8);
}

/**
 * Generate a deterministic className from a cache key using content hash.
 * This ensures the same styles always produce the same className,
 * regardless of build order or incremental compilation.
 */
function generateClassName(cacheKey: string): string {
  return makeClassName(currentNamePrefix, hashContent(cacheKey));
}

/**
 * The configuration set through `/zero` `configure()`, applied to the engine
 * again if something else replaced it since (the state is process-wide).
 * The Babel plugin applies and passes its own, and uses the internal
 * extractors that skip this.
 */
function applyActiveConfig(): ResolvedZeroConfig | null {
  const active = getActiveZeroConfig();
  if (!active) return null;

  const applied = reapplyZeroConfig(active);
  if (applied !== active) {
    setActiveZeroConfig(applied);
    setExtractorNamePrefix(
      applied.source.namePrefix ?? DEFAULT_ZERO_NAME_PREFIX,
    );
  }
  return applied;
}

/**
 * Extract styles using chunking (for className mode).
 * Returns multiple classes, one per chunk.
 */
export function extractStylesWithChunks(styles: Styles): ExtractedChunk[] {
  const config = applyActiveConfig();
  return extractChunks(
    config ? resolveRecipesWith(styles, config.normalized.recipes) : styles,
  );
}

/**
 * Chunked class extraction against whatever configuration is applied.
 *
 * @param nameMap - The emitted name of each keyframes that the styles animate
 */
export function extractChunks(
  styles: Styles,
  nameMap?: Map<string, string>,
): ExtractedChunk[] {
  const chunks: ExtractedChunk[] = [];

  // Categorize style keys into chunks
  const chunkMap = categorizeStyleKeys(styles as Record<string, unknown>);

  for (const [chunkName, chunkStyleKeys] of chunkMap) {
    if (chunkStyleKeys.length === 0) continue;

    // Generate cache key for this chunk (used for className hash)
    const baseKey = generateChunkCacheKey(styles, chunkName, chunkStyleKeys);

    // Render styles for this chunk
    const renderResult = renderStylesForChunk(
      styles,
      chunkName,
      chunkStyleKeys,
      baseKey,
    );

    if (renderResult.rules.length === 0) continue;

    // The keyframes are not in the styles of a chunk, but the class depends on
    // their emitted names, which stand for the steps.
    const { rules, cacheKey } = applyKeyframeNames(
      renderResult.rules,
      nameMap,
      baseKey,
    );
    const className = generateClassName(cacheKey);
    const selector = `.${className}.${className}`;

    // Format CSS
    const css = formatRulesToCSS(rules, selector);

    chunks.push({ className, css });
  }

  return chunks;
}

/**
 * Extract styles for a specific selector (for global/selector mode).
 * Returns a single CSS block, led by the `@keyframes` its rules animate.
 */
export function extractStylesForSelector(
  selector: string,
  styles: Styles,
): ExtractedSelector {
  const config = applyActiveConfig();
  const css = extractSelectorCSS(
    selector,
    config ? resolveRecipesWith(styles, config.normalized.recipes) : styles,
    config?.normalized.keyframes,
  );

  return { selector, css };
}

/**
 * Selector-mode CSS with the `@keyframes` its rules animate — local ones and
 * the given global ones — under hashed names the rules are rewritten to.
 */
export function extractSelectorCSS(
  selector: string,
  styles: Styles,
  globalKeyframes?: Record<string, KeyframesSteps> | null,
): string {
  const { keyframes, nameMap } = extractKeyframesFromStyles(
    styles,
    globalKeyframes,
  );

  return [
    ...keyframes.map((kf) => kf.css),
    renderSelectorCSS(selector, styles, nameMap),
  ].join('\n\n');
}

/**
 * Selector-mode rules alone, for callers that emit the keyframes themselves.
 */
export function renderSelectorCSS(
  selector: string,
  styles: Styles,
  nameMap: Map<string, string>,
): string {
  // renderStyles with selector returns StyleResult[] with selectors already applied
  const rules = renderStyles(styles, selector);
  // Format without re-prefixing - rules already have the full selector
  return formatRulesDirectly(applyKeyframeNames(rules, nameMap).rules);
}

/**
 * Format StyleResult[] to CSS string.
 * Prefixes each rule's selector with the base selector.
 * Used for chunked styles where rules have relative selectors.
 */
function formatRulesToCSS(rules: StyleResult[], baseSelector: string): string {
  return rules
    .map((rule) => {
      // `renderStyles()` joins the selectors of OR conditions with `|||`.
      const selectorParts = rule.selector.split('|||');

      // Prefix each selector part with the base selector
      const fullSelector = selectorParts
        .map((part) => {
          // Build selector: [rootPrefix] baseSelector[part]
          let selector: string;

          // If part is empty, just use base selector
          if (!part) {
            selector = baseSelector;
          } else if (part.startsWith(':') || part.startsWith('[')) {
            // If part starts with a pseudo-class or pseudo-element, append to base
            selector = `${baseSelector}${part}`;
          } else if (
            part.startsWith('>') ||
            part.startsWith('+') ||
            part.startsWith('~')
          ) {
            // If part starts with >, +, ~ combinator, append with space
            selector = `${baseSelector}${part}`;
          } else {
            // Otherwise, combine base with part
            selector = `${baseSelector}${part}`;
          }

          // Prepend rootPrefix if present (for @root() states)
          if (rule.rootPrefix) {
            selector = `${rule.rootPrefix} ${selector}`;
          }

          return selector;
        })
        .join(', ');

      return formatRule(fullSelector, rule);
    })
    .join('\n\n');
}

/** The CSS of one rule for its full selector, inside its at-rules. */
function formatRule(selector: string, rule: StyleResult): string {
  const declarations = rule.startingStyle
    ? `@starting-style { ${rule.declarations} }`
    : rule.declarations;
  let css = `${selector} { ${declarations} }`;

  // The first at-rule is the outer one.
  for (const atRule of [...(rule.atRules ?? [])].reverse()) {
    css = `${atRule} {\n  ${css}\n}`;
  }

  return css;
}

/**
 * Format StyleResult[] to CSS string directly without prefixing.
 * Used for global styles where rules already have the full selector.
 */
function formatRulesDirectly(rules: StyleResult[]): string {
  return rules
    .map((rule) => {
      // Prepend rootPrefix if present (for @root() states)
      const selector = rule.rootPrefix
        ? `${rule.rootPrefix} ${rule.selector}`
        : rule.selector;

      return formatRule(selector, rule);
    })
    .join('\n\n');
}

/**
 * Generate a deterministic keyframes name from content hash.
 * This ensures the same keyframes content always produces the same name,
 * enabling automatic deduplication across elements and files.
 *
 * Uses the configured prefix with a `kf` discriminator so keyframe names
 * stay visually distinct from class names sharing the same prefix.
 */
function generateKeyframesName(steps: KeyframesSteps, styles: Styles): string {
  return makeKeyframeName(
    currentNamePrefix,
    hashContent(JSON.stringify(steps) + getFunctionsKey(styles)),
  );
}

/**
 * Extract keyframes that are used in styles.
 * Merges local @keyframes with global keyframes, filters to only used ones.
 * Generates hash-based names from content for automatic deduplication.
 *
 * @param styles - The styles object (may contain @keyframes and animation properties)
 * @param globalKeyframes - Optional global keyframes from config
 * @returns Keyframes to inject and name mapping for replacement
 */
export function extractKeyframesFromStyles(
  styles: Styles,
  globalKeyframes?: Record<string, KeyframesSteps> | null,
): KeyframesExtractionResult {
  const emptyResult: KeyframesExtractionResult = {
    keyframes: [],
    nameMap: new Map(),
  };

  const usedKeyframes = getUsedKeyframes(styles, globalKeyframes);
  if (!usedKeyframes) return emptyResult;

  // Generate hash-based names and collect unique keyframes
  const seenHashes = new Set<string>();
  const nameMap = new Map<string, string>();
  const keyframesToEmit: ExtractedKeyframes[] = [];

  for (const [originalName, steps] of Object.entries(usedKeyframes)) {
    const hashedName = generateKeyframesName(steps, styles);

    // Always map original name to hashed name (for CSS replacement)
    nameMap.set(originalName, hashedName);

    // Only emit each unique keyframe once
    if (!seenHashes.has(hashedName)) {
      seenHashes.add(hashedName);
      const css = formatKeyframesCSS(hashedName, steps);
      keyframesToEmit.push({ name: hashedName, css });
    }
  }

  return { keyframes: keyframesToEmit, nameMap };
}

// ============================================================================
// Property Extraction (auto-infer @property types for zero-runtime)
// ============================================================================

export interface ExtractedProperty {
  name: string;
  css: string;
}

export interface PropertyExtractionOptions {
  /** `false` turns automatic `@property` inference off. */
  autoPropertyTypes?: boolean;
  /** The configured keyframes, which the styles can animate. */
  keyframes?: Record<string, KeyframesSteps>;
  /**
   * What the configuration registers. Its definition of a property wins over
   * the one of the styles, and no type is inferred for its properties.
   */
  configured?: Pick<Configured, 'definitions' | 'properties' | 'types'>;
  /** What the other styles of the same CSS say about the properties. */
  graph?: PropertyGraph;
}

/**
 * The `@property` rules a configuration registers: Tasty's defaults (`#white`,
 * `#border`, `$gap`, `$radius`, …) overlaid with `config.properties`, the same
 * set the runtime registers.
 *
 * Style handlers read several of the defaults with no fallback of their own,
 * so CSS from `extractStylesWithChunks()` and `extractStylesForSelector()`
 * needs these rules alongside it, once per stylesheet.
 *
 * @param properties - Properties to overlay on the defaults. Without it, the
 * ones set through `/zero` `configure()` (plugins included).
 */
export function extractConfigProperties(
  properties: Record<string, PropertyDefinition> = getActiveZeroConfig()
    ?.normalized.properties ?? {},
): ExtractedProperty[] {
  const index = indexPropertiesByName({ ...DEFAULT_PROPERTIES, ...properties });

  return [...index].map(([name, definition]) => ({
    name,
    css: formatPropertyRule(name, definition),
  }));
}

/**
 * Extract the `@property` rules of a styles object: those it defines under
 * `'@property'`, and those whose type can be inferred from a value in the
 * keyframes that it animates and in its declarations.
 *
 * @param styles - The styles object
 * @param options - Whether inference is on, and which properties to leave alone
 * @param selector - The selector that gets the styles, when it is not a class
 * @returns Array of @property CSS rules to inject
 */
export function extractPropertiesFromStyles(
  styles: Styles,
  options?: PropertyExtractionOptions,
  selector?: string,
): ExtractedProperty[] {
  const rules = new Map<string, ExtractedProperty>();
  const { definitions, properties, types } = options?.configured ?? {};

  // A definition comes before inference, and a configured one before both, as
  // at run time.
  formatAtRules(
    { '@property': styles['@property'] },
    getEffectiveDefinition,
    (_kind, name, css) => {
      if (!rules.has(name) && !properties?.has(name)) {
        rules.set(name, { name, css });
      }
    },
  );

  if (options?.autoPropertyTypes !== false) {
    const defined = new Set(rules.keys());
    const inferred = new Map(types);
    const graph = options?.graph ?? createPropertyGraph();
    const infer = (sources: Parameters<typeof inferPropertyTypes>[0]) => {
      const found = inferPropertyTypes(sources, graph, definitions);
      for (const [name, type] of found) {
        if (defined.has(name) || properties?.has(name)) continue;
        if (hasPropertyType(inferred.get(name), type.syntax!)) continue;
        const css = formatPropertyRule(name, type);
        inferred.set(name, css);
        rules.set(name, { name, css: formatPropertyTypes([css]) });
      }
    };

    // The keyframes come first, as at run time.
    const keyframes = Object.values(
      getUsedKeyframes(styles, options?.keyframes) ?? {},
    );
    for (const steps of keyframes) infer([formatKeyframesSteps(steps)]);

    const chunks = selector
      ? [renderStyles(styles, selector)]
      : [...categorizeStyleKeys(styles as never)].map(
          ([name, keys]) => renderStylesForChunk(styles, name, keys).rules,
        );
    chunks.forEach(infer);
    getAnimatedRules(keyframes, chunks).forEach(infer);
  }

  return [...rules.values()];
}

// ============================================================================
// Rules with global ones
// ============================================================================

/**
 * The global rules, then the ones that the styles define. With the same name,
 * the last one replaces the first. Another file has the global one again, so it
 * is weak, as at run time. The fonts of a family don't replace each other.
 */
function extractRules(
  key: '@font-face' | '@counter-style' | '@function',
  styles: Styles,
  globalRules: object | null | undefined,
): { name: string; css: string }[] {
  const rules = new Map<string, { name: string; css: string }>();
  for (const source of [globalRules, styles[key]]) {
    formatAtRules(
      { [key]: source } as Styles,
      getEffectiveDefinition,
      (kind, name, css) => {
        const isWeak = source === globalRules && kind !== 'font-face';
        rules.set(name, { name, css: isWeak ? formatWeakRule(css) : css });
      },
    );
  }
  return [...rules.values()];
}

// ============================================================================
// Font Face Extraction (zero-runtime)
// ============================================================================

export interface ExtractedFontFace {
  css: string;
}

/**
 * Extract @font-face rules from styles, merging with global config.
 * Deduplicates by content hash.
 */
export function extractFontFaceFromStyles(
  styles: Styles,
  globalFontFace?: Record<string, FontFaceInput> | null,
): ExtractedFontFace[] {
  return extractRules('@font-face', styles, globalFontFace).map(({ css }) => ({
    css,
  }));
}

// ============================================================================
// Counter Style Extraction (zero-runtime)
// ============================================================================

export interface ExtractedCounterStyle {
  name: string;
  css: string;
}

/**
 * Extract @counter-style rules from styles, merging with global config.
 * Deduplicates by name; component-local definitions override global ones with
 * the same name (local wins).
 */
export function extractCounterStyleFromStyles(
  styles: Styles,
  globalCounterStyle?: Record<string, CounterStyleDescriptors> | null,
): ExtractedCounterStyle[] {
  return extractRules('@counter-style', styles, globalCounterStyle);
}

// ============================================================================
// Function Extraction (zero-runtime)
// ============================================================================

export interface ExtractedFunction {
  name: string;
  css: string;
}

/**
 * Extract @function rules from styles, merging with global config.
 * Deduplicates by CSS function name; component-local definitions override
 * global ones with the same name (local wins).
 */
export function extractFunctionsFromStyles(
  styles: Styles,
  globalFunction?: Record<string, FunctionDefinition> | null,
): ExtractedFunction[] {
  // With the polyfill, this registers the functions, also the global ones in
  // case `configure()` ran in a separate module scope, and there are no rules.
  return extractRules('@function', styles, globalFunction);
}
