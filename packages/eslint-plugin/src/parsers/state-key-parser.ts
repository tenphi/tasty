/**
 * Checks state keys. Tasty's own code reads the notation
 * (`packages/core/src/parser/state-key.ts`, compiled into the plugin), so lint
 * and CSS split a key the same way. This file only decides what to report.
 */

import {
  DEFAULT_STATE,
  FLOOR_STATE,
  MEDIA_TYPES,
  OLD_DEFAULT_STATE,
  isStateOperator,
  readParentArgument,
  readStateQuery,
  stateArgument,
  stateType,
  tokenizeStateKey,
} from '../tasty-source.js';
import type { Query, StateToken } from '../tasty-source.js';
import {
  stateDefinitionWarnings,
  stateKeyWarnings,
} from '../tasty-warnings.js';
import {
  CONTAINER_FEATURES,
  KNOWN_PSEUDO_CLASSES,
  MEDIA_FEATURES,
} from '../constants.js';
import type { StringEdit } from '../fix-utils.js';
import { findUsualCase } from '../utils.js';

// ============================================================================
// Types
// ============================================================================

export interface StateKeyError {
  message: string;
}

export interface StateKeyResult {
  errors: StateKeyError[];
  hasOwn: boolean;
  referencedAliases: string[];
}

// ============================================================================
// Checks
// ============================================================================

const VENDOR_PREFIX = /^:-(?:webkit|moz|ms|o)-/;

/** What people write in `@media(…)`, and the feature that they mean. */
const MEANT_FEATURES = new Map([
  ['dark', 'prefers-color-scheme: dark'],
  ['light', 'prefers-color-scheme: light'],
  ['prefers-dark', 'prefers-color-scheme: dark'],
  ['prefers-light', 'prefers-color-scheme: light'],
  ['landscape', 'orientation: landscape'],
  ['portrait', 'orientation: portrait'],
  ['inline-size', 'width'],
  ['block-size', 'height'],
]);

/**
 * Checks the names in a state key: Tasty reads any, and a name that CSS doesn't
 * have makes the browser drop the rule.
 */
class StateNameChecker implements StateKeyResult {
  errors: StateKeyError[] = [];
  hasOwn = false;
  referencedAliases: string[] = [];

  read(key: string): this {
    for (const token of tokenize(key).tokens)
      if (!isStateOperator(token)) this.state(token.value);
    return this;
  }

  private state(value: string): void {
    switch (stateType(value)) {
      case '@media:': {
        const mediaType = value.slice('@media:'.length);
        if (!MEDIA_TYPES.has(mediaType)) {
          this.report(
            `Unknown media type '${mediaType}'. Valid: ${[...MEDIA_TYPES].join(', ')}.`,
          );
        }
        break;
      }

      case '@media(':
      case '@(': {
        const query = readStateQuery(value)?.query;
        if (query) this.checkQuery(query, value);
        break;
      }

      case '@own(':
        this.hasOwn = true;
        this.read(stateArgument(value));
        break;

      case '@root(':
        this.read(stateArgument(value));
        break;

      case '@parent(':
        this.read(readParentArgument(stateArgument(value)).condition);
        break;

      case '@alias':
        this.referencedAliases.push(value);
        break;

      case ':':
        this.checkPseudoClass(value);
        break;
    }
  }

  private report(message: string): void {
    this.errors.push({ message });
  }

  /** Check the features in the query of `state`. */
  private checkQuery(query: Query, state: string): void {
    if (query.type === 'group') {
      for (const part of query.parts) this.checkQuery(part, state);
      return;
    }
    if (query.type !== 'feature' && query.type !== 'range') return;

    const isMedia = stateType(state) === '@media(';
    const isRange = query.type === 'range';
    if (isMedia && !isRange && !query.value && MEDIA_TYPES.has(query.name))
      return;

    const { sizes, words } = isMedia ? MEDIA_FEATURES : CONTAINER_FEATURES;
    const name = query.name.toLowerCase();
    const [, limit = '', base] = /^(min-|max-)?(.*)$/.exec(name)!;
    // `-webkit-…` belongs to a browser, and `--narrow` to the project.
    if (base[0] === '-') return;
    if (sizes.has(isRange ? name : base) || words.has(name)) return;

    const preference = `prefers-${base}`;
    const meant = sizes.has(base)
      ? base
      : isMedia &&
        (MEANT_FEATURES.get(base) ?? (words.has(preference) && preference));
    const advice = meant
      ? `'${isRange ? '' : limit}${meant}'`
      : isMedia
        ? "a media feature of CSS, such as 'width'"
        : `one of ${[...sizes, ...words].join(', ')}`;
    this.report(
      `Unknown feature '${query.name}' in '${state}'. Write ${advice}.`,
    );
  }

