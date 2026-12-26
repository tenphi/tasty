/**
 * The types of custom properties, read from the values that rules set.
 */

import type { PropertyDefinition } from '../injector/types';

import { inferSyntaxFromValue } from './index';

/**
 * One `--name: value` declaration, with the surrounding whitespace dropped.
 *
 * The value is anchored on `\S` at both ends so no two quantifiers can claim
 * the same character. A lazy `(.+?)\s*$` is quadratic on a value of nothing
 * but spaces — every split point gets tried (CodeQL `js/polynomial-redos`).
 */
const CUSTOM_PROP_DECL = /^\s*(--[\w\u0080-\uffff-]+)\s*:\s*(\S|\S.*\S)\s*$/;
const SINGLE_VAR_REF = /^var\((--[\w\u0080-\uffff-]+)\)$/i;

/** The type that a name stands for. The first one is for `#name` tokens. */
function inferTypeFromName(name: string): PropertyDefinition | null {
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

type Types = Map<string, PropertyDefinition>;

/**
 * The types that the values in `rules` show, by CSS name. The first value with
 * a type decides.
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
 */
export function inferPropertyTypes(rules: readonly InferenceRule[]): Types {
  const types: Types = new Map();
  const typesByElement = new Map<string, Types>();
  const references: [element: string, name: string, target: string][] = [];

  const add = (element: string, name: string, type: PropertyDefinition) => {
    let own = typesByElement.get(element);
    if (!own) typesByElement.set(element, (own = new Map()));
    if (!own.has(name)) own.set(name, type);
    if (!types.has(name)) types.set(name, type);
  };

  for (const { selector, declarations } of rules) {
    if (!declarations?.includes('--')) continue;

    const element = elementOf(selector);

    for (const declaration of declarations.split(';')) {
      const match = CUSTOM_PROP_DECL.exec(declaration);
      if (!match) continue;

      const [, name, value] = match;
      const type = inferTypeFromName(name) ?? inferSyntaxFromValue(value);
      if (type) {
        add(element, name, type);
      } else {
        const target = SINGLE_VAR_REF.exec(value)?.[1];
        if (target) references.push([element, name, target]);
      }
    }
  }

  // One step of each chain at a time: the names must not decide which of two
  // references comes first.
  let found: Parameters<typeof add>[];
  do {
    found = [];
    for (const [element, name, target] of references) {
      if (typesByElement.get(element)?.has(name)) continue;

      const type = element
        ? (typesByElement.get(element)?.get(target) ??
          typesByElement.get('')?.get(target))
        : types.get(target);
      if (type) found.push([element, name, type]);
    }
    for (const args of found) add(...args);
  } while (found.length > 0);

  return types;
}
