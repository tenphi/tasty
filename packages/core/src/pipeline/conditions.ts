/**
 * ConditionNode Types and Helpers
 *
 * Core data structures for representing style conditions as an abstract syntax tree.
 * Used throughout the pipeline for parsing, simplification, and CSS generation.
 */

// ============================================================================
// Core ConditionNode Types
// ============================================================================

/**
 * Base interface for all state conditions (leaf nodes)
 */
interface BaseStateCondition {
  kind: 'state';
  negated: boolean;
  uniqueId: string; // Normalized ID for comparison (built from props)
}

/**
 * Modifier condition: [data-attr] or [data-attr="value"]
 */
export interface ModifierCondition extends BaseStateCondition {
  type: 'modifier';
  attribute: string; // e.g., 'data-theme', 'data-size'
  value?: string; // e.g., 'danger', 'large' (undefined = boolean attr)
  operator?: '=' | '^=' | '$=' | '*='; // Attribute match operator
}

/**
 * Pseudo-class condition: :hover, :focus-visible
 */
export interface PseudoCondition extends BaseStateCondition {
  type: 'pseudo';
  pseudo: string; // e.g., ':hover', ':focus-visible', ':nth-child(2n)'
}

/**
 * Numeric bound for dimension queries
 */
export interface NumericBound {
  value: string; // e.g., '768px', 'calc(var(--gap) * 40)'
  valueNumeric: number | null; // Parsed numeric value for comparison
  inclusive: boolean; // true for >=/<= , false for >/<
}

/**
 * The unit a range's bounds share, which is what lets them compare by
 * `valueNumeric`. Bounds in different units never compare: `600px` and `40em`
 * can't be ordered, because a query `em` follows the user's default font size.
 *
 * Returns `null` when the bounds can't be compared with anything: a bound with
 * no numeric value (`calc(…)`), or a range whose two bounds use different units.
 */
export function getRangeUnit(range: {
  lowerBound?: NumericBound;
  upperBound?: NumericBound;
}): string | null {
  const lower = range.lowerBound && getBoundUnit(range.lowerBound);
  const upper = range.upperBound && getBoundUnit(range.upperBound);

  if (lower === null || upper === null) return null;
  if (lower !== undefined && upper !== undefined && lower !== upper) {
    return null;
  }

  return lower ?? upper ?? null;
}

function getBoundUnit(bound: NumericBound): string | null {
  if (bound.valueNumeric == null) return null;

  return /[a-z%]*$/i.exec(bound.value)![0].toLowerCase();
}

/**
 * Media query condition
 */
export interface MediaCondition extends BaseStateCondition {
  type: 'media';
  subtype: 'dimension' | 'feature' | 'type';

  // For dimension queries: @media(w < 768px), @media(600px <= w < 1200px)
  dimension?: 'width' | 'height' | 'inline-size' | 'block-size';
  lowerBound?: NumericBound; // >= or >
  upperBound?: NumericBound; // <= or <

  // For feature queries: @media(prefers-contrast: high)
  feature?: string; // e.g., 'prefers-contrast', 'prefers-color-scheme'
  featureValue?: string; // e.g., 'high', 'dark' (undefined = boolean feature)

  // For type queries: @media:print
  mediaType?: 'print' | 'screen' | 'all' | 'speech';
}

/**
 * Container query condition
 */
export interface ContainerCondition extends BaseStateCondition {
  type: 'container';
  subtype: 'dimension' | 'style' | 'raw';
  containerName?: string; // e.g., 'layout', 'sidebar' (undefined = nearest)

  // For dimension queries: @(w < 600px), @(layout, w < 600px)
  dimension?: 'width' | 'height' | 'inline-size' | 'block-size';
  lowerBound?: NumericBound;
  upperBound?: NumericBound;

  // For style queries: @(layout, $variant=danger), @($theme)
  property?: string; // CSS custom property name (without --)
  propertyValue?: string; // e.g., 'danger' (undefined = existence check)

  // For raw function queries: @(scroll-state(stuck: top)), @(style(display: flex))
  rawCondition?: string; // Verbatim CSS condition string
}

/**
 * Root state condition: @root(theme=dark)
 */
export interface RootCondition extends BaseStateCondition {
  type: 'root';
  innerCondition: ConditionNode;
}

