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
const CUSTOM_PROP_DECL = /^\s*(--[a-z0-9_-]+)\s*:\s*(\S|\S.*\S)\s*$/i;
const SINGLE_VAR_REF = /^var\((--[a-z0-9_-]+)\)$/i;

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

type Rules = readonly { declarations?: string }[];

/**
 * The types that the values in `rules` show, by CSS name. The first value with
 * a type decides.
 *
 * A property that refers to another one gets its type only from these rules,
 * which are the ones of one element. A property with a type has a value
 * everywhere, so a fallback such as `($size, 4x)` no longer applies on the whole
 * page. `$size: '$size-md'` must not do that, and must not depend on what the
 * page has already.
 */
export function inferPropertyTypes(
  rules: Rules,
): Map<string, PropertyDefinition> {
  const types = new Map<string, PropertyDefinition>();
  const references: [name: string, target: string][] = [];

  for (const { declarations } of rules) {
    if (!declarations?.includes('--')) continue;

    for (const declaration of declarations.split(';')) {
      const match = CUSTOM_PROP_DECL.exec(declaration);
      if (!match) continue;

      const [, name, value] = match;
      if (types.has(name)) continue;

      const type = inferTypeFromName(name) ?? inferSyntaxFromValue(value);
      if (type) {
        types.set(name, type);
      } else {
        const target = SINGLE_VAR_REF.exec(value)?.[1];
        if (target) references.push([name, target]);
      }
    }
  }

  // One step of each chain at a time: the names must not decide which of two
  // references comes first.
  let found: Map<string, PropertyDefinition>;
  do {
    found = new Map();
    for (const [name, target] of references) {
      const type = types.get(target);
      if (type && !types.has(name) && !found.has(name)) found.set(name, type);
    }
    for (const [name, type] of found) types.set(name, type);
  } while (found.size > 0);

  return types;
}
