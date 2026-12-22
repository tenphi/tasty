/**
 * Advanced State Mapping - Predefined States Management
 *
 * This module handles global and local predefined states for the Tasty styling system.
 */

import { hasStylesGenerated } from '../config-state';
import type { Styles } from '../styles/types';
import { isDevEnv } from '../utils/is-dev-env';
import { getGlobalParser, parseStyle } from '../utils/styles';

/**
 * Parsed advanced state information
 *
 * @deprecated Nothing in Tasty returns it. It will be removed in the next major
 * version.
 */
export interface ParsedAdvancedState {
  type:
    | 'media'
    | 'container'
    | 'root'
    | 'parent'
    | 'own'
    | 'starting'
    | 'predefined'
    | 'modifier';
  condition: string; // e.g., 'width <= 920px' or 'hovered'
  containerName?: string; // for container queries
  raw: string; // original state key
  mediaType?: string; // for @media:screen, @media:print, etc.
}

/**
 * Context for state parsing operations
 */
export interface StateParserContext {
  localPredefinedStates: Record<string, string>;
  globalPredefinedStates: Record<string, string>;
  isSubElement?: boolean; // true when processing sub-element styles (for @own() validation)
}

/**
 * At-rule context for CSS generation
 */
export interface AtRuleContext {
  media?: string[]; // @media conditions to wrap rule in (merged with 'and')
  container?: { name?: string; condition: string }[]; // @container conditions (nested)
  startingStyle?: boolean;
  rootStates?: string[]; // :root state selectors (e.g., '[data-theme="dark"]')
  negatedRootStates?: string[]; // Negated :root state selectors for non-overlapping rules (e.g., ':not([data-theme="dark"])')
}

// Built-in state names that cannot be overridden
const BUILTIN_STATES = new Set([
  '@starting',
  '@keyframes',
  '@property',
  '@font-face',
  '@counter-style',
  '@function',
  '@supports',
  // @inherit is a value (not a key), but reserved here to prevent
  // users from accidentally defining a state named '@inherit'.
  '@inherit',
]);

const PREDEFINED_STATE_NAME_PATTERN = /^@[A-Za-z][A-Za-z0-9-]*$/;

function isReservedStateName(name: string): boolean {
  return (
    name === '@media' ||
    name === '@root' ||
    name === '@parent' ||
    name === '@own'
  );
}

// Global predefined states storage
let globalPredefinedStates: Record<string, string> = {};

// Warnings tracking to avoid duplicates
const emittedWarnings = new Set<string>();

const devMode = isDevEnv();

/**
 * Emit a warning only once
 */
function warnOnce(key: string, message: string): void {
  if (devMode && !emittedWarnings.has(key)) {
    emittedWarnings.add(key);
    console.warn(message);
  }
}

/**
 * Configure global predefined states
 */
export function setGlobalPredefinedStates(
  states: Record<string, string>,
): void {
  if (hasStylesGenerated()) {
    const newStateNames = Object.keys(states).join(', ');
    warnOnce(
      `dynamic-states:${newStateNames}`,
      `[Tasty] Cannot update predefined states after styles have been generated.\n` +
        `The new definition(s) for ${newStateNames} will be ignored.`,
    );
    return;
  }

  // Validate state names
  for (const name of Object.keys(states)) {
    const value = states[name];

    // Check for valid name format
    if (!PREDEFINED_STATE_NAME_PATTERN.test(name)) {
      warnOnce(
        `invalid-state-name:${name}`,
        `[Tasty] Invalid predefined state name '${name}'. Must start with '@' followed by a letter.`,
      );
      continue;
    }

    // Check for reserved names
    if (BUILTIN_STATES.has(name)) {
      warnOnce(
        `reserved-state:${name}`,
        `[Tasty] Cannot define predefined state '${name}'. This name is reserved for built-in functionality.`,
      );
      continue;
    }

    // Reserve bare built-in function names without blocking user-defined names
    // that merely share their prefixes (for example, @media-query).
    if (isReservedStateName(name)) {
      warnOnce(
        `reserved-prefix:${name}`,
        `[Tasty] Cannot define predefined state '${name}'. This prefix is reserved for built-in functionality.`,
      );
      continue;
    }

    // Check for duplicates
    if (
      globalPredefinedStates[name] &&
      globalPredefinedStates[name] !== value
    ) {
      warnOnce(
        `duplicate-state:${name}`,
        `[Tasty] Duplicate predefined state '${name}' in configure(). The last definition will be used.`,
      );
    }

    globalPredefinedStates[name] = value;
  }
}

/**
 * Get global predefined states
 */
export function getGlobalPredefinedStates(): Record<string, string> {
  return globalPredefinedStates;
}

/**
 * Clear global predefined states. Used by tests and by the build-time
 * configuration reset, which replaces aliases instead of merging into them.
 */
export function clearGlobalPredefinedStates(): void {
  globalPredefinedStates = {};
  emittedWarnings.clear();
}

/**
 * Regex to match predefined state references in a string
 * Matches @name that is NOT followed by ( or : and is a complete word
 * Uses word boundary and negative lookahead
 */
