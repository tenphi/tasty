/**
 * Checks state keys. Tasty's own code reads the notation
 * (`packages/core/src/parser/state-key.ts`, compiled into the plugin), so lint
 * and CSS split a key the same way. This file only decides what to report.
 */

import {
  DEFAULT_STATE,
  FLOOR_STATE,
  MAX_XOR_OPERANDS,
  OLD_DEFAULT_STATE,
  expandDimensionShorthands,
  isMisusedReservedState,
  isStateOperator,
  readContainerArgument,
  readParentArgument,
  readStateExpression,
  stateArgument,
  stateType,
  tokenizeStateKey,
} from '../tasty-source.js';
import type { StateReader, StateToken } from '../tasty-source.js';
import { KNOWN_PSEUDO_CLASSES } from '../constants.js';
import type { StringEdit } from '../fix-utils.js';
import { findUsualCase } from '../utils.js';
import { checkBracketBalance } from './utils.js';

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

/** `:-internal-…` is not one: no stylesheet can match it. */
const VENDOR_PREFIX = /^:-(?:webkit|moz|ms|o)-/;

const MEDIA_TYPES = new Set(['print', 'screen', 'all', 'speech']);

/** The features a container range can test, `@(200px < w < 400px)`. */
const CONTAINER_FEATURES = [
  'width',
  'height',
  'inline-size',
  'block-size',
  'aspect-ratio',
];
const MEDIA_FEATURES = [
  ...CONTAINER_FEATURES,
  'resolution',
  'color',
  'color-index',
  'monochrome',
  'device-width',
  'device-height',
  'device-aspect-ratio',
  'horizontal-viewport-segments',
  'vertical-viewport-segments',
];

/** Reads a state expression and collects what is wrong with it. */
class StateKeyChecker implements StateReader<void>, StateKeyResult {
  errors: StateKeyError[] = [];
  hasOwn = false;
  referencedAliases: string[] = [];

  private key = '';

  /** An operator with no state on either side is reported once. */
  private reported?: StateToken;

  read(key: string): void {
    this.key = key;
    const unread = new Set<string>();
    const tokens = tokenizeStateKey(key, (char) => unread.add(char));
    if (unread.size > 0) {
      this.report(
        `Unrecognized characters '${[...unread].join('')}' in state key '${key}'.`,
      );
    }
    if (tokens.length > 0) readStateExpression(tokens, this);
  }

  and(): void {
    // Any two states can be combined.
  }

  or(): void {
    // Any two states can be combined.
  }

  not(): void {
    // Any state can be negated.
  }

  xor(_left: void, _right: void, operands: number): void {
    if (operands <= MAX_XOR_OPERANDS) return;
    this.report(
      `XOR chain with ${operands} operands produces ${Math.pow(2, operands - 1)} OR branches. Consider breaking into smaller expressions.`,
    );
  }

  missing(next?: StateToken, previous?: StateToken): void {
    if (previous && previous === this.reported) return;
    if (previous && /^[&|!^]$/.test(previous.value)) {
      this.report(`Expected expression after '${previous.value}' operator.`);
    } else if (next) {
      this.report(`Unexpected token '${next.value}'.`);
      this.reported = next;
    }
  }

  unclosed(): void {
    this.report("Missing closing ')' in state expression.");
  }

  /** Tasty skips the rest of the key, so the style applies in more states. */
  unexpected([{ value, start }]: StateToken[]): void {
    // A state right before the parenthesis: `:is(.a` or `@card(hovered)`.
    const name = /[@:]?[\w-]+$/.exec(this.key.slice(0, start))?.[0];

    if (value === ')') {
      this.report("Unexpected ')': nothing opens it.");
    } else if (value !== '(' || !name) {
      this.report(
        `Expected '&', '|' or '^' before '${this.key.slice(start)}'.`,
      );
    } else if (checkBracketBalance(this.key)) {
      this.report(`Missing closing ')' after '${name}('.`);
    } else {
      this.report(`Unexpected '(' after '${name}'.`);
    }
  }

