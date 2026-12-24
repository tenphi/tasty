/**
 * Format `@keyframes` rules, for the injector, the server collector and the
 * compiler.
 */

import type { KeyframesSteps } from '../injector/types';
import { emitWarning } from '../pipeline/warnings';
import { getStyleHandlers } from '../styles';
import { handlerInputs } from '../styles/create-handler';
import type { CSSMap, StyleHandler, StyleValueStateMap } from '../utils/styles';

/**
 * Convert keyframes steps to a CSS string, plus every step's declarations for
 * `@property` inference. A step has no states and no sub-elements, so a
 * handler's `$` selectors are ignored.
 */
export function formatKeyframesSteps(steps: KeyframesSteps): {
  css: string;
  declarations: string;
} {
  const rules: string[] = [];
  const allDeclarations: string[] = [];
  const ignored: string[] = [];

  for (const [key, value] of Object.entries(steps)) {
    // The type has no strings. One that comes without a type check must not be
    // read as a map: its characters would be the values of styles 0, 1, 2.
    if (typeof value === 'string') {
      ignored.push(`${key} { ${value} }`);
      continue;
    }

    const styleMap = (value || {}) as StyleValueStateMap;
    const styleNames = Object.keys(styleMap).sort();
    const handlerQueue: StyleHandler[] = [];
    const seenHandlers = new Set<StyleHandler>();

    styleNames.forEach((styleName) => {
      getStyleHandlers(styleName).forEach((handler) => {
        if (!seenHandlers.has(handler)) {
          seenHandlers.add(handler);
          handlerQueue.push(handler);
        }
      });
    });

    const declarationPairs: { prop: string; value: string }[] = [];

    handlerQueue.forEach((handler) => {
      const filteredMap: StyleValueStateMap = {};
      for (const name of handlerInputs(handler)) {
        const v = styleMap[name];
        if (v !== undefined) filteredMap[name] = v;
      }

      const result = handler(filteredMap);
      if (!result) return;

      const results = Array.isArray(result) ? result : [result];
      results.forEach((cssMap) => {
        if (!cssMap || typeof cssMap !== 'object') return;
        const { $: _$, ...props } = cssMap as CSSMap;

        Object.entries(props).forEach(([prop, val]) => {
          if (val == null || val === '') return;

          if (Array.isArray(val)) {
            val.forEach((v) => {
              if (v != null && v !== '') {
                declarationPairs.push({ prop, value: String(v) });
              }
            });
          } else {
            declarationPairs.push({ prop, value: String(val) });
          }
        });
      });
    });

    const declarations = declarationPairs
      .map((d) => `${d.prop}: ${d.value}`)
      .join('; ');

    rules.push(`${key} { ${declarations.trim()} }`);
    if (declarations) allDeclarations.push(declarations);
  }

  if (ignored.length > 0) {
    emitWarning(
      'RAW_KEYFRAMES_STEP',
      `Keyframes steps written as CSS strings are ignored: ${ignored.join(' ')}. Write a styles object for each, such as { opacity: 0.4 }.`,
    );
  }

  return { css: rules.join(' '), declarations: allDeclarations.join('; ') };
}

/**
 * Format a @keyframes rule as a CSS string.
 */
export function formatKeyframesCSS(
  name: string,
  steps: KeyframesSteps,
): string {
  return `@keyframes ${name} { ${formatKeyframesSteps(steps).css} }`;
}
