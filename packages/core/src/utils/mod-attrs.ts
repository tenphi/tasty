/**
 * Generate data DOM attributes from modifier map.
 */
import type { Mods } from '../types';

import { Lru } from '../parser/lru';
import { camelToKebab } from './case-converter';
import { warnOnceInDevBuild } from './warnings';

/** The names of the attributes. To make one takes longer than all the rest. */
const attrNames = new Lru<string, string>();

function getAttrName(key: string): string {
  let name = attrNames.get(key);
  if (!name) {
    name = `data-${camelToKebab(key)}`;
    attrNames.set(key, name);
  }
  return name;
}

export function modAttrs(map: Mods | undefined): Record<string, string> | null {
  if (!map) return null;

  const attrs: Record<string, string> = {};

  for (const key of Object.keys(map)) {
    const value = map[key];

    // Skip null, undefined, false
    if (value == null || value === false) continue;

    const attrName = getAttrName(key);

    if (value === true) {
      // Boolean true: data-{name}=""
      attrs[attrName] = '';
    } else if (typeof value === 'string') {
      // String value: data-{name}="value"
      attrs[attrName] = value;
    } else if (typeof value === 'number') {
      // Number: convert to string
      attrs[attrName] = String(value);
    } else {
      // Reject other types (objects, arrays, functions)
      warnOnceInDevBuild(
        `mod-value:${key}`,
        `Invalid mod value for "${key}". Expected boolean, string, or number, got ${typeof value}`,
      );
    }
  }

  return attrs;
}