  state({ value }: StateToken): void {
    const kind = stateType(value);
    switch (kind) {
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
        if (this.hasArgument(value, 'Empty @media() query.')) {
          this.checkRange(stateArgument(value), MEDIA_FEATURES);
        }
        break;

      case '@supports(':
        this.hasArgument(value, 'Empty @supports() query.');
        break;

      case '@(':
        if (this.hasArgument(value, 'Empty container query.')) {
          const { condition, query } = readContainerArgument(
            stateArgument(value),
          );
          if (query === 'size') this.checkRange(condition, CONTAINER_FEATURES);
        }
        break;

      case '@own(':
        this.readInner(stateArgument(value));
        this.hasOwn = true;
        break;

      case '@root(':
        // Read it first: it must be checked even when `hasOwn` is known.
        this.hasOwn =
          this.readInner(stateArgument(value)).hasOwn || this.hasOwn;
        break;

      case '@parent(':
        if (this.hasArgument(value, 'Empty @parent() state.')) {
          this.readInner(readParentArgument(stateArgument(value)).condition);
        }
        break;

      case '@alias':
        this.referencedAliases.push(value);
        break;

      case ':':
        this.checkPseudoClass(value);
        break;

      case '@starting':
      case '.':
      case '[':
      case 'key=':
      case 'key':
        break;

      default:
        // Only an odd letter case is left, `@Media(…)`, which Tasty misreads.
        kind satisfies `@${string}(`;
        this.report(
          `Unknown state '${kind})'. Write it as '${kind.toLowerCase()})'.`,
        );
    }
  }

  private report(message: string): void {
    this.errors.push({ message });
  }

  private hasArgument(value: string, message: string): boolean {
    if (stateArgument(value).trim()) return true;
    this.report(message);
    return false;
  }

  private readInner(key: string): StateKeyResult {
    const inner = parseStateKey(key);
    this.errors.push(...inner.errors);
    this.referencedAliases.push(...inner.referencedAliases);
    return inner;
  }

  /** Check the feature of a range, `600px <= w < 1200px`. */
  private checkRange(condition: string, features: string[]): void {
    const feature = /^.+?\s*<=?\s*(\S+)\s*<=?\s*.+$/.exec(
      expandDimensionShorthands(condition.trim()),
    )?.[1];
    if (feature && !features.includes(feature)) {
      this.report(
        `Unknown feature '${feature}' in a range. Valid: ${features.join(', ')} (or w, h, is, bs).`,
      );
    }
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
  if (checkBracketBalance(stateKey)) return [];
  if (parseStateKey(stateKey).errors.length > 0) return [];

  const { tokens } = tokenize(stateKey);
  return tokens
    .filter((token) => token.value.startsWith(':not('))
    .flatMap((token) => {
      if (checkBracketBalance(token.value)) return [];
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
  if (checkBracketBalance(stateKey)) return [];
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
 * Whether a key of a styles object can only be a state, `_`, `theme=danger` or
 * `hovered & pressed`, or starts as one, `:hover` or `::before`. A name such as
 * `hovered`, or a list of names, can be something else.
 */
export function isStateNotation(key: string): boolean {
  if (isUnconditionalState(key) || /^[:.[]/.test(key)) return true;
  if (/^@?[\w\s,-]+$/.test(key) || /^[A-Z]/.test(key)) return false;
  return parseStateKey(key).errors.length === 0;
}

/** Check a state key, or the state expression that a state alias stands for. */
export function parseStateKey(stateKey: string): StateKeyResult {
  const checker = new StateKeyChecker();
  const key = stateKey.trim();

  if (isUnconditionalState(key)) return checker;

  if (isMisusedReservedState(key)) {
    checker.errors.push({
      message:
        '"_" (the default state) and "__" (the fallback floor) cannot be ' +
        'combined with other states. Use each on its own.',
    });
  } else {
    checker.read(key);
  }
  return checker;
}
