/**
 * What is inside `@media(…)`, `@(…)` and `@supports(…)`.
 *
 * This file checks only the shape of a query. A feature with an unknown name is
 * a query too, because browsers add new ones.
 */

import { checkInDevBuild } from '../utils/warnings';

import {
  expandDimensionShorthands,
  outlineOf,
  readContainerArgument,
  stateArgument,
  stateType,
} from './state-key';

/** `< 600px` after the name of a feature, or `600px <` before it. */
export interface QueryBound {
  operator: string;
  value: string;
}

type FeatureQuery =
  /** `hover` or `orientation: portrait`. */
  | { type: 'feature'; name: string; value?: string }
  /** `width < 600px`, `600px > width` or `400px <= width < 600px`. */
  | { type: 'range'; name: string; before?: QueryBound; after?: QueryBound };

export type Query =
  | FeatureQuery
  /** `$variant` or `$variant=danger`, only in `@(…)`. */
  | { type: 'style'; name: string; value?: string }
  /** `scroll-state(stuck: top)` or `selector(:has(*))`. */
  | { type: 'function'; text: string }
  /** `display: grid`, only in `@supports(…)`. */
  | { type: 'declaration'; text: string }
  /** `$, :has(*)`, only in `@supports(…)`. */
  | { type: 'selector'; selector: string }
  /** `(…) and (…)`, `(…) or (…)` or `not (…)`. */
  | { type: 'group'; join: 'and' | 'or' | 'not'; parts: Query[] };

type QueryState = '@media(' | '@(' | '@supports(';

/** Not features: `@media(print)` is `@media print`. */
export const MEDIA_TYPES = new Set(['all', 'print', 'screen', 'speech']);

/** The features that a container query can test without a value. */
const SIZE_FEATURE =
  /^(?:width|height|inline-size|block-size|aspect-ratio|orientation)$/i;
const LENGTH_FEATURE =
  /^(?:min-|max-)?(?:width|height|inline-size|block-size)$/i;
/** Only a container has them: CSS has no such media feature. */
const ELEMENT_SIZE = /^(?:min-|max-)?(?:inline|block)-size$/i;

const NAME = /^-{0,2}[a-z][\w-]*$/i;
const CONTAINER_NAME = /^[a-z_\-\u0080-\uffff][\w\-\u0080-\uffff]*$/i;
const STYLE_NAME = /^\$[^\s$<>&|!,()]+$/;

/** A number other than 0, without a unit. */
const UNITLESS = /^[+-]?[\d.]*[1-9][\d.]*$/;