/**
 * Parent state condition: @parent(hovered), @parent(theme=dark, >)
 */
export interface ParentCondition extends BaseStateCondition {
  type: 'parent';
  innerCondition: ConditionNode;
  direct: boolean; // true for @parent(..., >) — direct parent only
}

/**
 * Own state condition: @own(hovered)
 */
export interface OwnCondition extends BaseStateCondition {
  type: 'own';
  innerCondition: ConditionNode; // The parsed inner condition
}

/**
 * Starting style condition: @starting
 */
export interface StartingCondition extends BaseStateCondition {
  type: 'starting';
}

/**
 * Supports query condition: @supports(display: grid), @supports($, :has(*))
 */
export interface SupportsCondition extends BaseStateCondition {
  type: 'supports';
  subtype: 'feature' | 'selector';
  // The raw condition string (e.g., "display: grid" or ":has(*)")
  condition: string;
}

/**
 * Union of all state condition types
 */
export type StateCondition =
  | ModifierCondition
  | PseudoCondition
  | MediaCondition
  | ContainerCondition
  | RootCondition
  | ParentCondition
  | OwnCondition
  | StartingCondition
  | SupportsCondition;

/**
 * Compound node: combines conditions with AND/OR
 */
export interface CompoundCondition {
  kind: 'compound';
  operator: 'AND' | 'OR';
  children: ConditionNode[];
}

/**
 * True condition (matches everything)
 */
export interface TrueCondition {
  kind: 'true';
}

/**
 * False condition (matches nothing - skip this rule)
 */
export interface FalseCondition {
  kind: 'false';
}

/**
 * Union of all condition node types
 */
export type ConditionNode =
  StateCondition | CompoundCondition | TrueCondition | FalseCondition;

/** Serialize numeric bounds using CSS range syntax. */
export function buildDimensionCondition(
  dimension: string,
  lowerBound?: Pick<NumericBound, 'value' | 'inclusive'>,
  upperBound?: Pick<NumericBound, 'value' | 'inclusive'>,
  emptyDimension = dimension,
): string {
  if (lowerBound && upperBound) {
    const lowerOp = lowerBound.inclusive ? '<=' : '<';
    const upperOp = upperBound.inclusive ? '<=' : '<';
    return `(${lowerBound.value} ${lowerOp} ${dimension} ${upperOp} ${upperBound.value})`;
  }
  if (upperBound) {
    return `(${dimension} ${upperBound.inclusive ? '<=' : '<'} ${upperBound.value})`;
  }
  if (lowerBound) {
    return `(${dimension} ${lowerBound.inclusive ? '>=' : '>'} ${lowerBound.value})`;
  }
  return `(${emptyDimension})`;
}

// ============================================================================
// Constructor Functions
// ============================================================================

/**
 * Create a TRUE condition (matches everything)
 */
export function trueCondition(): TrueCondition {
  return { kind: 'true' };
}

/**
 * Create a FALSE condition (matches nothing)
 */
export function falseCondition(): FalseCondition {
  return { kind: 'false' };
}

/**
 * Create an AND compound condition
 */
export function and(...children: ConditionNode[]): ConditionNode {
  const filtered: ConditionNode[] = [];

  for (const child of children) {
    // Short-circuit on FALSE
    if (child.kind === 'false') {
      return falseCondition();
    }
    // Skip TRUE (identity for AND)
    if (child.kind === 'true') {
      continue;
    }
    // Flatten nested ANDs
    if (child.kind === 'compound' && child.operator === 'AND') {
      filtered.push(...child.children);
    } else {
      filtered.push(child);
    }
  }

  if (filtered.length === 0) {
    return trueCondition();
  }
  if (filtered.length === 1) {
    return filtered[0];
  }

  return {
    kind: 'compound',
    operator: 'AND',
    children: filtered,
  };
}

/**
 * Create an OR compound condition
 */
export function or(...children: ConditionNode[]): ConditionNode {
  const filtered: ConditionNode[] = [];

  for (const child of children) {
    // Short-circuit on TRUE
    if (child.kind === 'true') {
      return trueCondition();
    }
    // Skip FALSE (identity for OR)
    if (child.kind === 'false') {
      continue;
    }
    // Flatten nested ORs
    if (child.kind === 'compound' && child.operator === 'OR') {
      filtered.push(...child.children);
    } else {
      filtered.push(child);
    }
  }

  if (filtered.length === 0) {
    return falseCondition();
  }
  if (filtered.length === 1) {
    return filtered[0];
  }

  return {
    kind: 'compound',
    operator: 'OR',
    children: filtered,
  };
}

