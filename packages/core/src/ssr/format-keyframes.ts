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

    const styles = (value || {}) as StyleValueStateMap;
    const styleNames = Object.keys(styles).sort();
    const styleMap: StyleValueStateMap = {};
    const handlerQueue: StyleHandler[] = [];
    const seenHandlers = new Set<StyleHandler>();

    styleNames.forEach((styleName) => {
      const style = styles[styleName];
      // A step has no states either. A handler would skip a map of them, or
      // give the property its default value.
      if (style && typeof style === 'object') {
        ignored.push(`${key} { ${styleName}: ${JSON.stringify(style)} }`);
        return;
      }
      styleMap[styleName] = style;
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
      'INVALID_KEYFRAMES_STEP',
      `Keyframes ignore this: ${ignored.join(' ')}. A step is an object of styles, not a CSS string, and each style has one value, without states: { opacity: 0.4 }.`,
    );
  }

  return { css: rules.join(' '), declarations: allDeclarations.join('; ') };
}

/**
 * Keyframes can set a property to a token of the element that they animate:
 * `$angle: '$start'`. Its type then comes from the steps and the rules of that
 * element together. This is empty when no step refers to a token.
 *
 * @returns Rules for `inferPropertyTypes()`, after the ones of each part
 */
export function getAnimatedRules<T extends { declarations?: string }>(
  keyframes: Iterable<KeyframesSteps>,
  rules: readonly T[],
): { declarations?: string }[] {
  const steps = Array.from(keyframes, formatKeyframesSteps);

  return steps.some(({ declarations }) => declarations.includes(': var('))
    ? [...steps, ...rules]
    : [];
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