  private checkPseudoClass(value: string): void {
    // A functional pseudo-class, such as :nth-child(2n+1), is known by its name.
    const name = /^(:[a-z-]+)\(/i.exec(value)?.[1] ?? value;
    if (KNOWN_PSEUDO_CLASSES.has(name) || VENDOR_PREFIX.test(name)) return;

    const usual = findUsualCase(name, KNOWN_PSEUDO_CLASSES);
    this.report(
      `Unknown pseudo-class '${name}'.${usual ? ` Write it as '${usual}'.` : ''}`,
    );
  }
}

// ============================================================================
// Public API
// ============================================================================

function tokenize(key: string): { tokens: StateToken[]; unread: boolean } {
  let unread = false;
  const tokens = tokenizeStateKey(key, () => (unread = true));
  return { tokens, unread };
}

/**
 * Rewrite :not() state atoms, leaving raw CSS inside other functions alone.
 * A selector list/compound must stay inside :is(): negating individual parts
 * would change which elements match. Only a single pseudo can be unwrapped.
 */
export function getStateNegationEdits(stateKey: string): StringEdit[] {
  if (!stateKey.includes(':not(')) return [];
  if (parseStateKey(stateKey).errors.length > 0) return [];

  const { tokens } = tokenize(stateKey);
  return tokens
    .filter((token) => token.value.startsWith(':not('))
    .flatMap((token) => {
      const inner = stateArgument(token.value).trim();
      if (!inner) return [];

      const { tokens: innerTokens, unread } = tokenize(inner);
      const singlePseudo =
        !unread &&
        innerTokens.length === 1 &&
        innerTokens[0].value === inner &&
        inner.startsWith(':') &&
        parseStateKey(inner).errors.length === 0 &&
        !inner.startsWith(':not(') &&
        // Keep forgiving selector-list wrappers, even for invalid branches.
        !inner.startsWith(':is(') &&
        !inner.startsWith(':where(') &&
        // Promoting :has() to a state atom enables Tasty's trailing-combinator
        // completion. Preserve the original raw CSS instead in that case.
        !(inner.startsWith(':has(') && /[>+~]\s*\)$/.test(inner));

      return [
        {
          start: token.start,
          end: token.start + token.value.length,
          replacement: singlePseudo ? `!${inner}` : `!:is(${inner})`,
        },
      ];
    });
}

/**
 * Unwrap every `@own(...)` term of a key, for a scope where `@own` is the
 * element itself. A term with operators inside keeps them grouped, so
 * `@own(a | b) & c` becomes `(a | b) & c`, not `a | b & c`. Returns no edits
 * when any term cannot be unwrapped safely, so a key is never half-rewritten.
 */
export function getOwnUnwrapEdits(stateKey: string): StringEdit[] {
  if (!stateKey.includes('@own(')) return [];
  if (parseStateKey(stateKey).errors.length > 0) return [];

  const { tokens } = tokenize(stateKey);
  const edits: StringEdit[] = [];
  for (const token of tokens) {
    if (!token.value.startsWith('@own(')) continue;
    const inner = stateArgument(token.value).trim();
    if (!inner) return [];

    const innerTokens = tokenize(inner).tokens;
    const single =
      tokens.length === 1 ||
      (innerTokens.length === 1 && innerTokens[0].value === inner);
    edits.push({
      start: token.start,
      end: token.start + token.value.length,
      replacement: single ? inner : `(${inner})`,
    });
  }
  return edits;
}

export interface StateAtom {
  /** The atom as written: `hovered`, `:hover`, `[open]`, `@root(...)`. */
  value: string;
  /** Whether the atom sits inside `@own(...)`. */
  own: boolean;
}

/**
 * The state atoms of a key, without its operators and grouping. The contents
 * of `@own(...)` are listed atom by atom; `@root()`, `@parent()`, and at-rule
 * conditions stay single atoms, since they describe other things.
 */
export function getStateAtoms(stateKey: string): StateAtom[] {
  const atoms: StateAtom[] = [];
  for (const token of tokenize(stateKey.trim()).tokens) {
    if (isStateOperator(token)) continue;
    if (!token.value.startsWith('@own(')) {
      atoms.push({ value: token.value, own: false });
      continue;
    }
    for (const inner of tokenize(stateArgument(token.value)).tokens) {
      if (!isStateOperator(inner))
        atoms.push({ value: inner.value, own: true });
    }
  }
  return atoms;
}

/**
 * Whether a key is the default state or the fallback floor. They test nothing.
 * Nor does `''`, the default state of Tasty 3, which only `valid-state-key`
 * reports.
 */
export function isUnconditionalState(key: string): boolean {
  return (
    key === DEFAULT_STATE || key === FLOOR_STATE || key === OLD_DEFAULT_STATE
  );
}

/**
 * Whether a key of a styles object is a selector, which `no-nested-selector`
 * reports: `&:hover`, `.active`, `::before`. An attribute alone, `[open]`, is a
 * state.
 */
export function isSelectorKey(key: string): boolean {
  return (
    /^[&.:]/.test(key) || (key[0] === '[' && stateKeyWarnings(key).length > 0)
  );
}

/**
 * Whether a key of a styles object can only be a state, `_`, `theme=danger` or
 * `hovered & pressed`, or starts as one, `:hover` or `::before`. A name such as
 * `hovered`, or a list of names, can be something else.
 */
export function isStateNotation(key: string): boolean {
  if (isUnconditionalState(key) || /^[:.[]/.test(key)) return true;
  if (/^@?[\w\s,-]+$/.test(key) || /^[A-Z]/.test(key)) return false;
  return stateKeyWarnings(key).length === 0;
}

/** Check a state key. Where Tasty can't read it, only that is reported. */
export function parseStateKey(stateKey: string): StateKeyResult {
  if (isUnconditionalState(stateKey)) return new StateNameChecker();
  return checkState(stateKey, stateKeyWarnings(stateKey));
}

/** Check what a state alias stands for, next to other `definitions`. */
export function parseStateDefinition(
  alias: string,
  definition: string,
  definitions: Record<string, string> = {},
): StateKeyResult {
  return checkState(
    definition,
    stateDefinitionWarnings(alias, definition, definitions),
  );
}

function checkState(text: string, warnings: string[]): StateKeyResult {
  const result = new StateNameChecker().read(text);
  if (warnings.length > 0)
    result.errors = warnings.map((message) => ({ message }));
  return result;
}