/**
 * Negate a condition
 */
export function not(node: ConditionNode): ConditionNode {
  // NOT(TRUE) = FALSE
  if (node.kind === 'true') {
    return falseCondition();
  }

  // NOT(FALSE) = TRUE
  if (node.kind === 'false') {
    return trueCondition();
  }

  // NOT(state) = toggle negated flag
  if (node.kind === 'state') {
    return {
      ...node,
      negated: !node.negated,
      uniqueId: node.negated
        ? node.uniqueId.replace(/^!/, '')
        : `!${node.uniqueId}`,
    };
  }

  // NOT(AND(a, b, ...)) = OR(NOT(a), NOT(b), ...) - De Morgan's law
  if (node.kind === 'compound' && node.operator === 'AND') {
    return or(...node.children.map((c) => not(c)));
  }

  // NOT(OR(a, b, ...)) = AND(NOT(a), NOT(b), ...) - De Morgan's law
  if (node.kind === 'compound' && node.operator === 'OR') {
    return and(...node.children.map((c) => not(c)));
  }

  // Fallback - should not reach here
  return node;
}

// ============================================================================
// Condition Type Checking
// ============================================================================

/**
 * Check if a condition is a compound condition
 */
export function isCompoundCondition(
  node: ConditionNode,
): node is CompoundCondition {
  return node.kind === 'compound';
}

// ============================================================================
// Condition Creation Helpers
// ============================================================================

// Each creates a positive condition. `not()` negates it.

/**
 * Create a modifier condition
 */
export function createModifierCondition(
  attribute: string,
  value?: string,
  operator: '=' | '^=' | '$=' | '*=' = '=',
): ModifierCondition {
  // An empty value is a value: `[data-size=""]` is not `[data-size]`.
  const isBoolean = value === undefined;
  return {
    kind: 'state',
    type: 'modifier',
    negated: false,
    uniqueId: `mod:${attribute}${isBoolean ? '' : operator + value}`,
    attribute,
    value,
    operator: isBoolean ? undefined : operator,
  };
}

/**
 * Create a pseudo condition
 */
export function createPseudoCondition(pseudo: string): PseudoCondition {
  return {
    kind: 'state',
    type: 'pseudo',
    negated: false,
    uniqueId: `pseudo:${pseudo}`,
    pseudo,
  };
}

/** The part of a unique ID for the dimension of a query and its bounds. */
function dimensionId(
  dimension: string,
  lowerBound?: NumericBound,
  upperBound?: NumericBound,
): string {
  const lower = lowerBound
    ? `:${lowerBound.inclusive ? '>=' : '>'}:${lowerBound.value}`
    : '';
  const upper = upperBound
    ? `:${upperBound.inclusive ? '<=' : '<'}:${upperBound.value}`
    : '';
  return dimension + lower + upper;
}

/**
 * Create a media dimension condition
 */
export function createMediaDimensionCondition(
  dimension: 'width' | 'height' | 'inline-size' | 'block-size',
  lowerBound?: NumericBound,
  upperBound?: NumericBound,
): MediaCondition {
  return {
    kind: 'state',
    type: 'media',
    subtype: 'dimension',
    negated: false,
    uniqueId: `media:dim:${dimensionId(dimension, lowerBound, upperBound)}`,
    dimension,
    lowerBound,
    upperBound,
  };
}

/**
 * Create a media feature condition
 */
export function createMediaFeatureCondition(
  feature: string,
  featureValue?: string,
): MediaCondition {
  return {
    kind: 'state',
    type: 'media',
    subtype: 'feature',
    negated: false,
    uniqueId: `media:feat:${feature}${featureValue ? `:${featureValue}` : ''}`,
    feature,
    featureValue,
  };
}

/**
 * Create a media type condition
 */
export function createMediaTypeCondition(
  mediaType: 'print' | 'screen' | 'all' | 'speech',
): MediaCondition {
  return {
    kind: 'state',
    type: 'media',
    subtype: 'type',
    negated: false,
    uniqueId: `media:type:${mediaType}`,
    mediaType,
  };
}

