/**
 * The types of custom properties, read from the values that rules set.
 */

import type { PropertyDefinition } from '../injector/types';
import { CSS_WIDE_KEYWORDS, RE_ANY_VALUE_FUNC } from '../parser/const';
import { readSigns, scan } from '../parser/tokenizer';
import { SYSTEM_COLOR_NAMES } from '../utils/color-math';

import { inferSyntaxFromValue } from './index';

/**
 * One `--name: value` declaration, with the surrounding whitespace dropped.
 *
 * The value is anchored on `\S` at both ends, which takes half the time of a
 * lazy `(.+?)\s*$`.
 */
const CUSTOM_PROP_DECL = /^\s*(--[\w\u0080-\uffff-]+)\s*:\s*(\S|\S.*\S)\s*$/;
const SINGLE_VAR_REF = /^var\((--[\w\u0080-\uffff-]+)\)$/i;
const VAR_REF = /var\(\s*--[\w\u0080-\uffff-]+/gi;

/**
 * A value that depends on the element that uses it. The browser would compute it
 * for the element that sets it, if the property had a type. A part of a name is
 * no value, such as `--a-1em` or `--canvas-color`.
 */
const RELATIVE = new RegExp(
  `(?:^|[^\\w-])(?:-?\\d[\\de+-]*(?:em|ex|ch|cap|ic|lh|cq(?:[whib]|min|max)|[sld]?v[ib])|light-dark|sibling-\\w+|${SYSTEM_COLOR_NAMES})(?![\\w-])`,
  'i',
);
/** The root element can use these names, and `rem` is `em` there. */
const FONT_NAME = /-(?:font-size|line-height)$/i;
const ROOT_RELATIVE =
  /(?:^|[^\w-])(?:-?\d+r(?:em|ex|ch|cap|ic|lh)|normal)(?![\w-])/i;

const RE_MATH_FUNC = /^(?:calc|min|max|clamp|round)\(/;

/**
 * Whether a value fits a property of any type: a zero, or a function whose
 * result has a type that it doesn't show.
 */
function fitsAnyType(value: string): boolean {
  if (!RE_MATH_FUNC.test(value) && !RE_ANY_VALUE_FUNC.test(value)) {
    return +value === 0;
  }
  let tokens = 0;
  scan(value, () => tokens++);
  return tokens < 2;
}

/** The type that a name stands for. The first one is for `#name` tokens. */
function inferTypeFromName(name: string): Type | null {
  if (name.endsWith('-color')) {
    return { syntax: '<color>', initialValue: 'transparent' };
  }
  if (name.endsWith('-line-height')) {
    return { syntax: '<number> | <length-percentage>', initialValue: '0' };
  }
  if (name.endsWith('-opacity')) {
    return { syntax: '<number> | <percentage>', initialValue: '0' };
  }
  return null;
}

/**
 * What tells the element of a rule from the others of its component: the last
 * sub-element in the selector, `root`, or `''` for keyframes.
 */
function elementOf(selector: string | undefined): string {
  if (selector == null) return '';

  const start = selector.lastIndexOf('[data-element=');
  return start < 0
    ? 'root'
    : selector.slice(start, selector.indexOf(']', start));
}

/** A CSS rule, or the declarations of keyframes, which have no selector. */
export interface InferenceRule {
  selector?: string;
  declarations?: string;
}

/**
 * What the values on a page say about its properties, by CSS name. A value can
 * refer to a property of another component, which can come later.
 */
export interface PropertyGraph {
  /**
   * The type that the values of each property have in common. It is empty for
   * words and for several values, and `*` for what must not have a type.
   */
  syntaxes: Map<string, string>;
  /** For each property, those with a value that refers to it. */
  referrers: Map<string, Set<string>>;
  /** The graph of the configured styles, which is the same for many pages. */
  getConfigured?: () => PropertyGraph;
}

export const createPropertyGraph = (
  getConfigured?: () => PropertyGraph,
): PropertyGraph => ({
  syntaxes: new Map(),
  referrers: new Map(),
  getConfigured,
});

type Type = PropertyDefinition & { syntax: string };
type Types = Map<string, Type>;

/** What a word shows, or several values. */
const NO_TYPE: Type = { syntax: '' };
/** What must not have a type */
const UNTYPED: Type = { syntax: '*' };

/**
 * The types that the values in `rules` show, by CSS name. A property has the
 * syntax `*` when a type would make one of its values invalid, or compute it for
 * the wrong element: the values have different types, or no type, as `auto`, or
 * one of them depends on the element that uses it, itself or through another
 * property. The properties of the page that refer to it come with it, so the
 * order of the rules doesn't matter.
 *
 * A property that refers to another one gets its type only from the rules of
 * the same element. A property with a type has a value everywhere, so a
 * fallback such as `($size, 4x)` no longer applies on the whole page.
 * `$size: '$size-md'` must not do that, and must not depend on what the page
 * has already.
 *
 * @param rules - The rules of a component or of a chunk, whose selectors tell
 *   the sub-elements apart. A rule without a selector is a keyframes step, which
 *   belongs to each of them.
 * @param graph - What the page has already. The rules are added to it.
 * @param definitions - The configured definitions. A property with a type here
 *   is computed where it is set, so what refers to it can have a type too. A
 *   definition in a style doesn't do that, because it can come after the
 *   reference.
 */
export function inferPropertyTypes(
  rules: readonly InferenceRule[],
  graph: PropertyGraph = createPropertyGraph(),
  definitions?: ReadonlyMap<string, PropertyDefinition>,
): Types {
  const types: Types = new Map();
  const typesByElement = new Map<string, Types>();
  let references: [element: string, name: string, target: string][] = [];
  const untyped = new Set<string>();

  const { getConfigured } = graph;
  // Without a syntax, the browser drops the rule.
  const isTyped = (name: string) =>
    definitions?.get(name)?.syntax?.includes('*') === false;
  const getSyntax = (name: string) =>
    graph.syntaxes.get(name) ?? getConfigured?.().syntaxes.get(name);
  const addUntyped = (name: string) => untyped.add(name);
  /** What refers to a property without a type has none either. */
  const follow = (element: string, name: string, target: string) => {
    const syntax = getSyntax(target);
    if (syntax === '*') addUntyped(name);
    // A color can have it as a part, as in `rgb($channels / .5)`.
    if (syntax === '' && !inferTypeFromName(name)) {
      add(element, name, NO_TYPE);
    }
  };
  const setSyntax = (element: string, name: string, syntax: string) => {
    const visit = (referrer: string) => follow(element, referrer, name);
    graph.syntaxes.set(name, syntax);
    graph.referrers.get(name)?.forEach(visit);
    getConfigured?.().referrers.get(name)?.forEach(visit);
  };

  const add = (element: string, name: string, type: Type) => {
    let own = typesByElement.get(element);
    if (!own) typesByElement.set(element, (own = new Map()));
    if (!own.has(name)) own.set(name, type);
    // Another side of the page, such as the server, can know only a value that
    // shows a type. A page without another side has no `getConfigured`.
    if (!types.has(name) && (type.syntax || getConfigured)) {
      types.set(name, type.syntax ? type : UNTYPED);
    }

    const known = getSyntax(name);
    if (known == null) setSyntax(element, name, type.syntax);
    else if (known !== type.syntax) addUntyped(name);
  };

  for (const { selector, declarations } of rules) {
    if (!declarations?.includes('--')) continue;

    const element = elementOf(selector);
    // A `;` can be in an `if()`, a `url()` or a string.
    const hasText = /if\(|url\(|["']/.test(declarations);
    let declaration = '';

    for (const part of declarations.split(';')) {
      declaration += part;
      if (hasText && readSigns(declaration)) {
        declaration += ';';
        continue;
      }

      const match = CUSTOM_PROP_DECL.exec(declaration);
      declaration = '';
      if (!match) continue;

      const [, name, value] = match;
      if (
        RELATIVE.test(value) ||
        (FONT_NAME.test(name) && ROOT_RELATIVE.test(value))
      ) {
        addUntyped(name);
        continue;
      }

      // Every `color` sets `--current-color`, which has a type.
      if (!isTyped(name)) {
        for (const reference of value.match(VAR_REF) ?? []) {
          const target = reference.slice(reference.indexOf('--'));
          let referrers = graph.referrers.get(target);
          if (!referrers) graph.referrers.set(target, (referrers = new Set()));
          referrers.add(name);
          follow(element, name, target);
        }
      }

      if (CSS_WIDE_KEYWORDS.has(value)) {
        // On the root element, `inherit` is no value, so a `color` that reads
        // the property inherits too. With a type, it would be `transparent`.
        if (selector?.startsWith(':root')) addUntyped(name);
        continue;
      }

      const type = inferTypeFromName(name) ?? inferSyntaxFromValue(value);
      const target = SINGLE_VAR_REF.exec(value)?.[1];
      if (type) {
        add(element, name, type);
      } else if (target) {
        references.push([element, name, target]);
      } else if (!fitsAnyType(value)) {
        add(element, name, NO_TYPE);
      }
    }
  }

  // One step of each chain at a time.
  let count: number;
  do {
    count = references.length;
    references = references.filter(([element, name, target]) => {
      const type = element
        ? (typesByElement.get(element)?.get(target) ??
          typesByElement.get('')?.get(target))
        : types.get(target);
      if (type) add(element, name, type);
      return !type;
    });
  } while (references.length < count);

  // The loop also visits what it adds.
  for (const name of untyped) {
    types.set(name, UNTYPED);
    // The page has the rules for what refers to a configured one.
    if (isTyped(name) || getConfigured?.().syntaxes.get(name) === '*') continue;

    setSyntax('', name, '*');
  }

  return types;
}