// These patterns read outlines, see `outlineOf()`.
const FUNCTION_OUTLINE = /^(?!(?:and|or|not)\()-{0,2}[a-z][\w-]*\(_*\)$/i;
const PARENS_OUTLINE = /^\(_*\)$/;
/** `not (…)`, `(…) and (…)` or `(…) or (…)`. Each part is read by itself then. */
const GROUP_OUTLINE =
  /^(?:not\s+[\w-]*\(_*\)|[\w-]*\(_*\)(?:(?:\s+and\s+[\w-]*\(_*\))+|(?:\s+or\s+[\w-]*\(_*\))+))$/i;
/** A length, a number, or a ratio such as `16/9`. */
const NUMBER_OUTLINE =
  /^[+-]?(?:\d*\.)?\d+(?:[a-z]*|\s*\/\s*[+-]?(?:\d*\.)?\d+)$/i;

/** Whether the value of a feature is a length, where `2x` is 16px. */
export function isLengthFeature(name: string): boolean {
  return LENGTH_FEATURE.test(name);
}

/** Read `@media(…)`, `@(…)` or `@supports(…)`, if there is a query inside. */
export function readStateQuery(
  state: string,
): { container?: string; query: Query } | undefined {
  const type = stateType(state) as QueryState;
  const { name, condition } = readArgument(state, type);
  if (name !== undefined && !CONTAINER_NAME.test(name)) return undefined;

  const query = readQuery(condition, type);
  return query && { container: name, query };
}

function readArgument(
  state: string,
  type: QueryState,
): { name?: string; condition: string } {
  const argument = stateArgument(state);
  return type === '@('
    ? readContainerArgument(argument)
    : { condition: argument.trim() };
}

function readQuery(
  text: string,
  type: QueryState,
  isPart = false,
): Query | undefined {
  const selector = type === '@supports(' && /^\$\s*,\s*([^]+)/.exec(text)?.[1];
  if (selector) return { type: 'selector', selector };

  const outline = outlineOf(text);
  if (type === '@(' && text[0] === '$') return readStyleQuery(text, outline);
  if (FUNCTION_OUTLINE.test(outline)) return { type: 'function', text };
  if (PARENS_OUTLINE.test(outline)) {
    return readQuery(text.slice(1, -1).trim(), type, isPart);
  }
  if (GROUP_OUTLINE.test(outline)) return readGroup(text, outline, type);

  if (type === '@supports(') return readDeclaration(text, outline);

  const query = /[<>=]/.test(outline)
    ? readRange(text, outline)
    : readFeature(text, outline, type, isPart);
  return query && type === '@media(' && ELEMENT_SIZE.test(query.name)
    ? undefined
    : query;
}

function readDeclaration(text: string, outline: string): Query | undefined {
  const [, property, value] = /^([\w-]+)\s*:\s*([^]+)$/.exec(text) ?? [];
  return value && !/[<>=&|]/.test(outline) && !value.includes('$')
    ? { type: 'declaration', text: `${property}: ${value}` }
    : undefined;
}

function readGroup(
  text: string,
  outline: string,
  type: QueryState,
): Query | undefined {
  const parts: Query[] = [];
  for (const { 0: part, index } of outline.matchAll(/[\w-]*\(_*\)/g)) {
    const query = readQuery(text.slice(index, index + part.length), type, true);
    if (!query) return undefined;
    parts.push(query);
  }
  const join = /\s(and|or)\s/i.exec(outline)?.[1].toLowerCase() ?? 'not';
  return { type: 'group', join: join as 'and' | 'or' | 'not', parts };
}

function readStyleQuery(text: string, outline: string): Query | undefined {
  const equals = outline.indexOf('=');
  const name = (equals === -1 ? text : text.slice(0, equals)).trim();
  if (!STYLE_NAME.test(name)) return undefined;
  if (equals === -1) return { type: 'style', name: name.slice(1) };

  const value = text.slice(equals + 1).trim();
  return value && !/[<>=&|!,]/.test(outline.slice(equals + 1))
    ? { type: 'style', name: name.slice(1), value }
    : undefined;
}

function readRange(text: string, outline: string): FeatureQuery | undefined {
  const [first, second, ...rest] = outline.matchAll(/[<>]=?|=/g);
  const start = text.slice(0, first.index).trim();
  const next = text.slice(first.index + first[0].length, second?.index).trim();

  if (!second) {
    return NAME.test(start)
      ? createRange(start, undefined, { operator: first[0], value: next })
      : createRange(next, { operator: first[0], value: start });
  }

  // Both operators of `400px <= width < 600px` point the same way.
  if (rest.length > 0 || first[0][0] !== second[0][0] || first[0] === '=') {
    return undefined;
  }
  return createRange(
    next,
    { operator: first[0], value: start },
    {
      operator: second[0],
      value: text.slice(second.index + second[0].length).trim(),
    },
  );
}

function createRange(
  written: string,
  before?: QueryBound,
  after?: QueryBound,
): FeatureQuery | undefined {
  const name = expandDimensionShorthands(written);
  const isBound = (bound?: QueryBound) => {
    if (!bound) return true;
    const outline = outlineOf(bound.value);
    return (
      (NUMBER_OUTLINE.test(outline) || FUNCTION_OUTLINE.test(outline)) &&
      canHave(name, bound.value)
    );
  };

  return NAME.test(name) && isBound(before) && isBound(after)
    ? { type: 'range', name, before, after }
    : undefined;
}

function readFeature(
  text: string,
  outline: string,
  type: QueryState,
  isPart: boolean,
): FeatureQuery | undefined {
  const colon = outline.indexOf(':');
  const name = expandDimensionShorthands(
    (colon === -1 ? text : text.slice(0, colon)).trim(),
  );
  if (!NAME.test(name)) return undefined;

  if (colon === -1) {
    // Any other word in a container query is most likely the container's name.
    const isFeature =
      type === '@media('
        ? !isPart || !MEDIA_TYPES.has(name)
        : SIZE_FEATURE.test(name);
    return isFeature ? { type: 'feature', name } : undefined;
  }

  const value = text.slice(colon + 1).trim();
  return value &&
    !/[&|!,:]/.test(outline.slice(colon + 1)) &&
    canHave(name, value)
    ? { type: 'feature', name, value }
    : undefined;
}

/** A query can't read a custom property, and a length has a unit. */
function canHave(name: string, value: string): boolean {
  return (
    !value.includes('$') && !(LENGTH_FEATURE.test(name) && UNITLESS.test(value))
  );
}

/**
 * What is wrong with a state that {@link readStateQuery} can't read. Nothing in
 * a production build.
 */
export function describeQueryProblem(state: string): string | undefined {
  return checkInDevBuild(() => {
    const type = stateType(state) as QueryState;
    const { name, condition } = readArgument(state, type);
    const outline = outlineOf(condition);
    const query = `${type}${name === undefined ? '' : `${name}, `}…)`;

    if (!condition && name === undefined) return `"${state}" is empty`;

    if (name !== undefined && !CONTAINER_NAME.test(name)) {
      return `"${name}" is not a container name. To combine queries, write @(…) & @(…)`;
    }
    if (type === '@(' && (!condition || (!name && NAME.test(condition)))) {
      return `a container name needs a condition: @(${name ?? condition}, w < 400px)`;
    }

    // Not in a `$is`, and not the verb of `w is 40x`.
    const size =
      /(?<!\$[\w-]*|\w\s+)\b(?:(inline-size|is)|block-size|bs)\b/i.exec(
        condition,
      );
    if (type === '@media(' && size) {
      return (
        `"${size[0]}" is the size of a container: @(${size[0]} < 40x). ` +
        `For the screen, write "${size[1] ? 'w' : 'h'}"`
      );
    }

    const sign = /[&|!,]|^not\s|\s(?:and|or)\s/i.exec(outline)?.[0].trim();
    if (sign === '!' || sign === 'not') {
      return `write !${query} to negate it`;
    }
    if (sign) {
      // Between media queries, a comma means "or".
      const isAnd =
        sign === '&' || sign === 'and' || (sign === ',' && type === '@(');
      const operator = isAnd ? '&' : '|';
      return `to combine queries, write ${query} ${operator} ${query}`;
    }

    if (outline.includes('==')) return 'write "=" instead of "=="';
    if (/[<>=]$/.test(outline)) {
      return `a value is missing after "${condition}"`;
    }
    if (type === '@(' && condition[0] === '$') {
      return `a style query has only "=", as in @($size=2x)`;
    }
    const property = /\$[\w-]*/.exec(condition);
    if (property) {
      return `a query can't read "${property[0]}". Write its value`;
    }

    const withUnits = condition.replace(/(?<![\w.])[\d.]+(?![\w.%])/g, '$&px');
    if (readQuery(withUnits, type)) {
      return `a length needs a unit: ${withUnits}`;
    }

    const pair = /^([\w-]+)\s*=\s*([a-z][\w-]*)$/i.exec(condition);
    if (pair) return `write "${pair[1]}: ${pair[2]}"`;

    if (type === '@supports(') {
      if (condition[0] === ':') {
        return `write @supports($, ${condition})`;
      }
      if (NAME.test(condition)) return `"${condition}" needs a value`;
    }
    return `cannot read "${condition}"`;
  });
}