/**
 * Create a container dimension condition
 */
export function createContainerDimensionCondition(
  dimension: 'width' | 'height' | 'inline-size' | 'block-size',
  lowerBound?: NumericBound,
  upperBound?: NumericBound,
  containerName?: string,
): ContainerCondition {
  const id = dimensionId(dimension, lowerBound, upperBound);
  return {
    kind: 'state',
    type: 'container',
    subtype: 'dimension',
    negated: false,
    uniqueId: `container:dim:${containerName || '_'}:${id}`,
    containerName,
    dimension,
    lowerBound,
    upperBound,
  };
}

/**
 * Create a container style condition
 */
export function createContainerStyleCondition(
  property: string,
  propertyValue?: string,
  containerName?: string,
): ContainerCondition {
  const value = propertyValue === undefined ? '' : `:${propertyValue}`;
  return {
    kind: 'state',
    type: 'container',
    subtype: 'style',
    negated: false,
    uniqueId: `container:style:${containerName || '_'}:--${property}${value}`,
    containerName,
    property,
    propertyValue,
  };
}

/**
 * Create a container raw function condition (e.g., scroll-state(), style(), etc.)
 * The condition string is passed through to CSS verbatim.
 */
export function createContainerRawCondition(
  rawCondition: string,
  containerName?: string,
): ContainerCondition {
  return {
    kind: 'state',
    type: 'container',
    subtype: 'raw',
    negated: false,
    uniqueId: `container:raw:${containerName || '_'}:${rawCondition}`,
    containerName,
    rawCondition,
  };
}

/**
 * Create a root condition
 */
export function createRootCondition(
  innerCondition: ConditionNode,
): RootCondition {
  return {
    kind: 'state',
    type: 'root',
    negated: false,
    uniqueId: `root:${getConditionUniqueId(innerCondition)}`,
    innerCondition,
  };
}

/**
 * Create a parent condition
 */
export function createParentCondition(
  innerCondition: ConditionNode,
  direct: boolean,
): ParentCondition {
  return {
    kind: 'state',
    type: 'parent',
    negated: false,
    uniqueId: `parent:${direct ? '>' : ''}${getConditionUniqueId(innerCondition)}`,
    innerCondition,
    direct,
  };
}

/**
 * Create an own condition
 */
export function createOwnCondition(
  innerCondition: ConditionNode,
): OwnCondition {
  return {
    kind: 'state',
    type: 'own',
    negated: false,
    uniqueId: `own:${getConditionUniqueId(innerCondition)}`,
    innerCondition,
  };
}

/**
 * Create a starting condition
 */
export function createStartingCondition(): StartingCondition {
  return {
    kind: 'state',
    type: 'starting',
    negated: false,
    uniqueId: 'starting',
  };
}

/**
 * Create a supports condition
 *
 * @param subtype 'feature' for @supports(display: grid), 'selector' for @supports($, :has(*))
 * @param condition The condition string (e.g., "display: grid" or ":has(*)")
 */
export function createSupportsCondition(
  subtype: 'feature' | 'selector',
  condition: string,
): SupportsCondition {
  return {
    kind: 'state',
    type: 'supports',
    subtype,
    negated: false,
    uniqueId: `supports:${subtype}:${condition}`,
    condition,
  };
}

// ============================================================================
// Utility Functions
// ============================================================================

const uniqueIdCache = new WeakMap<ConditionNode, string>();

/**
 * Get the unique ID for any condition node.
 * Results are memoized via WeakMap since condition nodes are immutable.
 */
export function getConditionUniqueId(node: ConditionNode): string {
  const cached = uniqueIdCache.get(node);
  if (cached !== undefined) return cached;

  let id: string;
  if (node.kind === 'true') {
    id = 'TRUE';
  } else if (node.kind === 'false') {
    id = 'FALSE';
  } else if (node.kind === 'state') {
    id = node.uniqueId;
  } else if (node.kind === 'compound') {
    const childIds = node.children.map(getConditionUniqueId).sort();
    id = `${node.operator}(${childIds.join(',')})`;
  } else {
    id = 'UNKNOWN';
  }

  uniqueIdCache.set(node, id);
  return id;
}
