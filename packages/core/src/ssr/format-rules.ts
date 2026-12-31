/**
 * Shared CSS rule formatting utility.
 *
 * Extracted from SheetManager to allow both the DOM-based injector (client)
 * and the ServerStyleCollector (server) to produce identical CSS text
 * from StyleResult arrays.
 */

import type { StyleResult } from '../pipeline';

/** The selector of a rule, with the class of the chunk and its root states. */
function resolveSelector(rule: StyleResult, className?: string): string {
  if (!rule.needsClassName) return rule.selector;

  // The class is written twice for its specificity, as in `inject()`.
  let prefix = `.${className}.${className}`;
  if (rule.rootPrefix) prefix = `${rule.rootPrefix} ${prefix}`;

  return rule.selector
    .split('|||')
    .map((part) => prefix + part)
    .join(', ');
}

/**
 * Format an array of StyleResult rules into a CSS text string.
 *
 * Rules with the same selector, at-rules and layer become one, at the place of
 * the first, as `SheetManager.insertRule()` does.
 *
 * @param className - For the rules of a class. Those of a selector have it all.
 */
export function formatRules(rules: StyleResult[], className?: string): string {
  const groups = new Map<string, [open: string, body: string, close: string]>();

  for (const rule of rules) {
    let open = `${resolveSelector(rule, className)} { `;
    let close = ' }';
    if (rule.startingStyle) {
      open += '@starting-style { ';
      close += ' }';
    }
    for (const atRule of rule.atRules ?? []) {
      open = `${atRule} { ${open}`;
      close += ' }';
    }

    const key = `${rule.layer}|${open}`;
    const group = groups.get(key);
    if (group) group[1] += ` ${rule.declarations}`;
    else groups.set(key, [open, rule.declarations, close]);
  }

  return Array.from(groups.values(), (group) => group.join('')).join('\n');
}
