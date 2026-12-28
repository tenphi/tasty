/**
 * Advanced State Mapping - Predefined States Management
 *
 * This module handles global and local predefined states for the Tasty styling system.
 */

import { RESERVED_ALIASES } from '../parser/state-key';
import type { Styles } from '../styles/types';
import { getGlobalParser, parseStyle } from '../utils/styles';
import { warnOnceDev, warnOnceInDevBuild } from '../utils/warnings';

/**
 * Context for state parsing operations
 */
export interface StateParserContext {
  localPredefinedStates: Record<string, string>;
  globalPredefinedStates: Record<string, string>;
  isSubElement?: boolean; // true when processing sub-element styles (for @own() validation)
}

const ALIAS_NAME = /^@[A-Za-z][A-Za-z0-9-]*$/;

/** Whether an alias can have this name. Warns when it can't. */
export function isAliasName(name: string): boolean {
  if (!ALIAS_NAME.test(name)) {
    warnOnceInDevBuild(
      `alias-name:${name}`,
      `"${name}" can't be the name of a state alias. ` +
        `Write "@" and then letters, digits and hyphens.`,
    );
    return false;
  }
  if (RESERVED_ALIASES.has(name)) {
    warnOnceInDevBuild(
      `alias-name:${name}`,
      `"${name}" can't be the name of a state alias, because it is a name of ` +
        `CSS or Tasty. Tasty ignores the alias. Choose another name.`,
    );
    return false;
  }
  return true;
}

// Global predefined states storage
let globalPredefinedStates: Record<string, string> = {};

/**
 * Configure global predefined states
 */
export function setGlobalPredefinedStates(
  states: Record<string, string>,
): void {
  for (const name of Object.keys(states)) {
    const value = states[name];

    if (!isAliasName(name)) continue;

    // Check for duplicates
    if (
      globalPredefinedStates[name] &&
      globalPredefinedStates[name] !== value
    ) {
      warnOnceDev(
        `duplicate-state:${name}`,
        `Duplicate predefined state '${name}' in configure(). The last definition will be used.`,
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
 * Clear global predefined states. Both configuration resets need it, because
 * `configure()` merges aliases and never removes one.
 */
export function clearGlobalPredefinedStates(): void {
  globalPredefinedStates = {};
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
    if (!RESERVED_ALIASES.has(stateName) && !refs.includes(stateName)) {
      refs.push(stateName);
    }
  }

  return refs;
}

const _localStatesCache = new WeakMap<object, Record<string, string>>();

/**
 * Extract local predefined states from a styles object
 * Local predefined states are top-level keys starting with @ that have string values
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

    if (key[0] === '@' && typeof value === 'string' && isAliasName(key)) {
      localStates[key] = value;
    }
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
 * A number with a unit, standing on its own: the `40x` in `width < 40x`, not
 * the `1x` inside an identifier such as `--size-1x`. Same shape as the parser's
 * unit token.
 */
const RE_QUERY_UNIT_NUMBER = /(?<![\w.-])(?:\d*\.\d+|\d+)([a-z][a-z0-9]*)\b/gi;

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
    if (!Object.prototype.hasOwnProperty.call(units, unit.toLowerCase())) {
      return token;
    }

    const resolved = parseStyle(token).groups[0]?.values[0] ?? token;

    if (resolved.includes('var(')) {
      warnOnceDev(
        `query-unit-var:${unit}`,
        `Unit '${unit}' resolves to '${resolved}', which @media and ` +
          `@container conditions cannot read: custom properties are not ` +
          `available there. Write '${token}' as a px, em, or rem length.`,
      );
    }

    return resolved;
  });
}
