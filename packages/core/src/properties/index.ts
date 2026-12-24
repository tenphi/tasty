/**
 * Properties Utilities
 *
 * Utilities for extracting and processing CSS @property definitions in styles.
 * Unlike keyframes, properties are permanent once registered and don't need cleanup.
 *
 * A property is named by its token:
 * - `$name` for regular properties → `--name`
 * - `#name` for color properties → `--name-color` (auto-sets syntax: '<color>')
 */

import type { PropertyDefinition } from '../injector/types';
import { RE_NUMBER, RE_RAW_UNIT } from '../parser/const';
import type { Styles } from '../styles/types';
import { warnOnceInDevBuild } from '../utils/warnings';

// ============================================================================
// Constants
// ============================================================================

const PROPERTIES_KEY = '@property';

/** `$name` or `#name`. A name starts with a letter or an underscore. */
const PROPERTY_TOKEN_PATTERN = /^([$#])([a-z_][a-z0-9-_]*)$/i;

interface ParsedPropertyToken {
  /** The CSS custom property name (e.g., '--my-prop') */
  cssName: string;
  /** Whether this is a color property */
  isColor: boolean;
}

// ============================================================================
// Extraction Functions
// ============================================================================

/**
 * Check if styles object has local @property definition.
 * Fast path: single property lookup.
 */
export function hasLocalProperties(styles: Styles): boolean {
  return PROPERTIES_KEY in styles;
}

/**
 * Extract local @property from styles object.
 * Returns null if no local properties (fast path).
 */
export function extractLocalProperties(
  styles: Styles,
): Record<string, PropertyDefinition> | null {
  const properties = styles[PROPERTIES_KEY];
  if (!properties || typeof properties !== 'object') {
    return null;
  }
  return properties as Record<string, PropertyDefinition>;
}

// ============================================================================
// Token Parsing Functions
// ============================================================================

/**
 * Read a property token:
 * - `$name` → `--name`
 * - `#name` → `--name-color`, a color
 *
 * Returns `null` for any other name.
 */
export function parsePropertyToken(token: string): ParsedPropertyToken | null {
  const match = PROPERTY_TOKEN_PATTERN.exec(token);
  if (!match) return null;

  const [, sigil, name] = match;
  const isColor = sigil === '#';

  return { cssName: isColor ? `--${name}-color` : `--${name}`, isColor };
}

/** A declared property, found by the custom property it registers. */
export interface DeclaredPropertyEntry {
  /** The token the property was declared under (`#current`, `$gap`). */
  token: string;
  definition: PropertyDefinition;
}

/**
 * Index property definitions by the custom property each one registers
 * (`#current` → `--current-color`). Invalid tokens are left out.
 *
 * Auto-inference consults it so a property that is already declared keeps its
 * own definition: otherwise a scan that meets `--current-color: …` registers it
 * a second time as a `<color>` with a guessed `transparent` initial value.
 */
export function indexPropertiesByName(
  properties: Record<string, PropertyDefinition>,
): Map<string, DeclaredPropertyEntry> {
  const index = new Map<string, DeclaredPropertyEntry>();

  for (const [token, definition] of Object.entries(properties)) {
    const parsed = parsePropertyToken(token);
    if (parsed) index.set(parsed.cssName, { token, definition });
  }

  return index;
}

// ============================================================================
// Normalization Functions
// ============================================================================

/**
 * Normalize a property definition to a consistent string representation.
 * Used for comparing definitions to detect type conflicts.
 *
 * Only `syntax` and `inherits` are compared — `initialValue` is intentionally
 * excluded because different components may set different defaults for the
 * same typed property (e.g. auto-inferred `0px` vs explicit `6px`).
 *
 * Keys are sorted alphabetically to ensure consistent comparison:
 * { inherits: true, syntax: '<color>' } === { syntax: '<color>', inherits: true }
 */
export function normalizePropertyDefinition(def: PropertyDefinition): string {
  const normalized: Record<string, unknown> = {};

  if (def.inherits !== undefined) {
    normalized.inherits = def.inherits;
  }
  if (def.syntax !== undefined) {
    normalized.syntax = def.syntax;
  }

  return JSON.stringify(normalized);
}

interface EffectiveDefinition {
  /** The CSS custom property name */
  cssName: string;
  definition: PropertyDefinition;
}

/**
 * The custom property a token registers, with its full definition: a color
 * token (`#name`) always has the `<color>` syntax, and starts `transparent`
 * unless the definition says otherwise.
 *
 * Returns `null` for a name that is not a token, with a development warning.
 * Every way to declare a property goes through here.
 */
export function getEffectiveDefinition(
  token: string,
  definition: PropertyDefinition,
): EffectiveDefinition | null {
  const parsed = parsePropertyToken(token);

  if (!parsed) {
    warnOnceInDevBuild(
      `property-name:${token}`,
      `The property name "${token}" is ignored. Write "$name" to register --name, or "#name" to register the color --name-color. A name starts with a letter or an underscore.`,
    );
    return null;
  }

  if (!parsed.isColor) return { cssName: parsed.cssName, definition };

  return {
    cssName: parsed.cssName,
    definition: {
      syntax: '<color>',
      inherits: definition.inherits,
      initialValue: definition.initialValue ?? 'transparent',
    },
  };
}

// ============================================================================
// Value Type Inference
// ============================================================================

/**
 * Result of inferring a CSS @property syntax from a value.
 */
interface InferredSyntax {
  syntax: string;
  initialValue: string;
}

const UNIT_TO_SYNTAX: Record<string, InferredSyntax> = {};

const LENGTH_UNITS = [
  'px',
  'em',
  'rem',
  'vw',
  'vh',
  'vmin',
  'vmax',
  'ch',
  'ex',
  'cap',
  'ic',
  'lh',
  'rlh',
  'svw',
  'svh',
  'lvw',
  'lvh',
  'dvw',
  'dvh',
  'cqw',
  'cqh',
  'cqi',
  'cqb',
  'cqmin',
  'cqmax',
];

const ANGLE_UNITS = ['deg', 'rad', 'grad', 'turn'];
const TIME_UNITS = ['ms', 's'];

for (const u of LENGTH_UNITS) {
  UNIT_TO_SYNTAX[u] = { syntax: '<length-percentage>', initialValue: '0px' };
}
UNIT_TO_SYNTAX['%'] = { syntax: '<length-percentage>', initialValue: '0px' };
for (const u of ANGLE_UNITS) {
  UNIT_TO_SYNTAX[u] = { syntax: '<angle>', initialValue: '0deg' };
}
for (const u of TIME_UNITS) {
  UNIT_TO_SYNTAX[u] = { syntax: '<time>', initialValue: '0s' };
}

/**
 * Infer CSS @property syntax from a concrete value.
 * Detects numeric types: \<number\>, \<length-percentage\>, \<angle\>, \<time\>.
 * Length and percentage values both map to \<length-percentage\> for maximum flexibility.
 * Color properties are handled separately via the #name token convention
 * (--name-color gets \<color\> syntax automatically in getEffectiveDefinition).
 *
 * @param value - The CSS value to infer from (e.g. '10px', '1', '45deg')
 * @returns Inferred syntax and initial value, or null if not inferable
 */
export function inferSyntaxFromValue(value: string): InferredSyntax | null {
  if (!value || typeof value !== 'string') return null;

  const trimmed = value.trim();
  if (!trimmed) return null;

  if (RE_NUMBER.test(trimmed)) {
    // Bare zero is ambiguous (could be <length>, <angle>, <percentage>, etc.)
    if (parseFloat(trimmed) === 0) return null;
    return { syntax: '<number>', initialValue: '0' };
  }

  const unitMatch = trimmed.match(RE_RAW_UNIT);
  if (unitMatch) {
    const unit = unitMatch[2];
    const mapping = UNIT_TO_SYNTAX[unit];
    if (mapping) return mapping;
  }

  return null;
}