const PREDEFINED_STATE_PATTERN = /@[A-Za-z][A-Za-z0-9-]*(?![A-Za-z0-9-:(])/g;

/**
 * Extract predefined state references from a string
 */
export function extractPredefinedStateRefs(value: string): string[] {
  const matches = value.match(PREDEFINED_STATE_PATTERN);
  if (!matches) return [];

  const refs: string[] = [];

  for (const stateName of matches) {
    // Skip built-in states (@starting) and duplicates
    // Note: @media, @root, @own are always followed by '(' so the regex
    // negative lookahead (?![A-Za-z0-9-:(]) already excludes them
    if (!BUILTIN_STATES.has(stateName) && !refs.includes(stateName)) {
      refs.push(stateName);
    }
  }

  return refs;
}

/**
 * Check if a state key is a predefined state reference
 */
export function isPredefinedStateRef(stateKey: string): boolean {
  return (
    PREDEFINED_STATE_NAME_PATTERN.test(stateKey) &&
    !BUILTIN_STATES.has(stateKey) &&
    !isReservedStateName(stateKey)
  );
}

const _localStatesCache = new WeakMap<object, Record<string, string>>();

/**
 * Extract local predefined states from a styles object
 * Local predefined states are top-level keys starting with @ that have string values
 * and are valid predefined state names (not built-in like @media, @root, etc.)
 *
 * Results are cached by object identity via WeakMap since the same styles object
 * is passed to this function multiple times per pipeline run (once per chunk
 * in renderStylesForChunk and generateChunkCacheKey).
 */
export function extractLocalPredefinedStates(
  styles: Styles,
): Record<string, string> {
  if (!styles || typeof styles !== 'object') {
    return {};
  }

  const cached = _localStatesCache.get(styles as object);
  if (cached !== undefined) return cached;

  const localStates: Record<string, string> = {};

  for (const key of Object.keys(styles)) {
    const value = styles[key];

    if (
      typeof value !== 'string' ||
      key[0] !== '@' ||
      !PREDEFINED_STATE_NAME_PATTERN.test(key) ||
      BUILTIN_STATES.has(key) ||
      isReservedStateName(key)
    ) {
      continue;
    }

    localStates[key] = value;
  }

  _localStatesCache.set(styles as object, localStates);

  return localStates;
}

/**
 * Create a state parser context from styles
 */
export function createStateParserContext(
  styles?: Styles,
  isSubElement?: boolean,
): StateParserContext {
  const localStates = styles ? extractLocalPredefinedStates(styles) : {};

  return {
    localPredefinedStates: localStates,
    globalPredefinedStates,
    isSubElement,
  };
}

/**
 * Resolve a predefined state reference to its value
 * Returns the resolved value or null if not found
 */
export function resolvePredefinedState(
  stateKey: string,
  ctx: StateParserContext,
): string | null {
  // Check local first (higher priority), then global.
  const resolved =
    ctx.localPredefinedStates[stateKey] || ctx.globalPredefinedStates[stateKey];
  if (resolved) return resolved;

  // Not found - emit warning
  warnOnce(
    `undefined-state:${stateKey}`,
    `[Tasty] Undefined predefined state '${stateKey}'.\n` +
      `Define it in configure({ states: { '${stateKey}': '...' } }) or in the component's styles.`,
  );

  return null;
}

/**
 * A number with a unit, standing on its own: the `40x` in `width < 40x`, not
 * the `1x` inside an identifier such as `--size-1x`. Same shape as the parser's
 * unit token.
 */
const RE_QUERY_UNIT_NUMBER = /(?<![\w.-])(?:\d*\.\d+|\d+)([a-z][a-z0-9]*)\b/g;

/**
 * Resolve Tasty units in a query condition (e.g. `40x` → `320px`).
 *
 * `@media` and `@container` conditions cannot read custom properties, so a unit
 * has to reach them as a literal length. Every configured unit — built-in or
 * from `configure({ units })` — resolves through the parser, as it does in a
 * style value. Native CSS units are not in the unit table and pass through.
 */
export function expandTastyUnits(value: string): string {
  const units = getGlobalParser().getUnits();
  if (!units) return value;

  return value.replace(RE_QUERY_UNIT_NUMBER, (token, unit: string) => {
    if (!Object.prototype.hasOwnProperty.call(units, unit)) return token;

    const resolved = parseStyle(token).groups[0]?.values[0] ?? token;

    if (resolved.includes('var(')) {
      warnOnce(
        `query-unit-var:${unit}`,
        `[Tasty] Unit '${unit}' resolves to '${resolved}', which @media and ` +
          `@container conditions cannot read: custom properties are not ` +
          `available there. Write '${token}' as a px, em, or rem length.`,
      );
    }

    return resolved;
  });
}

/** Query features whose value is a length: `width`, `min-width`, `inline-size`, … */
const RE_LENGTH_FEATURE =
  /^(?:min-|max-)?(?:width|height|inline-size|block-size)$/;
const RE_QUERY_OPERATOR = /<=|>=|<|>|=/;
const RE_FEATURE_NAME = /^[a-z][a-z-]*$/;

/**
 * Convert tasty units in a query condition, but only when the feature it tests
 * takes a length: `min-width: 40x` and `40x <= width` expand, while
 * `min-resolution: 2x` and `resolution >= 2x` stay as written, because there
 * `x` is CSS's own resolution unit (an alias of `dppx`).
 *
 * Expects one feature per condition, after `expandDimensionShorthands()`.
 */
export function expandQueryUnits(condition: string): string {
  let feature: string | undefined;

  if (RE_QUERY_OPERATOR.test(condition)) {
    // Range syntax: the feature is the operand that is a bare name
    // (`width` in `40x <= width < 80x`); the others are values.
    feature = condition
      .split(RE_QUERY_OPERATOR)
      .map((operand) => operand.trim())
      .find((operand) => RE_FEATURE_NAME.test(operand));
  } else {
    // `feature: value`, or a bare boolean feature.
    const colonIdx = condition.indexOf(':');
    feature = (
      colonIdx === -1 ? condition : condition.slice(0, colonIdx)
    ).trim();
  }

  return feature && RE_LENGTH_FEATURE.test(feature)
    ? expandTastyUnits(condition)
    : condition;
}
